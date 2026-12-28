import { apiFetch } from '@/lib/api'
import type { DashboardOverview, DashboardSeriesPoint } from '@/lib/dashboard-api'

export type AnalyticsPreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | '90d'
  | 'month'
  | 'lastMonth'
  | 'custom'
export type AnalyticsDateBase = 'created' | 'action'
export type AnalyticsCompareMode = 'previous' | 'year' | 'none'
export type AnalyticsReportId =
  | 'orders'
  | 'products'
  | 'agents'
  | 'teams'
  | 'confirmations'
  | 'presence'
  | 'delivery'
  | 'leads'

export type AnalyticsFilters = {
  preset: AnalyticsPreset
  from?: string
  to?: string
  dateBase: AnalyticsDateBase
  memberIds: string[]
  connectionId: string | null
  provider: string | null
  agentId?: string | null
  productId?: string | null
  excludeDupFake?: boolean
  /** Active store (switcher); omitted = every store the member may see. */
  boutiqueId?: string | null
}

function qs(filters: AnalyticsFilters): string {
  const p = new URLSearchParams()
  p.set('preset', filters.preset)
  p.set('dateBase', filters.dateBase)
  if (filters.from) p.set('from', filters.from)
  if (filters.to) p.set('to', filters.to)
  if (filters.memberIds.length) p.set('members', filters.memberIds.join(','))
  if (filters.connectionId) p.set('connectionId', filters.connectionId)
  if (filters.provider) p.set('provider', filters.provider)
  if (filters.agentId) p.set('agentId', filters.agentId)
  if (filters.productId) p.set('productId', filters.productId)
  if (filters.excludeDupFake) p.set('excludeDupFake', '1')
  if (filters.boutiqueId) p.set('boutiqueId', filters.boutiqueId)
  return p.toString()
}

export function fetchAnalyticsIndex(token: string) {
  return apiFetch<{
    reports: Array<{ id: AnalyticsReportId; path: string; missingHints: string[] }>
  }>('/analytics/index', { token })
}

export type AnalyticsMetricDay = { day: string; value: number | null }

/** Vue d’ensemble dashboard payload (one call). */
export type AnalyticsHub = DashboardOverview & {
  compare: AnalyticsCompareMode
  onlineNow: number
  prep: {
    parcels: number
    taken: number
    gap: number
    gapPct: number | null
    byDay?: Array<{ day: string; parcels: number; gap: number }>
  }
  confirmToShipHours: number | null
  metricSeries?: {
    parcels: AnalyticsMetricDay[]
    gap: AnalyticsMetricDay[]
    confirmToShipHours: AnalyticsMetricDay[]
    calls: AnalyticsMetricDay[]
  }
  orderCount: number | null
  callCount: number | null
  activeAgents: number | null
  confirmationRate: number | null
  deliveryRate: number | null
  revenue: number | null
  timingMs: number
  compareSeries?: DashboardSeriesPoint[]
}

export type AnalyticsHubQuery = {
  preset: AnalyticsPreset
  from?: string
  to?: string
  dateBase?: AnalyticsDateBase
  boutiqueId?: string | null
  compare?: AnalyticsCompareMode
}

function hubQs(q: AnalyticsHubQuery): string {
  const p = new URLSearchParams()
  p.set('preset', q.preset)
  if (q.from) p.set('from', q.from)
  if (q.to) p.set('to', q.to)
  if (q.dateBase && q.dateBase !== 'created') p.set('dateBase', q.dateBase)
  if (q.boutiqueId) p.set('boutiqueId', q.boutiqueId)
  if (q.compare && q.compare !== 'previous') p.set('compare', q.compare)
  return p.toString()
}

export function fetchAnalyticsHub(token: string, query: AnalyticsHubQuery = { preset: '30d' }) {
  const qs = hubQs(query)
  return apiFetch<AnalyticsHub>(`/analytics/hub${qs ? `?${qs}` : ''}`, { token })
}

export function fetchAnalyticsReport(
  token: string,
  reportId: AnalyticsReportId,
  filters: AnalyticsFilters,
) {
  return apiFetch<Record<string, unknown>>(`/analytics/reports/${reportId}?${qs(filters)}`, {
    token,
  })
}

export function analyticsExportUrl(
  reportId: AnalyticsReportId,
  table: string,
  filters: AnalyticsFilters,
) {
  return `/analytics/reports/${reportId}/export?table=${encodeURIComponent(table)}&${qs(filters)}`
}

export const ANALYTICS_REPORTS: Array<{
  id: AnalyticsReportId
  path: string
  titleKey: string
  descKey: string
}> = [
  { id: 'orders', path: 'commandes', titleKey: 'analytics.orders.title', descKey: 'analytics.orders.desc' },
  { id: 'products', path: 'produits', titleKey: 'analytics.products.title', descKey: 'analytics.products.desc' },
  { id: 'agents', path: 'agents', titleKey: 'analytics.agents.title', descKey: 'analytics.agents.desc' },
  { id: 'teams', path: 'equipes', titleKey: 'analytics.teams.title', descKey: 'analytics.teams.desc' },
  {
    id: 'confirmations',
    path: 'confirmations',
    titleKey: 'analytics.confirmations.title',
    descKey: 'analytics.confirmations.desc',
  },
  { id: 'presence', path: 'presence', titleKey: 'analytics.presence.title', descKey: 'analytics.presence.desc' },
  { id: 'delivery', path: 'livraison', titleKey: 'analytics.delivery.title', descKey: 'analytics.delivery.desc' },
  { id: 'leads', path: 'leads', titleKey: 'analytics.leads.title', descKey: 'analytics.leads.desc' },
]
