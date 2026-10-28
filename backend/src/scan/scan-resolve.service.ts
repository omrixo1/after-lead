import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import { MembershipRole, OrderStatus } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { parseScanRaw } from './parse-scan-raw'
import { ScanTokenService } from './scan-token.service'

export type ScanResolveResult = {
  kind: 'order' | 'manifest' | 'lot' | 'not_found' | 'forbidden' | 'cancelled' | 'revoked'
  orderId?: string
  manifestId?: string
  lotId?: string
  lotRef?: string
  status?: OrderStatus
  externalNumber?: string | null
  customerName?: string
  message?: string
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
    if (!q) return { kind: 'not_found', message: 'Scan vide' }

    const parsed = parseScanRaw(q)
    let orderId: string | null = null
    let fromQr = false

    if (parsed.manifestToken) {
      const manifest = await this.findManifestByScanToken(args.tenantId, parsed.manifestToken)
      if (!manifest) return { kind: 'not_found', message: 'QR manifeste inconnu' }
      return {
        kind: 'manifest',
        manifestId: manifest.id,
        message: `Manifeste ${manifest.code}`,
      }
    }

    if (parsed.lotToken) {
      const hit = await this.tokens.lookupLotToken(parsed.lotToken)
      if (hit.state === 'unknown') {
        return { kind: 'not_found', message: 'QR lot inconnu' }
      }
      if (hit.tenantId !== args.tenantId) {
        return { kind: 'not_found', message: 'Code inconnu' }
      }
      if (hit.state === 'revoked') {
        return { kind: 'revoked', lotId: hit.lotId, message: 'Lot annulé / QR révoqué' }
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
      const warn = flagged.length ? ` — Retirer du carton : ${refs}` : ''
      return {
        kind: 'lot',
        lotId: hit.lotId,
        lotRef: hit.ref,
        message: `Lot ${hit.ref}${warn}`,
        suggestedAction:
          args.context === 'manifest' ? 'add_lot_to_manifest' : 'view_lot',
      }
    }

    if (parsed.orderToken) {
      const hit = await this.tokens.lookupToken(parsed.orderToken)
      if (hit.state === 'unknown') {
        /* tombe sur lookup ref / tracking */
      } else if (hit.state === 'revoked') {
        if (hit.tenantId !== args.tenantId) {
          return { kind: 'not_found', message: 'Code inconnu' }
        }
        return {
          kind: 'revoked',
          orderId: hit.orderId,
          message: 'Envoi annulé',
        }
      } else {
        if (hit.tenantId !== args.tenantId) {
          return { kind: 'not_found', message: 'Code inconnu' }
        }
        if (args.role === MembershipRole.COURIER) {
          const allowed = await this.courierCanAccessOrder(args.userId, hit.orderId)
          if (!allowed) {
            return { kind: 'forbidden', message: 'Hors de votre tournée' }
          }
        }
        orderId = hit.orderId
        fromQr = true
        if (hit.cancelled) {
          return {
            kind: 'cancelled',
            orderId: hit.orderId,
            status: hit.status,
            suggestedAction: 'cancelled_block',
            message: 'ANNULÉE — ne pas expédier',
          }
        }
      }
    }

    if (!orderId && parsed.lookup) {
      orderId = await this.findOrderByRef(args.tenantId, parsed.lookup)
    }

    if (!orderId) {
      const manifest = await this.findManifest(args.tenantId, q)
      if (manifest) {
        return {
          kind: 'manifest',
          manifestId: manifest.id,
          message: `Manifeste ${manifest.code}`,
        }
      }
      return { kind: 'not_found', message: 'Aucune commande trouvée' }
    }

    if (args.role === MembershipRole.COURIER && !fromQr) {
      const allowed = await this.courierCanAccessOrder(args.userId, orderId)
      if (!allowed) {
        return { kind: 'forbidden', message: 'Hors de votre tournée' }
      }
    }

    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId: args.tenantId },
      select: {
        id: true,
        status: true,
        cancelled: true,
        externalNumber: true,
        customerName: true,
      },
    })
    if (!order) throw new NotFoundException('Commande introuvable')

    if (order.cancelled || order.status === OrderStatus.CANCELLED) {
      return {
        kind: 'cancelled',
        orderId: order.id,
        status: order.status,
        externalNumber: order.externalNumber,
        customerName: order.customerName,
        suggestedAction: 'cancelled_block',
        message: 'ANNULÉE — ne pas expédier',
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

  private async findOrderByRef(tenantId: string, q: string): Promise<string | null> {
    const cleaned = q.replace(/^#+/, '').trim()
    const byExt = await this.prisma.order.findFirst({
      where: {
        tenantId,
        OR: [
          { externalNumber: cleaned },
          { externalNumber: `#${cleaned}` },
          { id: cleaned },
          { trackingNumber: cleaned },
        ],
      },
      select: { id: true },
    })
    return byExt?.id ?? null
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
