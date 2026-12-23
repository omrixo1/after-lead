import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { createHash } from 'crypto'
import { OrderStatus, Prisma } from '@prisma/client'

import { carrierAddressLine } from '@afterlead/shared'

import { storedReason } from '../common/stored-reason'
import { OrderTransitionService } from '../orders/order-transition.service'
import { PrismaService } from '../prisma/prisma.service'
import { ScanTokenService } from './scan-token.service'

export type CourierOutcome = 'delivered' | 'failed' | 'postponed'

@Injectable()
export class CourierService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transitions: OrderTransitionService,
    private readonly tokens: ScanTokenService,
  ) {}

  private hashAccess(raw: string) {
    return createHash('sha256').update(raw).digest('hex')
  }

  async resolveAccessToken(raw: string) {
    const hash = this.hashAccess(raw)
    const m = await this.prisma.shippingManifest.findFirst({
      where: { courierAccessHash: hash },
      include: {
        items: {
          include: {
            order: {
              select: {
                id: true,
                externalNumber: true,
                status: true,
                cancelled: true,
                customerName: true,
                customerPhone: true,
                shippingAddress: true,
                shippingCity: true,
                shippingGov: true,
                total: true,
                currency: true,
                isCod: true,
                trackingNumber: true,
              },
            },
          },
        },
        carrierAccount: { select: { name: true, carrierKey: true } },
      },
    })
    if (!m) throw new NotFoundException('Lien livreur invalide')
    return m
  }

  async getOrderForCourier(accessRaw: string, orderId: string) {
    const m = await this.resolveAccessToken(accessRaw)
    const item = m.items.find((i) => i.orderId === orderId)
    if (!item) throw new ForbiddenException('Commande hors manifeste')
    const address = carrierAddressLine(item.order.shippingAddress, item.order.shippingCity, item.order.shippingGov)
    const o = {
      ...item.order,
      shippingAddress: address,
      address,
    }
    if (o.cancelled || o.status === OrderStatus.CANCELLED) {
      return {
        cancelled: true as const,
        message: 'ANNULÉE — ne pas livrer',
        order: o,
        manifestId: m.id,
        code: m.code,
      }
    }
    return {
      cancelled: false as const,
      order: o,
      manifestId: m.id,
      code: m.code,
      carrier: m.carrierAccount?.name ?? null,
    }
  }

  async applyOutcome(args: {
    accessRaw: string
    orderId: string
    outcome: CourierOutcome
    amount?: number
    reason?: string
    callbackAt?: string
    actorUserId?: string | null
  }) {
    const m = await this.resolveAccessToken(args.accessRaw)
    const item = m.items.find((i) => i.orderId === args.orderId)
    if (!item) throw new ForbiddenException('Commande hors manifeste')
    const order = item.order
    if (order.cancelled || order.status === OrderStatus.CANCELLED) {
      throw new BadRequestException('ANNULÉE — ne pas livrer')
    }

    const tenantId = m.tenantId
    const actorUserId = args.actorUserId ?? m.courierUserId ?? null

    if (args.outcome === 'delivered') {
      // SHIPPED / OUT_FOR_DELIVERY → DELIVERED
      let from = order.status
      if (from === OrderStatus.READY_TO_SHIP || from === OrderStatus.SHIPPED) {
        if (from === OrderStatus.READY_TO_SHIP) {
          await this.transitions.transition(order.id, OrderStatus.SHIPPED, {
            tenantId,
            actorUserId,
            source: 'courier',
            reason: storedReason('manifest', { code: m.code }).reason,
          })
          from = OrderStatus.SHIPPED
        }
        if (from === OrderStatus.SHIPPED) {
          await this.transitions.transition(order.id, OrderStatus.OUT_FOR_DELIVERY, {
            tenantId,
            actorUserId,
            source: 'courier',
            reason: storedReason('outForDelivery').reason,
          })
        }
      }
      await this.transitions.transition(order.id, OrderStatus.DELIVERED, {
        tenantId,
        actorUserId,
        source: 'courier',
        reason: args.reason ?? storedReason('delivered').reason,
      })
      {
        // COD uniquement : toute livraison donne lieu à un encaissement espèces.
        const amount =
          args.amount != null && Number.isFinite(args.amount)
            ? args.amount
            : Number(order.total)
        await this.prisma.courierCashEntry.create({
          data: {
            tenantId,
            courierUserId: actorUserId,
            orderId: order.id,
            manifestId: m.id,
            amount: new Prisma.Decimal(amount),
            currency: order.currency || 'TND',
            note: args.reason ?? null,
          },
        })
      }
      return { ok: true as const, status: OrderStatus.DELIVERED }
    }

    if (args.outcome === 'failed') {
      let cur = order.status
      if (cur === OrderStatus.READY_TO_SHIP) {
        await this.transitions.transition(order.id, OrderStatus.SHIPPED, {
          tenantId,
          actorUserId,
          source: 'courier',
          reason: storedReason('manifest', { code: m.code }).reason,
        })
        cur = OrderStatus.SHIPPED
      }
      if (cur === OrderStatus.SHIPPED) {
        await this.transitions.transition(order.id, OrderStatus.OUT_FOR_DELIVERY, {
          tenantId,
          actorUserId,
          source: 'courier',
          reason: storedReason('outForDelivery').reason,
        })
      }
      await this.transitions.transition(order.id, OrderStatus.DELIVERY_FAILED, {
        tenantId,
        actorUserId,
        source: 'courier',
        reason: args.reason ?? storedReason('deliveryFailed').reason,
        orderPatch: { deliveryAttempts: { increment: 1 } } as never,
      })
      return { ok: true as const, status: OrderStatus.DELIVERY_FAILED }
    }

    // postponed — depuis SHIPPED/OFD/FAILED
    let cur = order.status
    if (cur === OrderStatus.READY_TO_SHIP || cur === OrderStatus.SHIPPED) {
      if (cur === OrderStatus.READY_TO_SHIP) {
        await this.transitions.transition(order.id, OrderStatus.SHIPPED, {
          tenantId,
          actorUserId,
          source: 'courier',
          reason: storedReason('manifest', { code: m.code }).reason,
        })
      }
      await this.transitions.transition(order.id, OrderStatus.OUT_FOR_DELIVERY, {
        tenantId,
        actorUserId,
        source: 'courier',
        reason: storedReason('outForDelivery').reason,
      })
    }
    await this.transitions.transition(order.id, OrderStatus.POSTPONED, {
      tenantId,
      actorUserId,
      source: 'courier',
      reason: args.reason ?? storedReason('postponed').reason,
      orderPatch: args.callbackAt
        ? { callbackAt: new Date(args.callbackAt) }
        : undefined,
    })
    return { ok: true as const, status: OrderStatus.POSTPONED }
  }

  async cashSummary(tenantId: string, courierUserId: string, day?: Date) {
    const start = day ? new Date(day) : new Date()
    start.setHours(0, 0, 0, 0)
    const end = new Date(start)
    end.setDate(end.getDate() + 1)
    const rows = await this.prisma.courierCashEntry.findMany({
      where: {
        tenantId,
        courierUserId,
        createdAt: { gte: start, lt: end },
      },
      include: {
        order: {
          select: { externalNumber: true, customerName: true, trackingNumber: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    })
    const total = rows.reduce((s, r) => s + Number(r.amount), 0)
    return {
      day: start.toISOString().slice(0, 10),
      total,
      currency: rows[0]?.currency ?? 'TND',
      count: rows.length,
      items: rows.map((r) => ({
        id: r.id,
        orderId: r.orderId,
        ref: r.order.externalNumber,
        customer: r.order.customerName,
        tracking: r.order.trackingNumber,
        amount: Number(r.amount),
        currency: r.currency,
        at: r.createdAt.toISOString(),
      })),
    }
  }

  /** Scan QR commande en mode livreur authentifié (membership COURIER). */
  async resolveOrderQrForCourier(userId: string, tenantId: string, raw: string) {
    const urlMatch = raw.match(/\/s\/([A-Za-z0-9_-]{16,})/)
    const token = urlMatch?.[1] ?? raw.trim()
    const hit = await this.tokens.resolveRawToken(token)
    if (!hit || hit.tenantId !== tenantId) {
      throw new NotFoundException('QR inconnu')
    }
    const allowed = await this.prisma.shippingManifestItem.findFirst({
      where: {
        orderId: hit.orderId,
        manifest: {
          tenantId,
          courierUserId: userId,
          status: { in: ['OPEN', 'CLOSED', 'IN_TRANSIT'] },
        },
      },
    })
    if (!allowed) throw new ForbiddenException('Hors de votre tournée')
    return hit
  }
}
