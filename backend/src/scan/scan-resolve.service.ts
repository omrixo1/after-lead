import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import type { ApiMessageCode, ApiMessageParams } from '@afterlead/shared'
import { MembershipRole, OrderStatus } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'
import { parseScanRaw } from './parse-scan-raw'
import { ScanTokenService } from './scan-token.service'
import { isStaleLabelRead } from '../shipping/label-barcode'
import { ScanCodeResolver } from './scan-code-resolver.service'

export type ScanResolveResult = {
  kind: 'order' | 'manifest' | 'lot' | 'not_found' | 'forbidden' | 'cancelled' | 'revoked' | 'label_stale'
  orderId?: string
  manifestId?: string
  lotId?: string
  lotRef?: string
  status?: OrderStatus
  externalNumber?: string | null
  customerName?: string
  message?: string
  messageCode?: ApiMessageCode
  messageParams?: ApiMessageParams
  /** Action UI suggérée selon contexte client. */
  suggestedAction?:
    | 'open_drawer'
    | 'pack'
    | 'ship_print'
    | 'add_to_manifest'
    | 'add_lot_to_manifest'
    | 'view_lot'
    | 'return_receive'
    | 'courier_delivery'
    | 'cancelled_block'
}

@Injectable()
export class ScanResolveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: ScanTokenService,
  ) {}

  /**
   * Résout QR URL /s/{token}, Code128, tracking, #ref, cuid.
   * Le token seul ne suffit pas : membership tenant requis.
   */
  async resolve(args: {
    tenantId: string
    userId: string
    role: MembershipRole | null | undefined
    raw: string
    context?: 'pack' | 'manifest' | 'returns' | 'courier' | 'default'
    manifestId?: string
  }): Promise<ScanResolveResult> {
    const q = args.raw.trim()
    if (!q) return { kind: 'not_found', ...apiMessage('scan.empty') }

    const parsed = parseScanRaw(q)
    if (parsed.manifestToken) {
      const manifest = await this.findManifestByScanToken(args.tenantId, parsed.manifestToken)
      if (!manifest) return { kind: 'not_found', ...apiMessage('scan.unknownManifestQr') }
      return {
        kind: 'manifest',
        manifestId: manifest.id,
        ...apiMessage('scan.manifest', { code: manifest.code }),
      }
    }

    if (parsed.lotToken) {
      const hit = await this.tokens.lookupLotToken(parsed.lotToken)
      if (hit.state === 'unknown') {
        return { kind: 'not_found', ...apiMessage('scan.unknownLotQr') }
      }
      if (hit.tenantId !== args.tenantId) {
        return { kind: 'not_found', ...apiMessage('scan.unknownCode') }
      }
      if (hit.state === 'revoked') {
        return { kind: 'revoked', lotId: hit.lotId, ...apiMessage('scan.lotRevoked') }
      }
      const flagged = await this.prisma.order.findMany({
        where: {
          tenantId: args.tenantId,
          lotId: hit.lotId,
          lotRemovalRequiredAt: { not: null },
        },
        select: { externalNumber: true, id: true },
        take: 5,
      })
      const refs = flagged.map((o) => o.externalNumber || o.id.slice(0, 8)).join(', ')
      return {
        kind: 'lot',
        lotId: hit.lotId,
        lotRef: hit.ref,
        ...(flagged.length
          ? apiMessage('scan.lotRemove', { ref: hit.ref, refs })
          : apiMessage('scan.lot', { ref: hit.ref })),
        suggestedAction:
          args.context === 'manifest' ? 'add_lot_to_manifest' : 'view_lot',
      }
    }

    // The label's three codes (short barcode, tracking number, QR link) go through the shared reader.
    const resolved = await this.codeResolver().findOrder(
      args.tenantId,
      q,
      { status: true, cancelled: true, externalNumber: true, customerName: true, labelPrintedAt: true, labelPrecreatedAt: true, labelVersion: true },
    )
    if (resolved.state === 'other_workspace') {
      return { kind: 'not_found', ...apiMessage('scan.otherWorkspace') }
    }
    if (resolved.state === 'unknown') {
      if (!resolved.isLink) {
        const manifest = await this.findManifest(args.tenantId, q)
        if (manifest) {
          return {
            kind: 'manifest',
            manifestId: manifest.id,
            ...apiMessage('scan.manifest', { code: manifest.code }),
          }
        }
      }
      return { kind: 'not_found', ...apiMessage('scan.noOrder') }
    }
    const orderId = resolved.order.id
    if (resolved.revoked) {
      return { kind: 'revoked', orderId, ...apiMessage('scan.shipmentRevoked') }
    }

    if (args.role === MembershipRole.COURIER) {
      const allowed = await this.courierCanAccessOrder(args.userId, orderId)
      if (!allowed) {
        return { kind: 'forbidden', ...apiMessage('scan.outOfRoute') }
      }
    }

    const order = resolved.order

    if (order.cancelled || order.status === OrderStatus.CANCELLED) {
      return {
        kind: 'cancelled',
        orderId: order.id,
        status: order.status,
        externalNumber: order.externalNumber,
        customerName: order.customerName,
        suggestedAction: 'cancelled_block',
        ...apiMessage('scan.cancelledDoNotShip'),
      }
    }

    // The sticker in hand is an older version of the label (the livreur changed since): never trusted.
    if (isStaleLabelRead(order, resolved.read)) {
      return {
        kind: 'label_stale',
        orderId: order.id,
        status: order.status,
        externalNumber: order.externalNumber,
        customerName: order.customerName,
        ...apiMessage('scan.labelStale'),
      }
    }

    let suggestedAction: ScanResolveResult['suggestedAction'] = 'open_drawer'
    if (args.context === 'pack') {
      suggestedAction =
        order.status === OrderStatus.PACKING || order.status === OrderStatus.READY_TO_SHIP
          ? 'pack'
          : order.status === OrderStatus.CONFIRMED
            ? 'pack'
            : 'open_drawer'
      if (order.status === OrderStatus.READY_TO_SHIP) suggestedAction = 'ship_print'
    } else if (args.context === 'manifest') {
      suggestedAction = 'add_to_manifest'
    } else if (args.context === 'returns') {
      suggestedAction = 'return_receive'
    } else if (args.context === 'courier') {
      suggestedAction = 'courier_delivery'
    }

    return {
      kind: 'order',
      orderId: order.id,
      status: order.status,
      externalNumber: order.externalNumber,
      customerName: order.customerName,
      suggestedAction,
    }
  }

  private codes: ScanCodeResolver | null = null
  private codeResolver(): ScanCodeResolver {
    return (this.codes ??= new ScanCodeResolver(this.prisma, this.tokens))
  }

  private async findManifest(tenantId: string, q: string) {
    const cleaned = q.replace(/^#+/, '').trim()
    return this.prisma.shippingManifest.findFirst({
      where: {
        tenantId,
        OR: [{ code: cleaned }, { id: cleaned }],
      },
      select: { id: true, code: true },
    })
  }

  private async findManifestByScanToken(tenantId: string, raw: string) {
    const hash = this.tokens.hashToken(raw.startsWith('m_') ? raw : `m_${raw}`)
    return this.prisma.shippingManifest.findFirst({
      where: { tenantId, scanTokenHash: hash },
      select: { id: true, code: true },
    })
  }

  private async courierCanAccessOrder(userId: string, orderId: string): Promise<boolean> {
    const item = await this.prisma.shippingManifestItem.findFirst({
      where: {
        orderId,
        manifest: {
          courierUserId: userId,
          status: { in: ['OPEN', 'CLOSED', 'IN_TRANSIT'] },
        },
      },
      select: { id: true },
    })
    return Boolean(item)
  }

  assertNotCourierOnly(role: MembershipRole | null | undefined) {
    if (role === MembershipRole.COURIER) {
      throw new ForbiddenException('Accès livreur limité')
    }
  }
}
