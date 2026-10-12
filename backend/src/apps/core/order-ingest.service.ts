import { Injectable, Logger } from '@nestjs/common'
import { OrderStatus, Prisma } from '@prisma/client'

import { PrismaService } from '../../prisma/prisma.service'
import type { NormalizedOrder } from './normalized-order'
import { canCancelFromExternal, isEditableByExternal, mapExternalStatusHint, orderStatusRank } from './order-status'

@Injectable()
export class OrderIngestService {
  private readonly logger = new Logger(OrderIngestService.name)

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Seul point d’écriture des commandes externes.
   * Idempotent sur (connectionId, externalId).
   */
  async upsertFromNormalized(input: {
    tenantId: string
    connectionId: string
    source: string
    order: NormalizedOrder
  }) {
    const { tenantId, connectionId, source, order } = input
    if (!order.externalId?.trim()) {
      throw new Error('NormalizedOrder.externalId requis')
    }

    const existing = await this.prisma.order.findUnique({
      where: {
        connectionId_externalId: {
          connectionId,
          externalId: order.externalId,
        },
      },
    })

    if (order.cancelled) {
      return this.applyExternalCancel({ tenantId, connectionId, source, order, existing })
    }

    const lines = order.lines as unknown as Prisma.InputJsonValue
    const raw = (order.raw ?? null) as Prisma.InputJsonValue

    if (!existing) {
      return this.prisma.order.create({
        data: {
          tenantId,
          connectionId,
          source,
          externalId: order.externalId,
          externalNumber: order.externalNumber ?? null,
          status: 'PENDING',
          currency: order.currency || 'TND',
          total: new Prisma.Decimal(order.total),
          shippingFee: new Prisma.Decimal(order.shippingFee ?? 0),
          isCod: order.isCod,
          paymentMethod: order.paymentMethod ?? null,
          customerName: order.customer.name,
          customerPhone: order.customer.phone,
          customerEmail: order.customer.email ?? null,
          shippingCity: order.shipping.city,
          shippingAddress: order.shipping.address,
          shippingGov: order.shipping.governorate ?? null,
          shippingNotes: order.shipping.notes ?? null,
          lines,
          externalStatus: order.externalStatus ?? null,
          cancelled: false,
          raw,
          createdAtExternal: order.createdAt,
        },
      })
    }

    if (existing.tenantId !== tenantId) {
      this.logger.warn(`Reject cross-tenant order write ${order.externalId}`)
      throw new Error('Connexion / commande hors tenant')
    }

    // Mises à jour externes : client / adresse / lignes uniquement si encore PENDING.
    if (!isEditableByExternal(existing.status)) {
      const hint = mapExternalStatusHint(order.externalStatus)
      if (hint && orderStatusRank(hint) > orderStatusRank(existing.status) && hint !== 'CANCELLED') {
        return this.prisma.order.update({
          where: { id: existing.id },
          data: {
            status: hint,
            externalStatus: order.externalStatus ?? existing.externalStatus,
            raw,
          },
        })
      }
      return existing
    }

    const nextStatus = this.pickStatus(existing.status, order.externalStatus)

    return this.prisma.order.update({
      where: { id: existing.id },
      data: {
        externalNumber: order.externalNumber ?? existing.externalNumber,
        currency: order.currency || existing.currency,
        total: new Prisma.Decimal(order.total),
        shippingFee: new Prisma.Decimal(order.shippingFee ?? 0),
        isCod: order.isCod,
        paymentMethod: order.paymentMethod ?? existing.paymentMethod,
        customerName: order.customer.name,
        customerPhone: order.customer.phone,
        customerEmail: order.customer.email ?? existing.customerEmail,
        shippingCity: order.shipping.city,
        shippingAddress: order.shipping.address,
        shippingGov: order.shipping.governorate ?? existing.shippingGov,
        shippingNotes: order.shipping.notes ?? existing.shippingNotes,
        lines,
        externalStatus: order.externalStatus ?? existing.externalStatus,
        status: nextStatus,
        raw,
      },
    })
  }

  private pickStatus(current: OrderStatus, external?: string | null): OrderStatus {
    const hint = mapExternalStatusHint(external)
    if (!hint || hint === 'CANCELLED') return current
    if (orderStatusRank(hint) > orderStatusRank(current)) return hint
    return current
  }

  private async applyExternalCancel(args: {
    tenantId: string
    connectionId: string
    source: string
    order: NormalizedOrder
    existing: Awaited<ReturnType<PrismaService['order']['findUnique']>>
  }) {
    const { tenantId, connectionId, source, order, existing } = args
    if (!existing) {
      return this.prisma.order.create({
        data: {
          tenantId,
          connectionId,
          source,
          externalId: order.externalId,
          externalNumber: order.externalNumber ?? null,
          status: 'CANCELLED',
          currency: order.currency || 'TND',
          total: new Prisma.Decimal(order.total),
          shippingFee: new Prisma.Decimal(order.shippingFee ?? 0),
          isCod: order.isCod,
          paymentMethod: order.paymentMethod ?? null,
          customerName: order.customer.name,
          customerPhone: order.customer.phone,
          customerEmail: order.customer.email ?? null,
          shippingCity: order.shipping.city,
          shippingAddress: order.shipping.address,
          shippingGov: order.shipping.governorate ?? null,
          shippingNotes: order.shipping.notes ?? null,
          lines: order.lines as unknown as Prisma.InputJsonValue,
          externalStatus: order.externalStatus ?? 'cancelled',
          cancelled: true,
          raw: (order.raw ?? null) as Prisma.InputJsonValue,
          createdAtExternal: order.createdAt,
        },
      })
    }

    if (existing.tenantId !== tenantId) throw new Error('Connexion / commande hors tenant')

    if (canCancelFromExternal(existing.status)) {
      return this.prisma.order.update({
        where: { id: existing.id },
        data: {
          status: 'CANCELLED',
          cancelled: true,
          cancelFlagged: false,
          externalStatus: order.externalStatus ?? 'cancelled',
          raw: (order.raw ?? existing.raw) as Prisma.InputJsonValue,
        },
      })
    }

    return this.prisma.order.update({
      where: { id: existing.id },
      data: {
        cancelFlagged: true,
        externalStatus: order.externalStatus ?? existing.externalStatus,
        raw: (order.raw ?? existing.raw) as Prisma.InputJsonValue,
      },
    })
  }
}
