import { Injectable } from '@nestjs/common'
import type { OrderStatus, Prisma } from '@prisma/client'

import {
  computeBeRoas,
  type ReportingCurrency,
  reportingMoneyField,
} from '../currency/money.util'
import { FxService } from '../currency/fx.service'
import { PrismaService } from '../prisma/prisma.service'
import { sumOutboundCogsAggregate } from '../finance/finance-cogs.util'

import {
  cogsInReporting,
  countUnconvertedOrders,
  sumMetaSpend,
  sumOrderMoney,
} from './analytics-money.util'
import {
  buildAnalyticsWarnings,
  buildCurrencyBreakdown,
  mergeDeliveredByCurrency,
} from './analytics-currency.util'
import { aggregateFulfillmentAnalytics } from './analytics-fulfillment.util'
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

function periodDayCount(from: Date, to: Date): number {
  const ms = to.getTime() - from.getTime()
  if (ms < 0) return 0
  return Math.max(1, Math.ceil(ms / 86_400_000))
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

type MonetaryMetrics = {
  leadsValue: number | null
  confirmedRevenue: number | null
  deliveredRevenue: number | null
  notDeliveredRevenue: number | null
  returnsRevenue: number | null
  netRevenue: number | null
  cogs: number | null
  fulfillmentCost: number | null
  totalCogs: number | null
  returnCost: number | null
  grossMargin: number | null
  grossMarginPct: number | null
  contributionMargin: number | null
  contributionMarginPct: number | null
  adSpend: number | null
  roas: number | null
  aov: number | null
  cac: number | null
  costPerLead: number | null
  totalCostPerOrder: number | null
  beRoas: number | null
  fcrPct: number | null
  cogsPerOrder: number | null
  unitCost: number | null
  cogsReliable: boolean
}

function nullMonetaryMetrics(): MonetaryMetrics {
  return {
    leadsValue: null,
    confirmedRevenue: null,
    deliveredRevenue: null,
    notDeliveredRevenue: null,
    returnsRevenue: null,
    netRevenue: null,
    cogs: null,
    fulfillmentCost: null,
    totalCogs: null,
    returnCost: null,
    grossMargin: null,
    grossMarginPct: null,
    contributionMargin: null,
    contributionMarginPct: null,
    adSpend: null,
    roas: null,
    aov: null,
    cac: null,
    costPerLead: null,
    totalCostPerOrder: null,
    beRoas: null,
    fcrPct: null,
    cogsPerOrder: null,
    unitCost: null,
    cogsReliable: true,
  }
}

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fx: FxService,
  ) {}

  private async metaContext(tenantId: string) {
    const row = await this.prisma.metaIntegration.findUnique({
      where: { tenantId },
      select: { status: true, adAccountId: true, adAccountCurrency: true },
    })
    return {
      metaConnected: row?.status === 'CONNECTED' && Boolean(row.adAccountId?.trim()),
      adSpendCurrency: row?.adAccountCurrency?.trim().toUpperCase() || null,
    }
  }

  async getSummary(tenantId: string, query: AnalyticsSummaryQueryDto) {
    const { from, to } = dateBounds(query.from, query.to)
    const cid = query.channelIntegrationId?.trim()
    const periodDays = periodDayCount(from, to)
    const reporting: ReportingCurrency = query.reportingCurrency === 'USD' ? 'USD' : 'TND'
    const moneyField = reportingMoneyField(reporting)

    const fxMeta = await this.fx.getLatestRateMeta('USD', 'TND')

    /** Cohort = commandes créées dans la période (firstSeenAt). */
    const cohortWhere: Prisma.UniversalOrderWhereInput = {
      tenantId,
      firstSeenAt: { gte: from, lte: to },
      ...(cid ? { channelIntegrationId: cid } : {}),
    }

    const metaCtxPromise = this.metaContext(tenantId)

    const [
      totalLeads,
      confirmedLeads,
      deliveredOrders,
      cancelledOrders,
      returnedOrders,
      byStatus,
      byCurrencyLeads,
      byCurrencyDelivered,
      outboundCogs,
      metaCtx,
      unconvertedCount,
      leadsValueRaw,
      deliveredRevenueRaw,
      confirmedRevenueRaw,
      returnsRevenueRaw,
      metaSpendFromDb,
    ] = await Promise.all([
      this.prisma.universalOrder.count({ where: cohortWhere }),
      this.prisma.universalOrder.count({
        where: { ...cohortWhere, status: { in: CONFIRMED_STATUSES } },
      }),
      this.prisma.universalOrder.count({
        where: { ...cohortWhere, status: 'SHIPPED' },
      }),
      this.prisma.universalOrder.count({
        where: { ...cohortWhere, status: 'CANCELLED' },
      }),
      this.prisma.universalOrder.count({
        where: { ...cohortWhere, status: 'RETURNED' },
      }),
      this.prisma.universalOrder.groupBy({
        by: ['status'],
        where: cohortWhere,
        _count: { _all: true },
        _sum: { totalPrice: true, amountUsd: true, amountTnd: true },
      }),
      this.prisma.universalOrder.groupBy({
        by: ['currency'],
        where: cohortWhere,
        _count: { _all: true },
        _sum: { totalPrice: true },
      }),
      this.prisma.universalOrder.groupBy({
        by: ['currency'],
        where: { ...cohortWhere, status: 'SHIPPED' },
        _sum: { totalPrice: true },
      }),
      sumOutboundCogsAggregate(this.prisma, {
        tenantId,
        from,
        to,
        channelIntegrationId: cid,
        shippedOrdersOnly: true,
        cohortFirstSeenAt: true,
      }),
      metaCtxPromise,
      countUnconvertedOrders(this.prisma, {
        tenantId,
        from,
        to,
        channelIntegrationId: cid,
        reporting,
      }),
      sumOrderMoney(this.prisma, {
        tenantId,
        from,
        to,
        channelIntegrationId: cid,
        reporting,
      }),
      sumOrderMoney(this.prisma, {
        tenantId,
        from,
        to,
        channelIntegrationId: cid,
        status: 'SHIPPED',
        reporting,
      }),
      sumOrderMoney(this.prisma, {
        tenantId,
        from,
        to,
        channelIntegrationId: cid,
        status: CONFIRMED_STATUSES,
        reporting,
      }),
      sumOrderMoney(this.prisma, {
        tenantId,
        from,
        to,
        channelIntegrationId: cid,
        status: 'RETURNED',
        reporting,
      }),
      metaCtxPromise.then((ctx) =>
        ctx.metaConnected
          ? sumMetaSpend(this.prisma, {
              tenantId,
              from,
              to,
              reporting,
              cohortFrom: from,
              cohortTo: to,
            })
          : Promise.resolve(0),
      ),
    ])

    const unitsSold = outboundCogs.unitsSold
    const productCogsTnd = outboundCogs.cogsTnd
    const productCogs = cogsInReporting(productCogsTnd, reporting, fxMeta.rate)
    const cogsReliable = !(deliveredOrders > 0 && productCogs <= 0)

    const currencyBreakdown = mergeDeliveredByCurrency(
      buildCurrencyBreakdown(byCurrencyLeads),
      byCurrencyDelivered,
    )
    const revenueCurrencies = currencyBreakdown
      .filter((r) => r.leadsValue > 0 || r.deliveredRevenue > 0)
      .map((r) => r.currency)

    const manualAdSpend = query.adSpend != null && Number.isFinite(query.adSpend) ? query.adSpend : null
    const adSpendResolved =
      manualAdSpend != null && manualAdSpend > 0
        ? manualAdSpend
        : metaCtx.metaConnected
          ? metaSpendFromDb
          : manualAdSpend ?? 0

    const warnings = buildAnalyticsWarnings({
      revenueCurrencies,
      adSpendCurrency: metaCtx.adSpendCurrency,
      adSpend: adSpendResolved,
      totalLeads,
      deliveredOrders,
      unitsSold,
      periodDays,
      reportingCurrency: reporting,
      unconvertedOrderCount: unconvertedCount,
      cogsUnreliable: !cogsReliable,
    })

    const mixedWithoutReporting =
      !query.reportingCurrency && revenueCurrencies.length > 1

    const adSpendForFulfillment = round3(adSpendResolved)
    const deliveredRevenueForFulfillment = round3(deliveredRevenueRaw)

    const fulfillmentAgg = await aggregateFulfillmentAnalytics(this.prisma, {
      tenantId,
      from,
      to,
      channelIntegrationId: cid,
      reporting,
      fxRate: fxMeta.rate,
      adSpend: adSpendForFulfillment,
      totalDeliveredRevenue: deliveredRevenueForFulfillment,
    })

    let monetary: MonetaryMetrics
    let fulfillmentBreakdown = mixedWithoutReporting ? [] : fulfillmentAgg.breakdown

    if (mixedWithoutReporting) {
      warnings.push(
        'Devises sources multiples sans reportingCurrency — KPI monétaires masqués. Choisissez USD ou TND.',
      )
      monetary = nullMonetaryMetrics()
    } else {
      const leadsValue = round3(leadsValueRaw)
      const deliveredRevenue = round3(deliveredRevenueRaw)
      const confirmedRevenue = round3(confirmedRevenueRaw)
      const returnsRevenue = round3(returnsRevenueRaw)
      const notDeliveredRevenue = round3(Math.max(0, leadsValue - deliveredRevenue))
      const adSpend = adSpendForFulfillment

      const fulfillmentCost = round3(
        cogsInReporting(fulfillmentAgg.fulfillmentCostTnd, reporting, fxMeta.rate),
      )
      const returnCost = round3(
        cogsInReporting(fulfillmentAgg.returnCostTnd, reporting, fxMeta.rate),
      )
      const totalCogs = round3(productCogs + fulfillmentCost)
      const netRevenue = round3(deliveredRevenue - returnsRevenue - returnCost)

      const grossMargin = round3(deliveredRevenue - totalCogs)
      const grossMarginPct = cogsReliable ? safeDiv(grossMargin, deliveredRevenue) : null
      const contributionMargin = round3(deliveredRevenue - totalCogs - adSpend)
      const contributionMarginPct = safeDiv(contributionMargin, deliveredRevenue)

      monetary = {
        leadsValue,
        confirmedRevenue,
        deliveredRevenue,
        notDeliveredRevenue,
        returnsRevenue,
        netRevenue,
        cogs: round3(productCogs),
        fulfillmentCost,
        totalCogs,
        returnCost,
        grossMargin,
        grossMarginPct,
        contributionMargin,
        contributionMarginPct,
        adSpend,
        roas: adSpend > 0 ? safeDiv(deliveredRevenue, adSpend) : 0,
        aov: safeDiv(deliveredRevenue, deliveredOrders),
        cac: adSpend > 0 ? safeDiv(adSpend, totalLeads) : 0,
        costPerLead: adSpend > 0 ? safeDiv(adSpend, totalLeads) : 0,
        totalCostPerOrder: safeDiv(totalCogs + adSpend, deliveredOrders),
        beRoas: cogsReliable ? computeBeRoas(totalCogs, adSpend) : null,
        fcrPct: safeDiv(deliveredRevenue, leadsValue),
        cogsPerOrder: safeDiv(totalCogs, deliveredOrders),
        unitCost: safeDiv(productCogs, unitsSold),
        cogsReliable,
      }
    }

    const confirmationRate = safeDiv(confirmedLeads, totalLeads)
    const cancellationRate = safeDiv(cancelledOrders, confirmedLeads)
    const deliveryRate = safeDiv(deliveredOrders, confirmedLeads)
    const returnRate = safeDiv(returnedOrders, deliveredOrders)

    const statusBreakdown = byStatus.map((row) => {
      const sumField = row._sum[moneyField]
      const fallback =
        reporting === 'USD' && row._sum.amountUsd != null
          ? row._sum.amountUsd
          : reporting === 'TND' && row._sum.amountTnd != null
            ? row._sum.amountTnd
            : row._sum.totalPrice
      return {
        status: row.status,
        count: row._count._all,
        revenue: mixedWithoutReporting ? null : round3(num(sumField ?? fallback)),
      }
    })

    return {
      reportingCurrency: reporting,
      fxRate: fxMeta.rate,
      fxRateDate: fxMeta.rateDate,
      metrics: {
        period: { from: from.toISOString(), to: to.toISOString() },
        periodDays,
        cohortField: 'firstSeenAt' as const,
        channelIntegrationId: cid ?? null,
        primaryCurrency: reporting,
        adSpendCurrency: reporting,
        currencyBreakdown,
        warnings,

        totalLeads,
        confirmedLeads,
        deliveredOrders,
        cancelledOrders,
        returnedOrders,
        unitsSold,

        leadsValue: monetary.leadsValue,
        confirmedRevenue: monetary.confirmedRevenue,
        deliveredRevenue: monetary.deliveredRevenue,
        notDeliveredRevenue: monetary.notDeliveredRevenue,
        returnsRevenue: monetary.returnsRevenue,
        netRevenue: monetary.netRevenue,
        cogs: monetary.cogs,
        fulfillmentCost: monetary.fulfillmentCost,
        totalCogs: monetary.totalCogs,
        returnCost: monetary.returnCost,
        grossMargin: monetary.grossMargin,
        grossMarginPct: monetary.grossMarginPct,
        contributionMargin: monetary.contributionMargin,
        contributionMarginPct: monetary.contributionMarginPct,
        cogsReliable: monetary.cogsReliable,

        confirmationRate,
        cancellationRate,
        deliveryRate,
        returnRate,

        adSpend: monetary.adSpend,
        roas: monetary.roas,
        aov: monetary.aov,
        cac: monetary.cac,
        costPerLead: monetary.costPerLead,
        totalCostPerOrder: monetary.totalCostPerOrder,

        beRoas: monetary.beRoas,
        fcrPct: monetary.fcrPct,
        cogsPerOrder: monetary.cogsPerOrder,
        unitCost: monetary.unitCost,

        metaConnected: metaCtx.metaConnected,
        adSpendCohortField: 'firstSeenAt' as const,

        statusBreakdown,
        fulfillmentBreakdown,
        ordersWithoutFulfillmentType: fulfillmentAgg.ordersWithoutFulfillmentType,
        fulfillmentConfigWarnings: fulfillmentAgg.fulfillmentConfigWarnings,
      },
    }
  }

  /** BE ROAS tenant sur une période — source unique pour Meta cross-reference. */
  async computeBeRoasForPeriod(
    tenantId: string,
    from: Date,
    to: Date,
    reporting: ReportingCurrency = 'TND',
  ): Promise<number> {
    const [outboundCogs, fxMeta, adSpendFromDb, deliveredRevenueRaw] = await Promise.all([
      sumOutboundCogsAggregate(this.prisma, {
        tenantId,
        from,
        to,
        shippedOrdersOnly: true,
        cohortFirstSeenAt: true,
      }),
      this.fx.getLatestRateMeta('USD', 'TND'),
      sumMetaSpend(this.prisma, {
        tenantId,
        from,
        to,
        reporting,
        cohortFrom: from,
        cohortTo: to,
      }),
      sumOrderMoney(this.prisma, {
        tenantId,
        from,
        to,
        status: 'SHIPPED',
        reporting,
      }),
    ])
    const productCogs = cogsInReporting(outboundCogs.cogsTnd, reporting, fxMeta.rate)
    const deliveredOrders = await this.prisma.universalOrder.count({
      where: {
        tenantId,
        firstSeenAt: { gte: from, lte: to },
        status: 'SHIPPED',
      },
    })
    if (deliveredOrders > 0 && productCogs <= 0) return 0

    const fulfillmentAgg = await aggregateFulfillmentAnalytics(this.prisma, {
      tenantId,
      from,
      to,
      reporting,
      fxRate: fxMeta.rate,
      adSpend: adSpendFromDb,
      totalDeliveredRevenue: deliveredRevenueRaw,
    })
    const fulfillmentCost = cogsInReporting(
      fulfillmentAgg.fulfillmentCostTnd,
      reporting,
      fxMeta.rate,
    )
    const totalCogs = productCogs + fulfillmentCost
    return computeBeRoas(totalCogs, adSpendFromDb)
  }
}
