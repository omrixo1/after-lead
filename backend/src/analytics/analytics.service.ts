import { Injectable } from '@nestjs/common'
import type { OrderStatus, Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { sumOutboundCogsAggregate } from '../finance/finance-cogs.util'

import type { AnalyticsSummaryQueryDto } from './dto/analytics-summary-query.dto'

function dateBounds(fromIso?: string, toIso?: string): { from: Date; to: Date } {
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
  return Number.isFinite(n) ? n : 0
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}

function safeDiv(num: number, den: number): number {
  if (!den) return 0
  return round3(num / den)
}

const CONFIRMED_STATUSES: OrderStatus[] = ['CONFIRMED', 'SHIPPED']

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  private async isMetaConnected(tenantId: string): Promise<boolean> {
    const row = await this.prisma.metaIntegration.findUnique({
      where: { tenantId },
      select: { status: true, adAccountId: true },
    })
    return row?.status === 'CONNECTED' && Boolean(row.adAccountId?.trim())
  }

  async getSummary(tenantId: string, query: AnalyticsSummaryQueryDto) {
    const { from, to } = dateBounds(query.from, query.to)
    const cid = query.channelIntegrationId?.trim()
    const adSpend = Math.max(0, num(query.adSpend))

    const baseOrderWhere: Prisma.UniversalOrderWhereInput = {
      tenantId,
      lastSeenAt: { gte: from, lte: to },
      ...(cid ? { channelIntegrationId: cid } : {}),
    }

    const deliveredOrderWhere: Prisma.UniversalOrderWhereInput = {
      ...baseOrderWhere,
      status: 'SHIPPED',
    }

    const [
      totalLeads,
      confirmedLeads,
      deliveredOrders,
      cancelledOrders,
      returnedOrders,
      leadsValueAgg,
      confirmedRevenueAgg,
      deliveredRevenueAgg,
      byStatus,
      outboundCogs,
    ] = await Promise.all([
      this.prisma.universalOrder.count({ where: baseOrderWhere }),
      this.prisma.universalOrder.count({
        where: { ...baseOrderWhere, status: { in: CONFIRMED_STATUSES } },
      }),
      this.prisma.universalOrder.count({ where: deliveredOrderWhere }),
      this.prisma.universalOrder.count({
        where: { ...baseOrderWhere, status: 'CANCELLED' },
      }),
      this.prisma.universalOrder.count({
        where: { ...baseOrderWhere, status: 'RETURNED' },
      }),
      this.prisma.universalOrder.aggregate({
        where: baseOrderWhere,
        _sum: { totalPrice: true },
      }),
      this.prisma.universalOrder.aggregate({
        where: { ...baseOrderWhere, status: { in: CONFIRMED_STATUSES } },
        _sum: { totalPrice: true },
      }),
      this.prisma.universalOrder.aggregate({
        where: deliveredOrderWhere,
        _sum: { totalPrice: true },
      }),
      this.prisma.universalOrder.groupBy({
        by: ['status'],
        where: baseOrderWhere,
        _count: { _all: true },
        _sum: { totalPrice: true },
      }),
      sumOutboundCogsAggregate(this.prisma, {
        tenantId,
        from,
        to,
        channelIntegrationId: cid,
        shippedOrdersOnly: true,
      }),
    ])

    const unitsSold = outboundCogs.unitsSold
    const cogs = outboundCogs.cogsTnd

    const leadsValue = round3(num(leadsValueAgg._sum.totalPrice))
    const confirmedRevenue = round3(num(confirmedRevenueAgg._sum.totalPrice))
    const deliveredRevenue = round3(num(deliveredRevenueAgg._sum.totalPrice))

    const confirmationRate = safeDiv(confirmedLeads, totalLeads)
    const cancellationRate = safeDiv(cancelledOrders, totalLeads)
    const deliveryRate = safeDiv(deliveredOrders, confirmedLeads)
    const returnRate = safeDiv(returnedOrders, confirmedLeads)

    const roas = adSpend > 0 ? safeDiv(deliveredRevenue, adSpend) : 0
    const aov = safeDiv(deliveredRevenue, deliveredOrders)
    const cac = adSpend > 0 ? safeDiv(adSpend, deliveredOrders) : 0
    const grossMargin = round3(deliveredRevenue - cogs - adSpend)
    const grossMarginPct = safeDiv(grossMargin, deliveredRevenue)

    const unitCost = safeDiv(cogs, unitsSold)
    const aovMinusUnit = aov - unitCost
    const beRoas = aovMinusUnit > 0 ? safeDiv(aov, aovMinusUnit) : 0
    const fcrPct = safeDiv(deliveredRevenue, leadsValue)
    const cogsPerOrder = safeDiv(cogs, deliveredOrders)

    const statusBreakdown = byStatus.map((row) => ({
      status: row.status,
      count: row._count._all,
      revenue: round3(num(row._sum.totalPrice)),
    }))

    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      channelIntegrationId: cid ?? null,

      totalLeads,
      confirmedLeads,
      deliveredOrders,
      cancelledOrders,
      returnedOrders,
      unitsSold,

      leadsValue,
      confirmedRevenue,
      deliveredRevenue,
      cogs,
      grossMargin,
      grossMarginPct,

      confirmationRate,
      cancellationRate,
      deliveryRate,
      returnRate,

      adSpend,
      roas,
      aov,
      cac,

      beRoas,
      fcrPct,
      cogsPerOrder,
      unitCost,

      metaConnected: await this.isMetaConnected(tenantId),

      statusBreakdown,
    }
  }
}
