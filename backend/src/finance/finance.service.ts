import { Injectable } from '@nestjs/common'
import { MetaMetricLevel, type OrderStatus, type Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

import { sumOutboundCogsTnd } from './finance-cogs.util'
import type { FinanceOrdersQueryDto, FinanceSummaryQueryDto } from './dto/finance-summary-query.dto'

function monthBounds(fromIso?: string, toIso?: string): { from: Date; to: Date } {
  const now = new Date()
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)
  const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
  const from = fromIso ? new Date(fromIso) : start
  const to = toIso ? new Date(toIso) : end
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return { from: start, to: end }
  return { from, to }
}

function num(d: unknown): number {
  const n = Number(d)
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0
}

@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(tenantId: string, query: FinanceSummaryQueryDto) {
    const { from, to } = monthBounds(query.from, query.to)
    const cid = query.channelIntegrationId?.trim()

    const baseOrderWhere: Prisma.UniversalOrderWhereInput = {
      tenantId,
      lastSeenAt: { gte: from, lte: to },
      ...(cid ? { channelIntegrationId: cid } : {}),
    }

    const codOnly = query.codOnly === true
    const revenueWhere: Prisma.UniversalOrderWhereInput = codOnly
      ? { ...baseOrderWhere, isCod: true }
      : baseOrderWhere

    const codWhere: Prisma.UniversalOrderWhereInput = { ...baseOrderWhere, isCod: true }

    const grossAgg = await this.prisma.universalOrder.aggregate({
      where: { ...revenueWhere, status: { in: ['CONFIRMED', 'SHIPPED'] } },
      _sum: { totalPrice: true },
    })

    const returnedAgg = await this.prisma.universalOrder.aggregate({
      where: { ...revenueWhere, status: 'RETURNED' },
      _sum: { totalPrice: true },
    })

    const byStatus = await this.prisma.universalOrder.groupBy({
      by: ['status'],
      where: codWhere,
      _count: { _all: true },
      _sum: { totalPrice: true },
    })

    const fcRow = cid
      ? await this.prisma.fulfillmentConfig.findFirst({
          where: { tenantId, channelIntegrationId: cid },
        })
      : await this.prisma.fulfillmentConfig.findFirst({
          where: { tenantId, isDefault: true },
          orderBy: { id: 'asc' },
        })

    const staffAgg = await this.prisma.hrTaskEarning.aggregate({
      where: {
        tenantId,
        status: { in: ['PENDING', 'PAID'] },
        earnedAt: { gte: from, lte: to },
      },
      _sum: { amountTnd: true },
    })

    const purchasesAgg = await this.prisma.workPurchase.aggregate({
      where: {
        spentAt: { gte: from, lte: to },
        user: { tenantId },
      },
      _sum: { amountTnd: true },
    })

    const cogsTnd = await sumOutboundCogsTnd(this.prisma, {
      tenantId,
      from,
      to,
      channelIntegrationId: cid,
      shippedOrdersOnly: true,
    })

    const fcHandling = num(fcRow?.fcHandlingFeeTnd)
    const fcPack = num(fcRow?.fcPackagingFeeTnd)
    const fcDeliv = num(fcRow?.fcDeliveryFeeTnd)
    const fcRet = num(fcRow?.fcReturnFeeTnd)
    const fcStor = num(fcRow?.fcStorageFeeTnd)
    const intDel = num(fcRow?.internalDeliveryCostTnd)
    const intRet = num(fcRow?.internalReturnCostTnd)
    const extDel = num(fcRow?.externalDeliveryCostTnd)
    const extRet = num(fcRow?.externalReturnCostTnd)

    const fcOrderCount = await this.prisma.universalOrder.count({
      where: {
        ...baseOrderWhere,
        OR: [
          { executionFulfillmentType: 'FULFILLMENT_CENTER' },
          { packPickOrder: { is: { fulfillmentType: 'FULFILLMENT_CENTER' } } },
        ],
      },
    })

    const shippedCount = await this.prisma.universalOrder.count({
      where: { ...baseOrderWhere, status: 'SHIPPED' },
    })

    const returnsCount = await this.prisma.universalOrder.count({
      where: { ...baseOrderWhere, status: 'RETURNED' },
    })

    const storageUnits = await this.prisma.inventoryItem.aggregate({
      where: {
        tenantId,
        ...(fcRow?.id ? { fulfillmentConfigId: fcRow.id } : {}),
      },
      _sum: {
        quantityFulfillment: true,
      },
    })
    const units = storageUnits._sum.quantityFulfillment ?? 0

    const fcCostTnd =
      fcOrderCount * (fcHandling + fcPack + fcDeliv) +
      returnsCount * fcRet +
      units * fcStor

    const avgDeliveryUnit = Math.max(intDel, extDel)
    const avgReturnUnit = Math.max(intRet, extRet)
    const logisticsApprox = shippedCount * avgDeliveryUnit + returnsCount * avgReturnUnit

    const staffTnd = num(staffAgg._sum.amountTnd)
    const purchasesTnd = num(purchasesAgg._sum.amountTnd)
    const grossRevenueTnd = num(grossAgg._sum.totalPrice)
    const returnsRevenueTnd = num(returnedAgg._sum.totalPrice)
    const netRevenueTnd = Math.round((grossRevenueTnd - returnsRevenueTnd) * 1000) / 1000

    const damagedOrderRows = await this.prisma.universalOrder.findMany({
      where: {
        ...revenueWhere,
        returnReceiptCondition: 'DAMAGED',
        returnReceivedAt: { gte: from, lte: to },
      },
      select: { id: true },
    })
    const damagedOrderIds = damagedOrderRows.map((o) => o.id)
    let damagedReturnsCostTnd = 0
    if (damagedOrderIds.length > 0) {
      const damagedMovements = await this.prisma.inventoryMovement.findMany({
        where: {
          tenantId,
          movementType: 'RETURN_DAMAGED',
          universalOrderId: { in: damagedOrderIds },
        },
        select: {
          quantity: true,
          inventoryItem: { select: { costPrice: true } },
        },
      })
      for (const m of damagedMovements) {
        const unit = num(m.inventoryItem?.costPrice)
        damagedReturnsCostTnd += unit * Math.abs(m.quantity)
      }
      damagedReturnsCostTnd = Math.round(damagedReturnsCostTnd * 1000) / 1000
    }

    const metaSpend = await this.prisma.metaDailyMetric.aggregate({
      where: {
        tenantId,
        level: MetaMetricLevel.ACCOUNT,
        date: { gte: from, lte: to },
      },
      _sum: { spend: true },
    })
    const metaAdsTnd = num(metaSpend._sum.spend ?? 0)

    const totalCostsTnd = Math.round(
      (fcCostTnd +
        logisticsApprox +
        cogsTnd +
        staffTnd +
        purchasesTnd +
        damagedReturnsCostTnd +
        metaAdsTnd) *
        1000,
    ) / 1000
    const netMarginTnd = Math.round((netRevenueTnd - totalCostsTnd) * 1000) / 1000
    const marginPct =
      netRevenueTnd > 0 ? Math.round((netMarginTnd / netRevenueTnd) * 1000) / 10 : 0

    const codPipeline = byStatus.map((row) => ({
      status: row.status,
      count: row._count._all,
      sumTotalTnd: num(row._sum.totalPrice),
    }))

    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      revenueScope: codOnly ? 'cod' as const : 'all' as const,
      grossRevenueTnd,
      netRevenueTnd,
      codPendingTnd: byStatus
        .filter((r) => ['PENDING', 'OPEN', 'CONFIRMED'].includes(r.status))
        .reduce((s, r) => s + num(r._sum.totalPrice), 0),
      returnsMonthTnd: returnsRevenueTnd,
      damagedReturnsCostTnd,
      netMarginEstimateTnd: netMarginTnd,
      marginPercent: marginPct,
      codPipeline,
      costs: {
        fulfillmentCenter: {
          ordersInScope: fcOrderCount,
          handlingTnd: fcOrderCount * fcHandling,
          packagingTnd: fcOrderCount * fcPack,
          deliveryTnd: fcOrderCount * fcDeliv,
          returnsTnd: returnsCount * fcRet,
          storageUnits: units,
          storageTnd: units * fcStor,
          subtotalTnd: fcCostTnd,
        },
        logistics: {
          shippedOrders: shippedCount,
          returns: returnsCount,
          deliveryCostTnd: shippedCount * avgDeliveryUnit,
          returnCostTnd: returnsCount * avgReturnUnit,
          subtotalTnd: logisticsApprox,
        },
        cogsTnd,
        damagedReturnsCostTnd,
        staffTnd,
        procurementTnd: purchasesTnd,
        metaAdsTnd,
        totalTnd: totalCostsTnd,
      },
      topProducts: [] as Array<{ name: string; revenueTnd: number }>,
    }
  }

  async listOrders(tenantId: string, query: FinanceOrdersQueryDto) {
    const { from, to } = monthBounds(query.from, query.to)
    const cid = query.channelIntegrationId?.trim()
    const limit = Math.min(100, Math.max(1, query.limit ?? 50))
    const page = Math.max(0, query.page ?? 0)
    const status = query.status?.trim() as OrderStatus | undefined
    const where: Prisma.UniversalOrderWhereInput = {
      tenantId,
      lastSeenAt: { gte: from, lte: to },
      ...(cid ? { channelIntegrationId: cid } : {}),
      ...(status ? { status } : {}),
      ...(query.isCod === true ? { isCod: true } : query.isCod === false ? { isCod: false } : {}),
    }
    const [rows, total] = await Promise.all([
      this.prisma.universalOrder.findMany({
        where,
        orderBy: { lastSeenAt: 'desc' },
        skip: page * limit,
        take: limit,
        select: {
          id: true,
          lastSeenAt: true,
          sourceOrderNumber: true,
          sourceOrderId: true,
          customerName: true,
          totalPrice: true,
          currency: true,
          status: true,
          isCod: true,
          utmSource: true,
        },
      }),
      this.prisma.universalOrder.count({ where }),
    ])
    return {
      items: rows.map((r) => ({
        id: r.id,
        date: r.lastSeenAt.toISOString(),
        orderNumber: r.sourceOrderNumber ?? r.sourceOrderId,
        customerName: r.customerName,
        amountTnd: r.totalPrice,
        currency: r.currency,
        status: r.status,
        isCod: r.isCod,
        source: r.utmSource ?? '—',
      })),
      total,
      page,
      limit,
    }
  }
}
