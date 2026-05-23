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

export type AnalyticsSummaryMetrics = {
  period: { from: string; to: string }
  periodDays: number
  cohortField: 'firstSeenAt'
  channelIntegrationId: string | null
  primaryCurrency: string
  adSpendCurrency: string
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
  cogs: number | null
  grossMargin: number | null
  grossMarginPct: number | null

  confirmationRate: number
  cancellationRate: number
  deliveryRate: number
  returnRate: number

  adSpend: number | null
  roas: number | null
  aov: number | null
  cac: number | null

  beRoas: number | null
  fcrPct: number | null
  cogsPerOrder: number | null
  unitCost: number | null

  metaConnected: boolean
  statusBreakdown: AnalyticsStatusBreakdown[]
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
