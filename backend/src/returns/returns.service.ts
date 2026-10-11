import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common'
import { Prisma } from '@prisma/client'

import { PackPickService } from '../pack-pick/pack-pick.service'
import { effectiveFulfillmentTypeFromOrder } from '../shopify/resolve-execution-fulfillment-type'
import { PrismaService } from '../prisma/prisma.service'
import { OrderLifecycleService } from '../shopify/order-lifecycle.service'

import type { ReturnReceiptConditionEnum } from './dto/confirm-return-received.dto'
import type { ListReturnsOrdersDto } from './dto/list-returns-orders.dto'

export type ReturnReceiptCondition = 'SELLABLE' | 'DAMAGED'

function normalizeReceiptCondition(
  raw?: ReturnReceiptConditionEnum | string | null,
): ReturnReceiptCondition {
  return String(raw ?? 'SELLABLE').trim().toUpperCase() === 'DAMAGED' ? 'DAMAGED' : 'SELLABLE'
}

function decimalToNumber(v: Prisma.Decimal | number | null | undefined): number {
  if (v == null) return 0
  return typeof v === 'number' ? v : Number(v)
}

function parseReturnReason(
  notes: string | null | undefined,
  deliveryNotes: string | null | undefined,
): string | null {
  for (const raw of [notes, deliveryNotes]) {
    if (!raw?.trim()) continue
    const trimmed = raw.trim()
    const prefixes = [/^Retour\s*[-–:]\s*/i, /^Annulation\s*[-–:]\s*/i]
    for (const re of prefixes) {
      if (re.test(trimmed)) return trimmed.replace(re, '').trim() || trimmed
    }
    if (trimmed.toLowerCase().startsWith('retour')) return trimmed
  }
  return null
}

const ORDER_INCLUDE = {
  channelIntegration: {
    select: { id: true, type: true, shopDomain: true, name: true },
  },
  fulfillmentConfig: {
    select: { type: true },
  },
  packPickOrder: {
    select: {
      id: true,
      status: true,
      fulfillmentType: true,
      assignedDriverName: true,
      carrierName: true,
      deliveryNotes: true,
      updatedAt: true,
    },
  },
} satisfies Prisma.UniversalOrderInclude

function isFulfillmentCenterOrder(row: {
  executionFulfillmentType: string | null
  fulfillmentActiveModesSnapshot?: string[] | null
  fulfillmentConfig: { type: string | null } | null
  packPickOrder: { fulfillmentType: string } | null
}): boolean {
  const exec =
    effectiveFulfillmentTypeFromOrder({
      executionFulfillmentType: row.executionFulfillmentType as never,
      fulfillmentActiveModesSnapshot: row.fulfillmentActiveModesSnapshot,
      fulfillmentConfig: row.fulfillmentConfig,
    }) ?? row.packPickOrder?.fulfillmentType
  return exec === 'FULFILLMENT_CENTER'
}

@Injectable()
export class ReturnsService {
  private readonly logger = new Logger(ReturnsService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: OrderLifecycleService,
    private readonly packPick: PackPickService,
  ) {}

  /** Retours en attente de réception entrepôt. */
  async hasActiveReturns(tenantId: string): Promise<boolean> {
    const count = await this.prisma.universalOrder.count({
      where: {
        tenantId,
        status: 'RETURNED',
        returnReceivedAt: null,
      },
    })
    return count > 0
  }

  private returnedOrdersWhere(
    tenantId: string,
    shop?: string,
    search?: string,
    received?: 'pending' | 'received' | 'all',
    warehouseId?: string,
  ): Prisma.UniversalOrderWhereInput {
    const receivedFilter =
      received === 'pending'
        ? { returnReceivedAt: null }
        : received === 'received'
          ? { returnReceivedAt: { not: null } }
          : {}
    const wh = warehouseId?.trim()

    return {
      tenantId,
      status: 'RETURNED',
      ...receivedFilter,
      ...(shop ? { channelIntegration: { is: { shopDomain: shop } } } : {}),
      ...(wh ? { warehouseId: wh } : {}),
      ...(search
        ? {
            OR: [
              { sourceOrderNumber: { contains: search, mode: 'insensitive' } },
              { sourceOrderId: { contains: search, mode: 'insensitive' } },
              { customerName: { contains: search, mode: 'insensitive' } },
              { customerPhone: { contains: search, mode: 'insensitive' } },
              {
                packPickOrder: {
                  is: { deliveryNotes: { contains: search, mode: 'insensitive' } },
                },
              },
            ],
          }
        : {}),
    }
  }

  async getSummary(tenantId: string, shop?: string, warehouseId?: string) {
    const shopKey = shop?.trim()
    const whKey = warehouseId?.trim()
    const base = this.returnedOrdersWhere(tenantId, shopKey, undefined, undefined, whKey)
    const [returnedCount, returnedSum, pendingCount, receivedCount] = await Promise.all([
      this.prisma.universalOrder.count({ where: base }),
      this.prisma.universalOrder.aggregate({
        where: base,
        _sum: { totalPrice: true },
      }),
      this.prisma.universalOrder.count({
        where: this.returnedOrdersWhere(tenantId, shopKey, undefined, 'pending', whKey),
      }),
      this.prisma.universalOrder.count({
        where: this.returnedOrdersWhere(tenantId, shopKey, undefined, 'received', whKey),
      }),
    ])
    return {
      returnedCount,
      returnedValueTnd: decimalToNumber(returnedSum._sum.totalPrice),
      pendingReceiptCount: pendingCount,
      receivedAtWarehouseCount: receivedCount,
    }
  }

  /**
   * Retours livreur : vérité = UniversalOrder RETURNED (lifecycle) + notes Pack & Pick / COD.
   */
  async listOrders(tenantId: string, query: ListReturnsOrdersDto) {
    const limit = Math.min(100, Math.max(1, query.limit ?? 40))
    const page = Math.max(0, query.page ?? 0)
    const shop = query.shopDomain?.trim()
    const search = query.search?.trim()
    const received = query.received ?? 'all'
    const warehouseId = query.warehouseId?.trim()
    const where = this.returnedOrdersWhere(tenantId, shop, search, received, warehouseId)

    const [rows, total] = await Promise.all([
      this.prisma.universalOrder.findMany({
        where,
        orderBy: { lastSeenAt: 'desc' },
        skip: page * limit,
        take: limit,
        include: ORDER_INCLUDE,
      }),
      this.prisma.universalOrder.count({ where }),
    ])

    const codByOrderId = await this.loadCodForOrders(tenantId, rows)

    const items = rows.map((row) => {
      const shopKey = row.channelIntegration?.shopDomain?.trim() ?? ''
      const cod =
        codByOrderId.get(`${shopKey}::${row.sourceOrderId}`) ??
        codByOrderId.get(`::${row.sourceOrderId}`) ??
        null
      const packPick = row.packPickOrder
      return {
        id: row.id,
        universalOrderId: row.id,
        sourceOrderId: row.sourceOrderId,
        sourceOrderNumber: row.sourceOrderNumber,
        customerName: row.customerName ?? cod?.customerName ?? null,
        customerPhone: row.customerPhone ?? cod?.customerPhone ?? null,
        totalPriceTnd: decimalToNumber(row.totalPrice),
        currency: row.currency,
        erpStatus: row.status,
        isCod: row.isCod,
        returnedAt: (packPick?.updatedAt ?? row.lastSeenAt).toISOString(),
        returnReason: parseReturnReason(cod?.notes, packPick?.deliveryNotes),
        markedByName: cod?.updatedByName ?? null,
        driverName:
          packPick?.fulfillmentType === 'LIVRAISON_EXTERNE'
            ? packPick.carrierName?.trim() || 'Transporteur externe'
            : packPick?.assignedDriverName ?? null,
        channel: row.channelIntegration
          ? {
              type: row.channelIntegration.type,
              shopDomain: row.channelIntegration.shopDomain,
              name: row.channelIntegration.name,
            }
          : null,
        cod: cod
          ? {
              status: cod.status,
              internalDeliveryStatus: cod.internalDeliveryStatus,
            }
          : null,
        packPick: packPick
          ? {
              id: packPick.id,
              status: packPick.status,
              fulfillmentType: packPick.fulfillmentType,
            }
          : null,
        returnReceivedAt: row.returnReceivedAt?.toISOString() ?? null,
        returnReceiptCondition: row.returnReceiptCondition ?? null,
        stockReintegrated: row.returnStockApplied,
        fulfillmentCenter: isFulfillmentCenterOrder(row),
      }
    })

    return {
      items,
      total,
      page,
      limit,
    }
  }

  private async loadCodForOrders(
    tenantId: string,
    orders: Array<{
      sourceOrderId: string
      channelIntegration: { shopDomain: string | null; id: string } | null
    }>,
  ) {
    type CodLite = {
      status: string
      internalDeliveryStatus: string | null
      notes: string | null
      customerName: string | null
      customerPhone: string | null
      updatedByName: string | null
    }
    const map = new Map<string, CodLite>()
    if (orders.length === 0) return map

    const orderIds = [...new Set(orders.map((o) => o.sourceOrderId))]
    const rows = await this.prisma.codOrderConfirmation.findMany({
      where: {
        tenantId,
        orderId: { in: orderIds },
      },
      select: {
        shopDomain: true,
        orderId: true,
        status: true,
        internalDeliveryStatus: true,
        notes: true,
        customerName: true,
        customerPhone: true,
        updatedByName: true,
      },
    })

    for (const cod of rows) {
      map.set(`${cod.shopDomain}::${cod.orderId}`, cod)
      map.set(`::${cod.orderId}`, cod)
    }

    return map
  }

  /** Commandes éligibles au marquage retour manuel (CONFIRMED / SHIPPED, interne ou transporteur). */
  async findMarkReturnable(
    tenantId: string,
    shop: string,
    search: string,
    limit = 8,
  ) {
    const q = search.trim()
    if (!q) return []
    const rows = await this.prisma.universalOrder.findMany({
      where: {
        tenantId,
        status: { in: ['CONFIRMED', 'SHIPPED'] },
        channelIntegration: { is: { shopDomain: shop } },
        OR: [
          { sourceOrderNumber: { contains: q, mode: 'insensitive' } },
          { sourceOrderId: { contains: q, mode: 'insensitive' } },
          { customerName: { contains: q, mode: 'insensitive' } },
          { customerPhone: { contains: q, mode: 'insensitive' } },
        ],
      },
      orderBy: { lastSeenAt: 'desc' },
      take: Math.min(20, Math.max(1, limit)),
      select: {
        id: true,
        sourceOrderId: true,
        sourceOrderNumber: true,
        status: true,
        executionFulfillmentType: true,
        customerName: true,
        customerPhone: true,
        totalPrice: true,
        currency: true,
        packPickOrder: {
          select: {
            status: true,
            fulfillmentType: true,
            carrierName: true,
          },
        },
      },
    })
    return rows.map((r) => {
      const pack = r.packPickOrder
      const fulfillmentType =
        r.executionFulfillmentType ?? pack?.fulfillmentType ?? null
      const isExternalCarrier = fulfillmentType === 'LIVRAISON_EXTERNE'
      return {
        id: r.id,
        sourceOrderId: r.sourceOrderId,
        sourceOrderNumber: r.sourceOrderNumber,
        status: r.status,
        customerName: r.customerName,
        customerPhone: r.customerPhone,
        totalPriceTnd: decimalToNumber(r.totalPrice),
        currency: r.currency,
        fulfillmentType,
        packPickStatus: pack?.status ?? null,
        carrierName: pack?.carrierName?.trim() || null,
        isExternalCarrier,
      }
    })
  }

  /**
   * Marque une commande CONFIRMED/SHIPPED comme retournée (livreur, transporteur ou autre).
   */
  async markAsReturned(
    tenantId: string,
    orderId: string,
    reason: string,
  ): Promise<{ orderId: string; status: string }> {
    const trimmedReason = reason?.trim()
    if (!trimmedReason) {
      throw new BadRequestException('Le motif du retour est requis.')
    }
    const row = await this.prisma.universalOrder.findFirst({
      where: { id: orderId, tenantId },
      select: {
        id: true,
        status: true,
        sourceOrderId: true,
        executionFulfillmentType: true,
        fulfillmentActiveModesSnapshot: true,
        fulfillmentConfig: { select: { type: true } },
        channelIntegrationId: true,
        channelIntegration: { select: { id: true, shopDomain: true } },
        packPickOrder: {
          select: { id: true, status: true, fulfillmentType: true },
        },
      },
    })
    if (!row) {
      throw new NotFoundException('Commande introuvable.')
    }
    const st = String(row.status ?? '').trim().toUpperCase()
    if (st !== 'CONFIRMED' && st !== 'SHIPPED') {
      throw new BadRequestException(
        'Seules les commandes CONFIRMED ou SHIPPED peuvent être marquées retour ici.',
      )
    }
    const note = `Retour - ${trimmedReason}`
    const pack = row.packPickOrder
    const effectiveType =
      effectiveFulfillmentTypeFromOrder(row) ?? pack?.fulfillmentType ?? null
    const isExternal = effectiveType === 'LIVRAISON_EXTERNE'

    if (pack?.fulfillmentType === 'LIVRAISON_EXTERNE' && pack.status === 'HANDED_TO_CARRIER') {
      await this.packPick.cancel(tenantId, pack.id, {
        deliveryNotes: note,
        internalDeliveryStatus: 'returned',
      })
      return { orderId, status: 'RETURNED' }
    }

    if (pack) {
      await this.prisma.packPickOrder.updateMany({
        where: { universalOrderId: orderId },
        data: { deliveryNotes: note, status: 'CANCELLED' },
      })
    }

    await this.lifecycle.safeOnOrderStatusChange(orderId, 'ORDER_RETURNED', tenantId)
    await this.syncCodReturnedConfirmation(tenantId, row, note, isExternal)
    return { orderId, status: 'RETURNED' }
  }

  private async syncCodReturnedConfirmation(
    tenantId: string,
    order: {
      sourceOrderId: string
      channelIntegrationId: string | null
      channelIntegration: { id: string; shopDomain: string | null } | null
    },
    note: string,
    externalCarrier = false,
  ): Promise<void> {
    const orderId = order.sourceOrderId?.trim()
    const channelId = order.channelIntegrationId?.trim()
    const shopDomain = order.channelIntegration?.shopDomain?.trim()
    if (!orderId || (!channelId && !shopDomain)) return

    const existing = await this.prisma.codOrderConfirmation.findFirst({
      where: {
        tenantId,
        orderId,
        ...(channelId
          ? {
              OR: [
                { channelIntegrationId: channelId },
                ...(shopDomain ? [{ shopDomain }] : []),
              ],
            }
          : { shopDomain: shopDomain! }),
      },
      select: { id: true, notes: true },
    })
    if (!existing) return

    const mergedNotes = existing.notes?.trim()
      ? `${existing.notes.trim()}\n${note}`
      : note

    await this.prisma.codOrderConfirmation.update({
      where: { id: existing.id },
      data: {
        status: 'returned',
        ...(externalCarrier
          ? { deliveryType: 'shipper', internalDeliveryStatus: null }
          : { deliveryType: 'internal', internalDeliveryStatus: 'returned' }),
        notes: mergedNotes,
        updatedAt: new Date(),
      },
    })
  }

  /**
   * Réception physique en entrepôt : ENDOMMAGÉ → stock endommagé ;
   * vendable sans OUTBOUND → libération réservation ; vendable expédié → réintégration stock.
   */
  async confirmReturnReceived(
    tenantId: string,
    orderId: string,
    userId: string,
    conditionInput?: ReturnReceiptConditionEnum | string | null,
  ): Promise<{
    orderId: string
    returnReceivedAt: string
    returnReceiptCondition: ReturnReceiptCondition
    stockApplied: boolean
    stockWarning: boolean
  }> {
    const condition = normalizeReceiptCondition(conditionInput)
    const row = await this.prisma.universalOrder.findFirst({
      where: { id: orderId, tenantId },
      select: {
        id: true,
        status: true,
        returnReceivedAt: true,
        returnReceiptCondition: true,
        returnStockApplied: true,
      },
    })
    if (!row) {
      throw new NotFoundException('Commande retour introuvable.')
    }
    if (row.status !== 'RETURNED') {
      throw new BadRequestException('Seules les commandes en statut RETURNED peuvent être reçues.')
    }
    if (row.returnReceivedAt) {
      return {
        orderId: row.id,
        returnReceivedAt: row.returnReceivedAt.toISOString(),
        returnReceiptCondition: row.returnReceiptCondition ?? condition,
        stockApplied: row.returnStockApplied,
        stockWarning: false,
      }
    }

    const priorReturnLikeMovement = await this.prisma.inventoryMovement.findFirst({
      where: {
        universalOrderId: orderId,
        movementType: { in: ['RETURN', 'RELEASE', 'RETURN_DAMAGED'] },
      },
      select: { id: true, movementType: true, trigger: true },
    })

    const legacyReturnMovement =
      priorReturnLikeMovement?.movementType === 'RETURN' &&
      priorReturnLikeMovement.trigger === 'ORDER_RETURNED'
        ? priorReturnLikeMovement
        : null

    const priorReceiptMovement = await this.prisma.inventoryMovement.findFirst({
      where: {
        universalOrderId: orderId,
        trigger: { in: ['RETURN_RECEIVED_AT_WAREHOUSE', 'RETURN_RECEIVED_DAMAGED_AT_WAREHOUSE'] },
      },
      select: { id: true, trigger: true },
    })

    let stockWarning = false
    let stockApplied = false
    if (!priorReceiptMovement) {
      if (legacyReturnMovement && condition !== 'DAMAGED') {
        this.logger.warn(
          `[RETURNS] RETURN already applied via lifecycle for order=${orderId}, skipping duplicate stock movement`,
        )
        stockApplied = true
      } else if (legacyReturnMovement && condition === 'DAMAGED') {
        this.logger.warn(
          `[RETURNS] Legacy ORDER_RETURNED found for order=${orderId}, applying RETURN_DAMAGED at warehouse receipt`,
        )
        const applied = await this.lifecycle.applyReturnStockReceived(
          orderId,
          tenantId,
          condition,
        )
        stockWarning = applied.stockWarning
        stockApplied = true
      } else {
        const applied = await this.lifecycle.applyReturnStockReceived(
          orderId,
          tenantId,
          condition,
        )
        stockWarning = applied.stockWarning
        stockApplied = true
      }
    }

    const now = new Date()
    await this.prisma.universalOrder.update({
      where: { id: orderId },
      data: {
        returnReceivedAt: now,
        returnReceivedById: userId,
        returnReceiptCondition: condition,
        returnStockApplied: stockApplied,
      },
    })

    return {
      orderId,
      returnReceivedAt: now.toISOString(),
      returnReceiptCondition: condition,
      stockApplied,
      stockWarning,
    }
  }

  async confirmReturnReceivedBulk(
    tenantId: string,
    orderIds: string[],
    userId: string,
    conditionInput?: ReturnReceiptConditionEnum | string | null,
  ): Promise<{
    results: Array<
      | ({
          orderId: string
          ok: true
          returnReceivedAt: string
          stockApplied: boolean
          stockWarning: boolean
        })
      | { orderId: string; ok: false; error: string }
    >
  }> {
    const condition = normalizeReceiptCondition(conditionInput)
    const unique = [...new Set(orderIds.map((id) => id.trim()).filter(Boolean))]
    if (unique.length === 0) {
      throw new BadRequestException('Aucun identifiant de commande.')
    }
    const results = await Promise.all(
      unique.map(async (orderId) => {
        try {
          const row = await this.confirmReturnReceived(
            tenantId,
            orderId,
            userId,
            condition,
          )
          return { ok: true as const, ...row }
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Confirmation impossible.'
          return { orderId, ok: false as const, error: message }
        }
      }),
    )
    return { results }
  }
}
