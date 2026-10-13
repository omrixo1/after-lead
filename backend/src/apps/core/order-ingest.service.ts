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
    /** Optional transaction client (keeps claim→DONE on one DB connection). */
    db?: Prisma.TransactionClient
    /**
     * orders/create : saute le findUnique initial (1 RTT de moins).
     * En cas de P2002 on bascule sur update.
     */
    preferCreate?: boolean
  }) {
    const { tenantId, connectionId, source, order } = input
    const db = input.db ?? this.prisma
    if (!order.externalId?.trim()) {
      throw new Error('NormalizedOrder.externalId requis')
    }

    let existing = input.preferCreate
      ? null
      : await db.order.findUnique({
          where: {
            connectionId_externalId: {
              connectionId,
              externalId: order.externalId,
            },
          },
        })

    if (order.cancelled) {
      if (!existing) {
        existing = await db.order.findUnique({
          where: {
            connectionId_externalId: {
              connectionId,
              externalId: order.externalId,
            },
          },
        })
      }
      return this.applyExternalCancel({ tenantId, connectionId, source, order, existing, db })
    }

    const lines = order.lines as unknown as Prisma.InputJsonValue
    const raw = (order.raw ?? null) as Prisma.InputJsonValue

    // Pas de findUnique (preferCreate) ou ligne absente → upsert ON CONFLICT
    // (safe en TX ; évite P2002/25P02 si orders/updated gagne la course).
    if (!existing) {
      return db.order.upsert({
        where: {
          connectionId_externalId: {
            connectionId,
            externalId: order.externalId,
          },
        },
        create: {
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
        update: {
          externalNumber: order.externalNumber ?? undefined,
          currency: order.currency || undefined,
          total: new Prisma.Decimal(order.total),
          shippingFee: new Prisma.Decimal(order.shippingFee ?? 0),
          isCod: order.isCod,
          paymentMethod: order.paymentMethod ?? undefined,
          customerName: order.customer.name,
          customerPhone: order.customer.phone,
          customerEmail: order.customer.email ?? undefined,
          shippingCity: order.shipping.city,
          shippingAddress: order.shipping.address,
          shippingGov: order.shipping.governorate ?? undefined,
          shippingNotes: order.shipping.notes ?? undefined,
          lines,
          externalStatus: order.externalStatus ?? undefined,
          raw,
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
      const changeSummary = this.diffExternalCustomerFields(existing, order)
      const basePatch: Prisma.OrderUpdateInput = {
        externalStatus: order.externalStatus ?? existing.externalStatus,
        raw,
        ...(changeSummary
          ? {
              externalChangedAt: new Date(),
              externalChangeSummary: changeSummary as Prisma.InputJsonValue,
            }
          : {}),
      }
      if (hint && orderStatusRank(hint) > orderStatusRank(existing.status) && hint !== 'CANCELLED') {
        return db.order.update({
          where: { id: existing.id },
          data: {
            ...basePatch,
            status: hint,
          },
        })
      }
      if (changeSummary) {
        return db.order.update({
          where: { id: existing.id },
          data: basePatch,
        })
      }
      return existing
    }

    const nextStatus = this.pickStatus(existing.status, order.externalStatus)

    return db.order.update({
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

  /** Diff adresse / téléphone / lignes si Shopify modifie après confirmation. */
  private diffExternalCustomerFields(
    existing: {
      customerPhone: string
      shippingAddress: string
      shippingCity: string
      lines: unknown
    },
    order: NormalizedOrder,
  ): Record<string, unknown> | null {
    const changes: Record<string, unknown> = {}
    if (order.customer.phone && order.customer.phone !== existing.customerPhone) {
      changes.phone = { from: existing.customerPhone, to: order.customer.phone }
    }
    if (order.shipping.address && order.shipping.address !== existing.shippingAddress) {
      changes.address = { from: existing.shippingAddress, to: order.shipping.address }
    }
    if (order.shipping.city && order.shipping.city !== existing.shippingCity) {
      changes.city = { from: existing.shippingCity, to: order.shipping.city }
    }
    const prevLines = JSON.stringify(existing.lines ?? [])
    const nextLines = JSON.stringify(order.lines ?? [])
    if (prevLines !== nextLines) {
      changes.lines = { fromCount: Array.isArray(existing.lines) ? existing.lines.length : 0, toCount: order.lines.length }
    }
    return Object.keys(changes).length ? changes : null
  }

  private async applyExternalCancel(args: {
    tenantId: string
    connectionId: string
    source: string
    order: NormalizedOrder
    existing: Awaited<ReturnType<PrismaService['order']['findUnique']>>
    db: Prisma.TransactionClient | PrismaService
  }) {
    const { tenantId, connectionId, source, order, existing, db } = args
    if (!existing) {
      return db.order.create({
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
      return db.order.update({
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

    return db.order.update({
      where: { id: existing.id },
      data: {
        cancelFlagged: true,
        externalStatus: order.externalStatus ?? existing.externalStatus,
        raw: (order.raw ?? existing.raw) as Prisma.InputJsonValue,
      },
    })
  }
}
