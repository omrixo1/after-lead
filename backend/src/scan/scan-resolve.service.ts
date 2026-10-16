import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import { MembershipRole, OrderStatus } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { ScanTokenService } from './scan-token.service'

export type ScanResolveResult = {
  kind: 'order' | 'manifest' | 'not_found' | 'forbidden' | 'cancelled'
  orderId?: string
  manifestId?: string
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

    // URL courte /s/{token}
    const urlMatch = q.match(/\/s\/([A-Za-z0-9_-]{16,})/)
    const tokenRaw = urlMatch?.[1] ?? (q.startsWith('http') ? null : null)
    let orderId: string | null = null
    let fromQr = false

    if (urlMatch?.[1]) {
      const hit = await this.tokens.resolveRawToken(urlMatch[1])
      if (!hit) return { kind: 'not_found', message: 'QR inconnu ou révoqué' }
      if (hit.tenantId !== args.tenantId) {
        return { kind: 'forbidden', message: 'QR d’un autre espace' }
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
          message: 'ANNULÉE — ne pas livrer',
        }
      }
    } else if (/^[A-Za-z0-9_-]{20,}$/.test(q) && !q.includes(' ')) {
      // Token brut collé (lecteur USB)
      const hit = await this.tokens.resolveRawToken(q)
      if (hit && hit.tenantId === args.tenantId) {
        orderId = hit.orderId
        fromQr = true
        if (hit.cancelled) {
          return {
            kind: 'cancelled',
            orderId: hit.orderId,
            status: hit.status,
            suggestedAction: 'cancelled_block',
            message: 'ANNULÉE — ne pas livrer',
          }
        }
      }
    }

    if (!orderId) {
      orderId = await this.findOrderByRef(args.tenantId, q)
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
        message: 'ANNULÉE — ne pas livrer',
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
