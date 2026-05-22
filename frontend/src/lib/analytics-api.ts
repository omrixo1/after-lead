import { apiFetch } from '@/lib/api'

export type AnalyticsStatusBreakdown = {
  status: string
  count: number
  revenue: number
}

export type AnalyticsSummaryResponse = {
  period: { from: string; to: string }
  channelIntegrationId: string | null

  totalLeads: number
  confirmedLeads: number
  deliveredOrders: number
  cancelledOrders: number
  returnedOrders: number
  unitsSold: number

  leadsValue: number
  confirmedRevenue: number
  deliveredRevenue: number
  cogs: number
  grossMargin: number
  grossMarginPct: number

  confirmationRate: number
  cancellationRate: number
  deliveryRate: number
  returnRate: number

  adSpend: number
  roas: number
  aov: number
  cac: number

  beRoas: number
  fcrPct: number
  cogsPerOrder: number
  unitCost: number

  metaConnected: boolean
  statusBreakdown: AnalyticsStatusBreakdown[]
}

export function getAnalyticsSummary(
  token: string,
  params?: {
    channelIntegrationId?: string
    from?: string
    to?: string
    adSpend?: number
  },
) {
  const q = new URLSearchParams()
  if (params?.channelIntegrationId) q.set('channelIntegrationId', params.channelIntegrationId)
  if (params?.from) q.set('from', params.from)
  if (params?.to) q.set('to', params.to)
  if (params?.adSpend != null && Number.isFinite(params.adSpend)) {
    q.set('adSpend', String(params.adSpend))
  }
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<AnalyticsSummaryResponse>(`/analytics/summary${suffix}`, { token })
}
