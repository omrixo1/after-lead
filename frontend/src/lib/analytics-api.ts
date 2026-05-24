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
  deliveredRevenue: number
  productCogs: number
  fulfillmentCost: number
  totalCost: number
  grossMargin: number
  grossMarginPct: number
  beRoas: number
  returnCost: number
  returnCount: number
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
  cogsReliable: boolean

  confirmationRate: number
  cancellationRate: number
  deliveryRate: number
  returnRate: number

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

  metaConnected: boolean
  statusBreakdown: AnalyticsStatusBreakdown[]
  fulfillmentBreakdown: AnalyticsFulfillmentBreakdownRow[]
  ordersWithoutFulfillmentType: number
  fulfillmentConfigWarnings: AnalyticsFulfillmentConfigWarning[]
}

export type AnalyticsSummaryResponse = {
  reportingCurrency: DisplayCurrency
  fxRate: number
  fxRateDate: string
  metrics: AnalyticsSummaryMetrics
}

export function getAnalyticsSummary(
  token: string,
  params?: {
    channelIntegrationId?: string
    from?: string
    to?: string
    adSpend?: number
    reportingCurrency?: DisplayCurrency
  },
) {
  const q = new URLSearchParams()
  if (params?.channelIntegrationId) q.set('channelIntegrationId', params.channelIntegrationId)
  if (params?.from) q.set('from', params.from)
  if (params?.to) q.set('to', params.to)
  if (params?.adSpend != null && Number.isFinite(params.adSpend)) {
    q.set('adSpend', String(params.adSpend))
  }
  if (params?.reportingCurrency) q.set('reportingCurrency', params.reportingCurrency)
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<AnalyticsSummaryResponse>(`/analytics/summary${suffix}`, { token })
}
