import { apiFetch } from '@/lib/api'
import type { OrdersCountsResponse } from '@/lib/orders-api'

/**
 * Vue Accueil (marchand) — définitions des métriques : docs/METRICS.md.
 * Une seule source de calcul, côté serveur (`GET /dashboard/overview`).
 */

export type DashboardPreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | '90d'
  | 'month'
  | 'lastMonth'
  | 'custom'
export type DashboardDateBase = 'created' | 'action'
export type DashboardOrderSource = 'all' | 'shop' | 'leads'

export type DashboardQuery = {
  preset: DashboardPreset
  from?: string
  to?: string
  dateBase: DashboardDateBase
  memberIds: string[]
  connectionId: string | null
  provider: string | null
  /** Active store (switcher); undefined/null = every store the member may see. */
  boutiqueId?: string | null
  /** Commandes KPI Source: all / shop / imported leads. */
  orderSource?: DashboardOrderSource | null
}

export type KpiValue = { value: number; delta: number | null; previous?: number }
export type RateValue = {
  value: number | null
  num: number
  den: number
  previous?: number | null
  delta?: number | null
}

export type AttentionTile = { count: number; oldestAgeHours: number | null }

export type DashboardAttention = {
  toConfirm: AttentionTile
  rescheduledDueToday: AttentionTile
  awaitingStock: AttentionTile
  readyToShip: AttentionTile
  late: AttentionTile
  failedDelivery: AttentionTile
  negativeStock?: { count: number }
  /** Same shape as GET /orders/counts: the Home cards are generated from the stages with these numbers. */
  counts: OrdersCountsResponse & {
    oldestAgeHoursByStatus: Record<string, number>
    /** Held « livrer plus tard » orders delivered within the next 7 days. */
    scheduledThisWeek?: number
  }
}

export type DashboardSeriesPoint = {
  day: string
  orders: number
  /** Sum of order totals that day — panier moyen = ordersAmount / orders when orders > 0. */
  ordersAmount?: number
  confirmed: number
  confirmedForRate?: number
  treated?: number
  pending: number
  awaitingStock?: number
  cancelled: number
  delivered: number
  returned: number
  other: number
  revenue: number
  toCollect: number
  collected: number
}

export type DashboardOverview = {
  period: { from: string; to: string; prevFrom: string }
  dateBase: DashboardDateBase
  /** true quand l'acteur est un AGENT : statistiques limitées aux siennes. */
  restricted: boolean
  attention: DashboardAttention
  kpis: {
    orders: KpiValue & { shop?: number; leads?: number }
    ordersAmount: KpiValue
    realOrders: KpiValue
    duplicatesRemoved: number
    confirmed: KpiValue
    confirmationRate: number | null
    shipped: KpiValue
    delivered: KpiValue
    deliveryRate: number | null
    returned: KpiValue
    returnRate: number | null
    cancelled: KpiValue
    pending: number
    revenue: KpiValue
    collected: KpiValue
    /** Livrées non reversées — même définition que Finance « À encaisser ». */
    toCollect: KpiValue
    avgBasket: KpiValue
    deliveryCostPerSale: KpiValue
    deliveryCost: number
    deliveryCostKnown: number
    deliveryCostEstimated?: number
    conversionRate?: number | null
  }
  rates: {
    confirmation: RateValue
    delivery: RateValue
    returns: RateValue
    conversion?: RateValue
  }
  series: DashboardSeriesPoint[]
  /** Previous-period series aligned for sparkline comparison (dotted). */
  compareSeries?: DashboardSeriesPoint[]
  calls: {
    total: number
    ordersTreated: number
    tiles: Array<{ key: 'confirmed' | 'cancelled' | 'unreachable' | 'recall' | 'other'; count: number; pct: number }>
  }
  agents: Array<{
    userId: string
    name: string
    calls: number
    confirmed: number
    cancelled: number
    unreachable: number
    recall: number
    delivered: number
    confirmedOrders: number
    deliveryRateOfConfirmed: number | null
    tier: 'gold' | 'silver' | 'bronze' | null
  }>
  logistics: Array<{
    carrier: string
    handed: number
    inProgress: number
    delivered: number
    returned: number
    deliveryRate: number | null
    avgDeliveryHours: number | null
  }>
  topProducts: Array<{
    title: string
    /** Product name for the secondary line (« Ski Wax · SKU »). */
    productTitle?: string | null
    variantTitle?: string | null
    variantId?: string | null
    sku: string | null
    qty: number
    revenue: number
    orders: number
    returnedOrders: number
    returnRate: number | null
  }>
  topGovernorates: Array<{ name: string; count: number; pct: number }>
  customers: { total: number; new: number; returning: number; returnRate: number | null }
  team: Array<{ userId: string; name: string; actions: number; presence: string }>
  filtersData: {
    shops: Array<{ id: string; name: string; provider: string }>
    channels: string[]
    members: Array<{ id: string; name: string; role: string }>
  }
  generatedAt: string
}

export type DashboardAttentionResponse = {
  attention: DashboardAttention
  generatedAt: string
  restricted: boolean
}

function dashboardFilterParams(query: DashboardQuery) {
  const params = new URLSearchParams()
  params.set('preset', query.preset)
  if (query.from) params.set('from', query.from)
  if (query.to) params.set('to', query.to)
  params.set('dateBase', query.dateBase)
  if (query.memberIds.length) params.set('members', query.memberIds.join(','))
  if (query.connectionId) params.set('connectionId', query.connectionId)
  if (query.provider) params.set('provider', query.provider)
  if (query.boutiqueId) params.set('boutiqueId', query.boutiqueId)
  if (query.orderSource && query.orderSource !== 'all') params.set('orderSource', query.orderSource)
  return params
}

/** Fast Accueil KPI tiles (no period aggregates). */
export function fetchDashboardAttention(token: string, query: DashboardQuery) {
  const params = new URLSearchParams()
  if (query.memberIds.length) params.set('members', query.memberIds.join(','))
  if (query.connectionId) params.set('connectionId', query.connectionId)
  if (query.provider) params.set('provider', query.provider)
  if (query.boutiqueId) params.set('boutiqueId', query.boutiqueId)
  if (query.orderSource && query.orderSource !== 'all') params.set('orderSource', query.orderSource)
  const q = params.toString()
  return apiFetch<DashboardAttentionResponse>(`/dashboard/attention${q ? `?${q}` : ''}`, { token })
}

export function fetchDashboardOverview(token: string, query: DashboardQuery) {
  return apiFetch<DashboardOverview>(`/dashboard/overview?${dashboardFilterParams(query).toString()}`, {
    token,
  })
}
