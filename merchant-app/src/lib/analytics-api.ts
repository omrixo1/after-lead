import { apiFetch } from '@/lib/api'

export type AnalyticsPreset = 'today' | '7d' | '30d' | 'month' | 'lastMonth' | 'custom'
export type AnalyticsDateBase = 'created' | 'action'
export type AnalyticsReportId =
  | 'orders'
  | 'products'
  | 'agents'
  | 'teams'
  | 'confirmations'
  | 'presence'
  | 'delivery'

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
  if (filters.preset === 'custom') {
    if (filters.from) p.set('from', filters.from)
    if (filters.to) p.set('to', filters.to)
  }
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

/** Headline numbers for the Analytique overview cards (last 30 days; `onlineNow` = live). */
export type AnalyticsHub = {
  period: { from: string; to: string }
  restricted: boolean
  orders: number | null
  confirmationRate: number | null
  calls: number | null
  activeAgents: number | null
  onlineNow: number
  deliveryRate: number | null
  revenue: number | null
}

export function fetchAnalyticsHub(token: string, boutiqueId?: string | null) {
  return apiFetch<AnalyticsHub>(`/analytics/hub${boutiqueId ? `?boutiqueId=${encodeURIComponent(boutiqueId)}` : ''}`, { token })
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
]
