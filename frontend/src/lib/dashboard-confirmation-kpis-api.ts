import { apiFetch } from '@/lib/api'
import type { AnalyticsFulfillmentBreakdownRow } from '@/lib/analytics-api'

export type ConfirmationKpiScope = 'interne' | 'externe'

export type ConfirmationKpiAgentOption = {
  userId: string
  name: string
  leadCount: number
}

export type FirstAttemptSpeedBuckets = {
  under15m: number
  under1h: number
  under3h: number
  over3h: number
}

export type ConfirmationKpiPipeline = {
  prospects: number
  inProgress: number
  cancelled: number
  confirmed: number
  shipped: number
  inDelivery: number
  deliveryFailed: number
  delivered: number
  returned: number
}

export type ConfirmationCancellationReason = {
  slug: string
  label: string
  count: number
}

export type DashboardConfirmationKpis = {
  period: { from: string; to: string }
  scope: ConfirmationKpiScope
  channelIntegrationId: string | null
  totalLeads: number
  confirmedCount: number
  cancelledCount: number
  globalConfirmationRate: number | null
  absoluteConfirmationRate: number | null
  deliveredCount: number
  returnedCount: number
  globalDeliveryRate: number | null
  absoluteDeliveryRate: number | null
  globalConversionRate: number | null
  avgFirstAttemptMinutes: number | null
  firstAttemptSampleSize: number
  firstAttemptSpeedBuckets: FirstAttemptSpeedBuckets
  avgLeadToDeliveredHours: number | null
  leadToDeliveredSampleSize: number
  orderCosts: {
    fulfillmentCostTnd: number
    confirmationCostTnd: number
    returnCostTnd: number
    totalCostTnd: number
  }
  pipeline: ConfirmationKpiPipeline
  cancellationReasons: ConfirmationCancellationReason[]
}

function appendConfirmationKpiParams(
  q: URLSearchParams,
  params: {
    scope: ConfirmationKpiScope
    from?: string
    to?: string
    channelIntegrationId?: string
    agentUserId?: string
    fulfillmentType?: AnalyticsFulfillmentBreakdownRow['type']
  },
) {
  q.set('scope', params.scope)
  if (params.from) q.set('from', params.from)
  if (params.to) q.set('to', params.to)
  if (params.channelIntegrationId) q.set('channelIntegrationId', params.channelIntegrationId)
  if (params.agentUserId) q.set('agentUserId', params.agentUserId)
  if (params.fulfillmentType) q.set('fulfillmentType', params.fulfillmentType)
}

export function getDashboardConfirmationKpis(
  token: string,
  params: {
    scope: ConfirmationKpiScope
    from?: string
    to?: string
    channelIntegrationId?: string
    agentUserId?: string
    fulfillmentType?: AnalyticsFulfillmentBreakdownRow['type']
  },
) {
  const q = new URLSearchParams()
  appendConfirmationKpiParams(q, params)
  return apiFetch<DashboardConfirmationKpis>(`/analytics/confirmation-kpis?${q}`, { token })
}

export function getConfirmationKpiTrends(
  token: string,
  params: {
    scope: ConfirmationKpiScope
    from?: string
    to?: string
    buckets?: number
    channelIntegrationId?: string
    agentUserId?: string
    fulfillmentType?: AnalyticsFulfillmentBreakdownRow['type']
  },
) {
  const q = new URLSearchParams()
  appendConfirmationKpiParams(q, params)
  if (params.buckets != null) q.set('buckets', String(params.buckets))
  return apiFetch<{ buckets: DashboardConfirmationKpis[] }>(
    `/analytics/confirmation-kpis/trends?${q}`,
    { token },
  )
}

export function getConfirmationKpiAgents(
  token: string,
  params: {
    scope: ConfirmationKpiScope
    from?: string
    to?: string
    channelIntegrationId?: string
  },
) {
  const q = new URLSearchParams()
  appendConfirmationKpiParams(q, params)
  return apiFetch<{ agents: ConfirmationKpiAgentOption[] }>(
    `/analytics/confirmation-kpis/agents?${q}`,
    { token },
  )
}
