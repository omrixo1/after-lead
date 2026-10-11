import { apiFetch } from '@/lib/api'
import type { DisplayCurrency } from '@/lib/format-money'

export type AnalyticsStatusBreakdown = {
  status: string
  count: number
  revenue: number | null
}

export type CurrencyBreakdownRow = {
  currency: string
  orderCount: number
  leadsValue: number
  deliveredRevenue: number
}

export type AnalyticsFulfillmentBreakdownRow = {
  type: 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE' | 'FULFILLMENT_CENTER'
  orderCount: number
  confirmedOrders: number
  deliveredRevenue: number
  productCogs: number
  fulfillmentCost: number
  confirmationCost: number
  totalCost: number
  grossMargin: number
  grossMarginPct: number
  beRoas: number
  returnCost: number
  returnCount: number
  deliveryRate: number
  returnRate: number
  deliveryOwnerLabel: string
}

export type AnalyticsFulfillmentConfigWarning = {
  type: 'LIVRAISON_INTERNE' | 'LIVRAISON_EXTERNE' | 'FULFILLMENT_CENTER'
  hasOrders: boolean
  costsConfigured: boolean
  missingFields: string[]
}

export type AnalyticsSummaryMetrics = {
  period: { from: string; to: string }
  periodDays: number
  cohortField: 'firstSeenAt'
  channelIntegrationId: string | null
  primaryCurrency: string
  adSpendCurrency: string
  adSpendCohortField: 'firstSeenAt'
  currencyBreakdown: CurrencyBreakdownRow[]
  warnings: string[]

  totalLeads: number
  confirmedLeads: number
  deliveredOrders: number
  cancelledOrders: number
  returnedOrders: number
  unitsSold: number
  codLeads: number
  nonCodLeads: number
  confirmationWorkflowActive: boolean
  codDeliveredOrders: number
  nonCodDeliveredOrders: number
  codReturnedOrders: number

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
  cogsReliable: boolean

  confirmationRate: number | null
  cancellationRate: number | null
  deliveryRate: number
  returnRate: number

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

  metaConnected: boolean
  statusBreakdown: AnalyticsStatusBreakdown[]
  fulfillmentBreakdown: AnalyticsFulfillmentBreakdownRow[]
  ordersWithoutFulfillmentType: number
  fulfillmentConfigWarnings: AnalyticsFulfillmentConfigWarning[]
  fcConfirmationMode: 'FULFILLMENT_CENTER' | 'INTERNAL_TEAM' | null
  fcName: string | null
  activeFulfillmentTypes: AnalyticsFulfillmentBreakdownRow['type'][]
}

export type AdSpendAllocationMethod = 'proportional' | 'campaign_direct'

export type AnalyticsAppliedFilters = {
  campaignIds: string[] | null
  campaignNames: string[] | null
  skus: string[] | null
  fulfillmentType: AnalyticsFulfillmentBreakdownRow['type'] | null
  fulfillmentTypeLabel: string | null
  adSpendAllocationMethod: AdSpendAllocationMethod | null
  adSpendAllocationSharePct: number | null
  utmCoverageRate: number
  ordersMatched: number
  ordersTotal: number
}

export const FULFILLMENT_TYPE_FILTER_LABELS: Record<
  AnalyticsFulfillmentBreakdownRow['type'],
  string
> = {
  LIVRAISON_INTERNE: 'Livraison interne',
  LIVRAISON_EXTERNE: 'Livraison externe',
  FULFILLMENT_CENTER: 'Fulfillment center',
}

export type AnalyticsReadiness = {
  hasOrders: boolean
  hasCurrencyNormalized: boolean
  hasFulfillmentCostsConfigured: boolean
  hasInventoryCosts: boolean
  hasMetaConnected: boolean
  hasUtmCoverage: boolean
  fulfillmentModesConfigured: AnalyticsFulfillmentBreakdownRow['type'][]
  confirmationWorkflowActive: boolean
}

export type AnalyticsProductOption = {
  sku: string
  designation: string
  unitsSold: number
  revenue: number
}

export type AnalyticsSummaryResponse = {
  reportingCurrency: DisplayCurrency
  fxRate: number | null
  fxRateDate: string
  appliedFilters?: AnalyticsAppliedFilters
  analyticsReadiness?: AnalyticsReadiness
  metrics: AnalyticsSummaryMetrics
}

function appendArrayParams(q: URLSearchParams, key: string, values?: string[]) {
  if (!values?.length) return
  for (const v of values) {
    if (v.trim()) q.append(key, v.trim())
  }
}

export type AnalyticsTrendsResponse = {
  buckets: AnalyticsSummaryMetrics[]
}

function appendAnalyticsSummaryParams(
  q: URLSearchParams,
  params?: {
    channelIntegrationId?: string
    from?: string
    to?: string
    adSpend?: number
    campaignIds?: string[]
    skus?: string[]
    fulfillmentType?: AnalyticsFulfillmentBreakdownRow['type']
  },
) {
  if (params?.channelIntegrationId) q.set('channelIntegrationId', params.channelIntegrationId)
  if (params?.from) q.set('from', params.from)
  if (params?.to) q.set('to', params.to)
  if (params?.adSpend != null && Number.isFinite(params.adSpend)) {
    q.set('adSpend', String(params.adSpend))
  }
  q.set('reportingCurrency', 'USD')
  appendArrayParams(q, 'campaignIds', params?.campaignIds)
  appendArrayParams(q, 'skus', params?.skus)
  if (params?.fulfillmentType) q.set('fulfillmentType', params.fulfillmentType)
}

export function getAnalyticsSummary(
  token: string,
  params?: {
    channelIntegrationId?: string
    from?: string
    to?: string
    adSpend?: number
    campaignIds?: string[]
    skus?: string[]
    fulfillmentType?: AnalyticsFulfillmentBreakdownRow['type']
  },
) {
  const q = new URLSearchParams()
  appendAnalyticsSummaryParams(q, params)
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<AnalyticsSummaryResponse>(`/analytics/summary${suffix}`, { token })
}

export function getAnalyticsTrends(
  token: string,
  params: {
    from?: string
    to?: string
    buckets?: number
    channelIntegrationId?: string
    adSpend?: number
    campaignIds?: string[]
    skus?: string[]
    fulfillmentType?: AnalyticsFulfillmentBreakdownRow['type']
  },
) {
  const q = new URLSearchParams()
  appendAnalyticsSummaryParams(q, params)
  if (params.buckets != null) q.set('buckets', String(params.buckets))
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<{ buckets: { metrics: AnalyticsSummaryMetrics }[] }>(
    `/analytics/trends${suffix}`,
    { token },
  ).then((res) => ({
    buckets: res.buckets.map((bucket) => bucket.metrics),
  }))
}

export function getAnalyticsProducts(
  token: string,
  params?: {
    from?: string
    to?: string
    channelIntegrationId?: string
  },
) {
  const q = new URLSearchParams()
  if (params?.from) q.set('from', params.from)
  if (params?.to) q.set('to', params.to)
  if (params?.channelIntegrationId) q.set('channelIntegrationId', params.channelIntegrationId)
  q.set('reportingCurrency', 'USD')
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<{ reportingCurrency: DisplayCurrency; products: AnalyticsProductOption[] }>(
    `/analytics/products${suffix}`,
    { token },
  )
}
