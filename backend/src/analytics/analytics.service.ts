import { Injectable } from '@nestjs/common'
import type { FulfillmentType, OrderStatus, Prisma } from '@prisma/client'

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
import type {
  AnalyticsProductsQueryDto,
  AnalyticsSummaryQueryDto,
  AnalyticsTrendsQueryDto,
} from './dto/analytics-summary-query.dto'
import { periodBucketsIso } from './analytics-period.util'
import {
  buildAppliedFilters,
  campaignFilterWarnings,
  computeFilteredCohortMetrics,
  filterOrdersByCampaign,
  filterOrdersByFulfillmentType,
  filterOrdersBySkus,
  globalUtmWarning,
  loadVariantSkuMap,
  resolveCampaignUtmValues,
  type AdSpendAllocationMethod,
  type CohortOrderRow,
} from './analytics-filtered-cohort.util'
import { sumMatchingLineRevenue } from './analytics-order-lines.util'
import { listDeliveredProducts } from './analytics-products.util'
import {
  computeAnalyticsReadiness,
  type AnalyticsReadiness,
} from './analytics-readiness.util'
import { resolveConfirmationAnalytics } from './analytics-confirmation.util'
import {
  computeDashboardConfirmationKpis,
  listConfirmationKpiAgents,
  type ConfirmationKpiAgentOption,
  type ConfirmationKpiScope,
  type DashboardConfirmationKpis,
} from './dashboard-confirmation-kpis.util'
import type {
  ConfirmationKpiFiltersQueryDto,
  ConfirmationKpisQueryDto,
  ConfirmationKpisTrendsQueryDto,
} from './dto/confirmation-kpis-query.dto'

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
  confirmationCost: number | null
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
  costPerDelivery: number | null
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
    confirmationCost: null,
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
    costPerDelivery: null,
    totalCostPerOrder: null,
    beRoas: null,
    fcrPct: null,
    cogsPerOrder: null,
    unitCost: null,
    cogsReliable: true,
  }
}

type SummaryPayload = {
  reportingCurrency: ReportingCurrency
  fxRate: number
  fxRateDate: string
  appliedFilters?: ReturnType<typeof buildAppliedFilters>
  metrics: Record<string, unknown>
}

@Injectable()
export class AnalyticsService {
  private readonly summaryCache = new Map<
    string,
    { expiresAt: number; value: SummaryPayload & { analyticsReadiness: AnalyticsReadiness } }
  >()
  private readonly summaryCacheTtlMs = 120_000
  private readonly trendsCache = new Map<
    string,
    { expiresAt: number; value: { buckets: { metrics: Record<string, unknown> }[] } }
  >()
  private readonly trendsCacheTtlMs = 300_000

  constructor(
    private readonly prisma: PrismaService,
    private readonly fx: FxService,
  ) {}

  private summaryCacheKey(tenantId: string, query: AnalyticsSummaryQueryDto): string {
    const campaigns = [...(query.campaignIds ?? [])].sort().join(',')
    const skuList = [...(query.skus ?? [])].sort().join(',')
    return [
      tenantId,
      query.channelIntegrationId?.trim() ?? '',
      query.from ?? '',
      query.to ?? '',
      query.reportingCurrency ?? '',
      query.adSpend != null ? String(query.adSpend) : '',
      campaigns,
      skuList,
      query.fulfillmentType ?? '',
    ].join('|')
  }

  async getSummary(tenantId: string, query: AnalyticsSummaryQueryDto) {
    const key = this.summaryCacheKey(tenantId, query)
    const cached = this.summaryCache.get(key)
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value
    }
    const body = await this.computeSummary(tenantId, query)
    const value = await this.attachReadiness(tenantId, query, body)
    this.summaryCache.set(key, { expiresAt: Date.now() + this.summaryCacheTtlMs, value })
    return value
  }

  private trendsCacheKey(tenantId: string, query: AnalyticsTrendsQueryDto): string {
    const bucketCount = query.buckets ?? 6
    return `trends:${bucketCount}:${this.summaryCacheKey(tenantId, query)}`
  }

  async getTrends(tenantId: string, query: AnalyticsTrendsQueryDto) {
    const key = this.trendsCacheKey(tenantId, query)
    const cached = this.trendsCache.get(key)
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value
    }

    const { from, to } = dateBounds(query.from, query.to)
    const bucketCount = query.buckets ?? 6
    const specs = periodBucketsIso(from.toISOString(), to.toISOString(), bucketCount)
    const buckets: { metrics: Record<string, unknown> }[] = []

    for (const spec of specs) {
      const bucketQuery: AnalyticsSummaryQueryDto = {
        ...query,
        from: spec.from,
        to: spec.to,
      }
      const body = await this.computeSummary(tenantId, bucketQuery)
      buckets.push({ metrics: body.metrics })
    }

    const value = { buckets }
    this.trendsCache.set(key, { expiresAt: Date.now() + this.trendsCacheTtlMs, value })
    return value
  }

  private async attachReadiness(
    tenantId: string,
    query: AnalyticsSummaryQueryDto,
    payload: SummaryPayload,
  ) {
    const { from, to } = dateBounds(query.from, query.to)
    const cid = query.channelIntegrationId?.trim()
    const metrics = payload.metrics as {
      totalLeads: number
      metaConnected: boolean
      fulfillmentConfigWarnings: import('./analytics-fulfillment.util').FulfillmentConfigWarning[]
      warnings: string[]
    }
    const utmCoverageRate =
      (payload.appliedFilters?.utmCoverageRate as number | undefined) ??
      safeDiv(
        await this.countUtmPopulated({
          tenantId,
          firstSeenAt: { gte: from, lte: to },
          ...(cid ? { channelIntegrationId: cid } : {}),
        }),
        metrics.totalLeads,
      )

    const analyticsReadiness = await computeAnalyticsReadiness(this.prisma, {
      tenantId,
      from,
      to,
      channelIntegrationId: cid,
      ordersInPeriod: metrics.totalLeads,
      utmCoverageRate,
      metaConnected: metrics.metaConnected,
      fulfillmentConfigWarnings: metrics.fulfillmentConfigWarnings,
      confirmationWorkflowActive: Boolean(
        (payload.metrics as { confirmationWorkflowActive?: boolean }).confirmationWorkflowActive,
      ),
    })

    return { ...payload, analyticsReadiness }
  }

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

  private async resolveTenantFulfillmentMeta(tenantId: string) {
    const fcConfig = await this.prisma.fulfillmentConfig.findFirst({
      where: { tenantId, type: 'FULFILLMENT_CENTER' },
      select: { fulfillmentCenterConfirmationMode: true, fcName: true },
      orderBy: { isDefault: 'desc' },
    })
    const raw = fcConfig?.fulfillmentCenterConfirmationMode?.trim()
    const fcConfirmationMode =
      raw === 'INTERNAL_TEAM' || raw === 'INTERNAL'
        ? ('INTERNAL_TEAM' as const)
        : raw === 'FULFILLMENT_CENTER'
          ? ('FULFILLMENT_CENTER' as const)
          : null
    return {
      fcConfirmationMode,
      fcName: fcConfig?.fcName?.trim() ?? null,
    }
  }

  private allocateAdSpend(
    totalAdSpend: number,
    filteredDeliveredRevenue: number,
    totalDeliveredRevenue: number,
  ): number {
    if (totalAdSpend <= 0) return 0
    if (totalDeliveredRevenue <= 0) return round3(totalAdSpend)
    return round3(totalAdSpend * (filteredDeliveredRevenue / totalDeliveredRevenue))
  }

  async listProducts(tenantId: string, query: AnalyticsProductsQueryDto) {
    const { from, to } = dateBounds(query.from, query.to)
    const reporting: ReportingCurrency = query.reportingCurrency === 'USD' ? 'USD' : 'TND'
    const products = await listDeliveredProducts(this.prisma, {
      tenantId,
      from,
      to,
      channelIntegrationId: query.channelIntegrationId,
      reporting,
    })
    return { reportingCurrency: reporting, products }
  }

  private async countUtmPopulated(
    cohortWhere: Prisma.UniversalOrderWhereInput,
  ): Promise<number> {
    return this.prisma.universalOrder.count({
      where: {
        ...cohortWhere,
        AND: [{ utmCampaign: { not: null } }, { NOT: { utmCampaign: '' } }],
      },
    })
  }

  private async computeSummary(tenantId: string, query: AnalyticsSummaryQueryDto) {
    const { from, to } = dateBounds(query.from, query.to)
    const cid = query.channelIntegrationId?.trim()
    const campaignIds = query.campaignIds?.filter(Boolean) ?? []
    const skus = query.skus?.filter(Boolean) ?? []
    const fulfillmentType = query.fulfillmentType
    const hasFilters =
      campaignIds.length > 0 || skus.length > 0 || fulfillmentType != null

    const periodDays = periodDayCount(from, to)
    const reporting: ReportingCurrency = query.reportingCurrency === 'USD' ? 'USD' : 'TND'
    const moneyField = reportingMoneyField(reporting)

    const fxMeta = await this.fx.getLatestRateMeta('USD', 'TND')

    const cohortWhere: Prisma.UniversalOrderWhereInput = {
      tenantId,
      firstSeenAt: { gte: from, lte: to },
      ...(cid ? { channelIntegrationId: cid } : {}),
    }

    const [ordersTotal, utmPopulated] = await Promise.all([
      this.prisma.universalOrder.count({ where: cohortWhere }),
      this.countUtmPopulated(cohortWhere),
    ])
    const utmCoverageRate = safeDiv(utmPopulated, ordersTotal)

    if (hasFilters) {
      return this.getSummaryFiltered(tenantId, query, {
        from,
        to,
        cid,
        periodDays,
        reporting,
        fxMeta,
        cohortWhere,
        campaignIds,
        skus,
        fulfillmentType,
        ordersTotal,
        utmCoverageRate,
      })
    }

    const metaCtxPromise = this.metaContext(tenantId)
    const fulfillmentMetaPromise = this.resolveTenantFulfillmentMeta(tenantId)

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
      fulfillmentMeta,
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
      fulfillmentMetaPromise,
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

    const globalUtm = globalUtmWarning(utmCoverageRate)
    if (globalUtm) warnings.push(globalUtm)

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

    const activeFulfillmentTypes = fulfillmentAgg.breakdown.map((row) => row.type)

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
      const confirmationCost = round3(
        cogsInReporting(fulfillmentAgg.confirmationCostTnd, reporting, fxMeta.rate),
      )
      const returnCost = round3(
        cogsInReporting(fulfillmentAgg.returnCostTnd, reporting, fxMeta.rate),
      )
      const totalCogs = round3(productCogs + fulfillmentCost + confirmationCost)
      const netRevenue = round3(deliveredRevenue - returnsRevenue - returnCost)

      const grossMargin = round3(deliveredRevenue - totalCogs)
      const grossMarginPct = cogsReliable ? safeDiv(grossMargin, deliveredRevenue) : null
      const contributionMargin = round3(deliveredRevenue - totalCogs - adSpend)
      const contributionMarginPct = safeDiv(contributionMargin, deliveredRevenue)
      const acquisitionCost = round3(adSpend + confirmationCost)

      monetary = {
        leadsValue,
        confirmedRevenue,
        deliveredRevenue,
        notDeliveredRevenue,
        returnsRevenue,
        netRevenue,
        cogs: round3(productCogs),
        fulfillmentCost,
        confirmationCost,
        totalCogs,
        returnCost,
        grossMargin,
        grossMarginPct,
        contributionMargin,
        contributionMarginPct,
        adSpend,
        roas: adSpend > 0 ? safeDiv(deliveredRevenue, adSpend) : 0,
        aov: safeDiv(deliveredRevenue, deliveredOrders),
        cac: acquisitionCost > 0 ? safeDiv(acquisitionCost, totalLeads) : 0,
        costPerLead: adSpend > 0 ? safeDiv(adSpend, totalLeads) : 0,
        costPerDelivery: safeDiv(adSpend + fulfillmentCost, deliveredOrders),
        totalCostPerOrder: safeDiv(totalCogs + adSpend, deliveredOrders),
        beRoas: cogsReliable ? computeBeRoas(totalCogs, adSpend) : null,
        fcrPct: safeDiv(deliveredRevenue, leadsValue),
        cogsPerOrder: safeDiv(totalCogs, deliveredOrders),
        unitCost: safeDiv(productCogs, unitsSold),
        cogsReliable,
      }
    }

    const confirmation = await resolveConfirmationAnalytics(this.prisma, {
      tenantId,
      from,
      to,
      channelIntegrationId: cid,
      totalLeads,
      orderConfirmedLeads: confirmedLeads,
      orderCancelledOrders: cancelledOrders,
      deliveredOrders,
      returnedOrders,
      fcConfirmationMode: fulfillmentMeta.fcConfirmationMode,
    })

    const {
      confirmedLeads: confirmedLeadsOut,
      cancelledOrders: cancelledOrdersOut,
      confirmationRate,
      cancellationRate,
      confirmationWorkflowActive,
      codLeads,
      nonCodLeads,
      codDeliveredOrders,
      nonCodDeliveredOrders,
      codReturnedOrders,
      deliveryRate,
      returnRate,
    } = confirmation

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
        confirmedLeads: confirmedLeadsOut,
        deliveredOrders,
        cancelledOrders: cancelledOrdersOut,
        returnedOrders,
        unitsSold,
        codLeads,
        nonCodLeads,
        confirmationWorkflowActive,
        codDeliveredOrders,
        nonCodDeliveredOrders,
        codReturnedOrders,

        leadsValue: monetary.leadsValue,
        confirmedRevenue: monetary.confirmedRevenue,
        deliveredRevenue: monetary.deliveredRevenue,
        notDeliveredRevenue: monetary.notDeliveredRevenue,
        returnsRevenue: monetary.returnsRevenue,
        netRevenue: monetary.netRevenue,
        cogs: monetary.cogs,
        fulfillmentCost: monetary.fulfillmentCost,
        confirmationCost: monetary.confirmationCost,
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
        costPerDelivery: monetary.costPerDelivery,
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
        fcConfirmationMode: fulfillmentMeta.fcConfirmationMode,
        fcName: fulfillmentMeta.fcName,
        activeFulfillmentTypes,
      },
    }
  }

  private async getSummaryFiltered(
    tenantId: string,
    query: AnalyticsSummaryQueryDto,
    ctx: {
      from: Date
      to: Date
      cid: string | undefined
      periodDays: number
      reporting: ReportingCurrency
      fxMeta: { rate: number; rateDate: string }
      cohortWhere: Prisma.UniversalOrderWhereInput
      campaignIds: string[]
      skus: string[]
      fulfillmentType?: FulfillmentType
      ordersTotal: number
      utmCoverageRate: number
    },
  ) {
    const {
      from,
      to,
      cid,
      periodDays,
      reporting,
      fxMeta,
      cohortWhere,
      campaignIds,
      skus,
      fulfillmentType,
      ordersTotal,
      utmCoverageRate,
    } = ctx

    const [metaCtx, fulfillmentMeta] = await Promise.all([
      this.metaContext(tenantId),
      this.resolveTenantFulfillmentMeta(tenantId),
    ])

    const variantSkuMap =
      skus.length > 0 ? await loadVariantSkuMap(this.prisma, tenantId) : new Map()
    const utmValues =
      campaignIds.length > 0
        ? await resolveCampaignUtmValues(this.prisma, tenantId, campaignIds)
        : []

    const campaignNameRows =
      campaignIds.length > 0
        ? await this.prisma.metaDailyMetric.findMany({
            where: { tenantId, campaignId: { in: campaignIds }, level: 'CAMPAIGN' },
            select: { campaignId: true, campaignName: true },
            distinct: ['campaignId'],
          })
        : []
    const campaignNames = campaignIds.map(
      (id) => campaignNameRows.find((r) => r.campaignId === id)?.campaignName?.trim() || id,
    )

    const baseOrders = await this.prisma.universalOrder.findMany({
      where: cohortWhere,
      select: {
        id: true,
        sourceOrderId: true,
        status: true,
        totalPrice: true,
        amountUsd: true,
        amountTnd: true,
        currency: true,
        lineItems: true,
        utmCampaign: true,
        executionFulfillmentType: true,
        fulfillmentConfig: { select: { type: true } },
      },
    })

    const cohortRows: CohortOrderRow[] = baseOrders.map((o) => ({
      id: o.id,
      sourceOrderId: o.sourceOrderId,
      status: o.status,
      totalPrice: o.totalPrice,
      amountUsd: o.amountUsd,
      amountTnd: o.amountTnd,
      currency: o.currency,
      lineItems: o.lineItems,
      utmCampaign: o.utmCampaign,
      executionFulfillmentType: o.executionFulfillmentType,
      fulfillmentConfigType: o.fulfillmentConfig?.type ?? null,
    }))

    let scoped: CohortOrderRow[] = cohortRows
    if (campaignIds.length > 0) scoped = filterOrdersByCampaign(scoped, utmValues)
    if (skus.length > 0) scoped = filterOrdersBySkus(scoped, skus, variantSkuMap)

    const skuSet = skus.length > 0 ? new Set(skus) : null
    const scopedCohort = computeFilteredCohortMetrics(scoped, reporting, skuSet, variantSkuMap)

    let filtered = scoped
    if (fulfillmentType) filtered = filterOrdersByFulfillmentType(filtered, fulfillmentType)
    const cohort = computeFilteredCohortMetrics(filtered, reporting, skuSet, variantSkuMap)

    const {
      totalLeads,
      confirmedLeads,
      deliveredOrders,
      cancelledOrders,
      returnedOrders,
      leadsValue,
      deliveredRevenue,
      confirmedRevenue,
      returnsRevenue,
      unitsSold,
      filteredOrderIds,
    } = cohort

    const activeFulfillmentTypes = [
      ...new Set(
        scoped
          .map((o) => o.executionFulfillmentType ?? o.fulfillmentConfigType)
          .filter((t): t is FulfillmentType => t != null),
      ),
    ]

    const [outboundCogs, fulfillmentAgg, metaSpendFromDb, unconvertedCount] = await Promise.all([
      sumOutboundCogsAggregate(this.prisma, {
        tenantId,
        from,
        to,
        channelIntegrationId: cid,
        shippedOrdersOnly: true,
        cohortFirstSeenAt: true,
        skus: skus.length > 0 ? skus : undefined,
        orderIds: filteredOrderIds.length > 0 ? filteredOrderIds : undefined,
      }),
      aggregateFulfillmentAnalytics(this.prisma, {
        tenantId,
        from,
        to,
        channelIntegrationId: cid,
        reporting,
        fxRate: fxMeta.rate,
        adSpend: 0,
        totalDeliveredRevenue: deliveredRevenue,
        orderIds: filteredOrderIds.length > 0 ? filteredOrderIds : undefined,
      }),
      metaCtx.metaConnected
        ? sumMetaSpend(this.prisma, {
            tenantId,
            from,
            to,
            reporting,
            cohortFrom: from,
            cohortTo: to,
            campaignIds: campaignIds.length > 0 ? campaignIds : undefined,
          })
        : Promise.resolve(0),
      countUnconvertedOrders(this.prisma, {
        tenantId,
        from,
        to,
        channelIntegrationId: cid,
        reporting,
      }),
    ])

    const productCogsTnd = outboundCogs.cogsTnd
    const productCogs = cogsInReporting(productCogsTnd, reporting, fxMeta.rate)
    const cogsReliable = !(deliveredOrders > 0 && productCogs <= 0)

    const manualAdSpend = query.adSpend != null && Number.isFinite(query.adSpend) ? query.adSpend : null
    const baseAdSpend =
      campaignIds.length > 0
        ? metaSpendFromDb
        : manualAdSpend != null && manualAdSpend > 0
          ? manualAdSpend
          : metaCtx.metaConnected
            ? metaSpendFromDb
            : manualAdSpend ?? 0

    const hasCampaignFilter = campaignIds.length > 0
    const hasFulfillmentFilter = fulfillmentType != null
    let adSpendAllocationMethod: AdSpendAllocationMethod | null = null
    let adSpendAllocationSharePct: number | null = null
    let adSpendResolved = baseAdSpend

    if (hasFulfillmentFilter && hasCampaignFilter) {
      adSpendAllocationMethod = 'campaign_direct'
    } else if (hasFulfillmentFilter) {
      adSpendResolved = this.allocateAdSpend(
        baseAdSpend,
        deliveredRevenue,
        scopedCohort.deliveredRevenue,
      )
      adSpendAllocationMethod = 'proportional'
      adSpendAllocationSharePct =
        scopedCohort.deliveredRevenue > 0
          ? round3((deliveredRevenue / scopedCohort.deliveredRevenue) * 100)
          : null
    }

    const fulfillmentCost = round3(
      cogsInReporting(fulfillmentAgg.fulfillmentCostTnd, reporting, fxMeta.rate),
    )
    const confirmationCost = round3(
      cogsInReporting(fulfillmentAgg.confirmationCostTnd, reporting, fxMeta.rate),
    )
    const returnCost = round3(
      cogsInReporting(fulfillmentAgg.returnCostTnd, reporting, fxMeta.rate),
    )
    const totalCogs = round3(productCogs + fulfillmentCost + confirmationCost)
    const notDeliveredRevenue = round3(Math.max(0, leadsValue - deliveredRevenue))
    const netRevenue = round3(deliveredRevenue - returnsRevenue - returnCost)
    const grossMargin = round3(deliveredRevenue - totalCogs)
    const grossMarginPct = cogsReliable ? safeDiv(grossMargin, deliveredRevenue) : null
    const adSpend = round3(adSpendResolved)
    const acquisitionCost = round3(adSpend + confirmationCost)
    const contributionMargin = round3(deliveredRevenue - totalCogs - adSpend)
    const contributionMarginPct = safeDiv(contributionMargin, deliveredRevenue)

    const warnings: string[] = []
    if (campaignIds.length > 0) warnings.push(...campaignFilterWarnings(utmCoverageRate, campaignIds))
    const globalUtm = globalUtmWarning(utmCoverageRate)
    if (globalUtm) warnings.push(globalUtm)
    if (unconvertedCount > 0) {
      warnings.push(
        `${unconvertedCount} commande(s) sans montant ${reporting} — resynchronisez ou attendez la normalisation FX.`,
      )
    }

    const confirmation = await resolveConfirmationAnalytics(this.prisma, {
      tenantId,
      from,
      to,
      channelIntegrationId: cid,
      totalLeads,
      orderConfirmedLeads: confirmedLeads,
      orderCancelledOrders: cancelledOrders,
      deliveredOrders,
      returnedOrders,
      fcConfirmationMode: fulfillmentMeta.fcConfirmationMode,
      sourceOrderIds: filtered.map((o) => o.sourceOrderId),
    })

    const {
      confirmedLeads: confirmedLeadsOut,
      cancelledOrders: cancelledOrdersOut,
      confirmationRate,
      cancellationRate,
      confirmationWorkflowActive,
      codLeads,
      nonCodLeads,
      codDeliveredOrders,
      nonCodDeliveredOrders,
      codReturnedOrders,
      deliveryRate,
      returnRate,
    } = confirmation

    const costPerDelivery = safeDiv(adSpend + fulfillmentCost, deliveredOrders)

    const orderReportingMoney = (order: CohortOrderRow): number => {
      if (reporting === 'USD') {
        if (order.amountUsd != null && order.amountUsd > 0) return order.amountUsd
        if (order.currency.toUpperCase() === 'USD') return order.totalPrice
        return 0
      }
      if (order.amountTnd != null && order.amountTnd > 0) return order.amountTnd
      if (order.currency.toUpperCase() === 'TND') return order.totalPrice
      return 0
    }

    const statusCounts = new Map<string, { count: number; revenue: number }>()
    for (const order of filtered) {
      const money = orderReportingMoney(order)
      const rev =
        skuSet && skuSet.size > 0
          ? sumMatchingLineRevenue(order.lineItems, skuSet, variantSkuMap, money)
          : money
      const prev = statusCounts.get(order.status) ?? { count: 0, revenue: 0 }
      prev.count += 1
      prev.revenue += rev
      statusCounts.set(order.status, prev)
    }

    const statusBreakdown = [...statusCounts.entries()].map(([status, row]) => ({
      status,
      count: row.count,
      revenue: round3(row.revenue),
    }))

    const fulfillmentBreakdown = fulfillmentAgg.breakdown.map((row) => {
      const adSpendShare =
        adSpend > 0 && deliveredRevenue > 0
          ? round3(adSpend * (row.deliveredRevenue / deliveredRevenue))
          : 0
      return {
        ...row,
        beRoas: adSpendShare > 0 ? round3((row.totalCost + adSpendShare) / adSpendShare) : row.beRoas,
      }
    })

    return {
      reportingCurrency: reporting,
      fxRate: fxMeta.rate,
      fxRateDate: fxMeta.rateDate,
      appliedFilters: buildAppliedFilters({
        campaignIds: campaignIds.length > 0 ? campaignIds : undefined,
        campaignNames: campaignIds.length > 0 ? campaignNames : undefined,
        skus: skus.length > 0 ? skus : undefined,
        fulfillmentType,
        adSpendAllocationMethod,
        adSpendAllocationSharePct,
        utmCoverageRate,
        ordersMatched: totalLeads,
        ordersTotal,
      }),
      metrics: {
        period: { from: from.toISOString(), to: to.toISOString() },
        periodDays,
        cohortField: 'firstSeenAt' as const,
        channelIntegrationId: cid ?? null,
        primaryCurrency: reporting,
        adSpendCurrency: reporting,
        currencyBreakdown: [],
        warnings,

        totalLeads,
        confirmedLeads: confirmedLeadsOut,
        deliveredOrders,
        cancelledOrders: cancelledOrdersOut,
        returnedOrders,
        unitsSold,
        codLeads,
        nonCodLeads,
        confirmationWorkflowActive,
        codDeliveredOrders,
        nonCodDeliveredOrders,
        codReturnedOrders,

        leadsValue,
        confirmedRevenue,
        deliveredRevenue,
        notDeliveredRevenue,
        returnsRevenue,
        netRevenue,
        cogs: round3(productCogs),
        fulfillmentCost,
        confirmationCost,
        totalCogs,
        returnCost,
        grossMargin,
        grossMarginPct,
        contributionMargin,
        contributionMarginPct,
        cogsReliable,

        confirmationRate,
        cancellationRate,
        deliveryRate,
        returnRate,

        adSpend,
        roas: adSpend > 0 ? safeDiv(deliveredRevenue, adSpend) : 0,
        aov: safeDiv(deliveredRevenue, deliveredOrders),
        cac: acquisitionCost > 0 ? safeDiv(acquisitionCost, totalLeads) : 0,
        costPerLead: adSpend > 0 ? safeDiv(adSpend, totalLeads) : 0,
        costPerDelivery,
        totalCostPerOrder: safeDiv(totalCogs + adSpend, deliveredOrders),
        beRoas: cogsReliable ? computeBeRoas(totalCogs, adSpend) : null,
        fcrPct: safeDiv(deliveredRevenue, leadsValue),
        cogsPerOrder: safeDiv(totalCogs, deliveredOrders),
        unitCost: safeDiv(productCogs, unitsSold),

        metaConnected: metaCtx.metaConnected,
        adSpendCohortField: 'firstSeenAt' as const,

        statusBreakdown,
        fulfillmentBreakdown,
        ordersWithoutFulfillmentType: fulfillmentAgg.ordersWithoutFulfillmentType,
        fulfillmentConfigWarnings: fulfillmentAgg.fulfillmentConfigWarnings,
        fcConfirmationMode: fulfillmentMeta.fcConfirmationMode,
        fcName: fulfillmentMeta.fcName,
        activeFulfillmentTypes,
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
    const confirmationCost = cogsInReporting(
      fulfillmentAgg.confirmationCostTnd,
      reporting,
      fxMeta.rate,
    )
    const totalCogs = productCogs + fulfillmentCost + confirmationCost
    return computeBeRoas(totalCogs, adSpendFromDb)
  }

  async getConfirmationKpis(
    tenantId: string,
    query: ConfirmationKpisQueryDto,
  ): Promise<DashboardConfirmationKpis> {
    const { from, to } = dateBounds(query.from, query.to)
    return computeDashboardConfirmationKpis(
      this.prisma,
      this.confirmationKpisQueryArgs(tenantId, query, from, to),
    )
  }

  async listConfirmationKpiAgents(
    tenantId: string,
    query: ConfirmationKpiFiltersQueryDto,
  ): Promise<{ agents: ConfirmationKpiAgentOption[] }> {
    const { from, to } = dateBounds(query.from, query.to)
    const agents = await listConfirmationKpiAgents(this.prisma, {
      tenantId,
      from,
      to,
      channelIntegrationId: query.channelIntegrationId,
      scope: query.scope as ConfirmationKpiScope,
    })
    return { agents }
  }

  private confirmationKpisQueryArgs(
    tenantId: string,
    query: ConfirmationKpisQueryDto,
    from: Date,
    to: Date,
  ) {
    return {
      tenantId,
      from,
      to,
      channelIntegrationId: query.channelIntegrationId,
      scope: query.scope as ConfirmationKpiScope,
      agentUserId: query.agentUserId,
      fulfillmentType: query.fulfillmentType,
    }
  }

  async getConfirmationKpisTrends(
    tenantId: string,
    query: ConfirmationKpisTrendsQueryDto,
  ): Promise<{ buckets: DashboardConfirmationKpis[] }> {
    const { from, to } = dateBounds(query.from, query.to)
    const bucketCount = query.buckets ?? 6
    const slices = periodBucketsIso(from.toISOString(), to.toISOString(), bucketCount)
    const buckets = await Promise.all(
      slices.map((slice) =>
        computeDashboardConfirmationKpis(
          this.prisma,
          this.confirmationKpisQueryArgs(tenantId, query, new Date(slice.from), new Date(slice.to)),
        ),
      ),
    )
    return { buckets }
  }
}
