import { apiFetch } from '@/lib/api'

export type WmsTeamPeriod = 'today' | 'yesterday' | '7d' | 'custom'
export type WmsTeamShift = 'all' | 'morning' | 'afternoon'

export type WmsTeamFilters = {
  period: WmsTeamPeriod
  from?: string
  to?: string
  shift: WmsTeamShift
  warehouseId?: string
  userId?: string
}

export type WmsTeamRange = { from: string; to: string; shift: WmsTeamShift; timezone: string }

export type WmsTeamSettings = {
  shifts: Record<'morning' | 'afternoon', { start: string; end: string }>
  lateAfterHours: number
  idleAfterMinutes: number
}

export type WmsTeamSummary = {
  ordersPicked: number
  itemsPicked: number
  ordersPacked: number
  itemsPacked: number
  damaged: number
  missing: number
  notFound: number
  returned: number
  gap: number
  gapOrders: number
  avgPickMs: number | null
  avgPackMs: number | null
  ordersPerHour: number | null
  lateOrders: number
}

export type WmsTeamWorker = {
  userId: string
  name: string
  firstAt: string | null
  lastAt: string | null
  ordersPicked: number
  itemsPicked: number
  ordersPacked: number
  itemsPacked: number
  damaged: number
  missing: number
  notFound: number
  avgPickMs: number | null
  avgPackMs: number | null
  ordersPerHour: number | null
  activeMs: number
  idleMs: number
}

export type WmsTeamBoard = {
  range: WmsTeamRange
  settings: WmsTeamSettings
  summary: WmsTeamSummary
  late: {
    count: number
    more: boolean
    orders: { orderId: string; externalNumber: string | null; pickedAt: string }[]
  }
  workers: WmsTeamWorker[]
  staff: { userId: string; name: string }[]
}

export type WmsTeamIssueReason = 'RUPTURE' | 'DAMAGED' | 'NOT_FOUND'

export type WmsTeamWorkerDetail = {
  range: WmsTeamRange
  timeline: {
    kind: 'pick' | 'pack'
    orderId: string | null
    externalNumber: string | null
    startAt: string
    endAt: string
    durationMs: number | null
    items: number
  }[]
  products: {
    variantId: string
    product: string
    variant: string
    sku: string | null
    image: string | null
    location: string | null
    qty: number
    orders: number
  }[]
  issues: {
    stage: 'pick' | 'pack'
    reason: WmsTeamIssueReason
    note: string | null
    qty: number
    orderId: string | null
    externalNumber: string | null
    at: string
    product: string
    variant: string
    sku: string | null
  }[]
  orders: {
    orderId: string
    externalNumber: string | null
    status: string
    picked: number | null
    packed: number | null
  }[]
}

export type WmsTeamHandoutLine = {
  variantId: string
  product: string
  variant: string
  sku: string | null
  taken: number
  packed: number
  returned: number
  declared: number
  inProgress: number
  difference: number
}

export type WmsTeamHandout = {
  range: WmsTeamRange
  workers: { userId: string; name: string; lines: WmsTeamHandoutLine[] }[]
}

export type WmsTeamMine = {
  ordersPicked: number
  itemsPicked: number
  ordersPacked: number
  itemsPacked: number
  damaged: number
}

export function wmsTeamQueryString(f: WmsTeamFilters, omitUser = false): string {
  const p = new URLSearchParams({ period: f.period, shift: f.shift })
  if (f.period === 'custom') {
    if (f.from) p.set('from', f.from)
    if (f.to) p.set('to', f.to)
  }
  if (f.warehouseId) p.set('warehouseId', f.warehouseId)
  if (f.userId && !omitUser) p.set('userId', f.userId)
  return p.toString()
}

export function fetchWmsTeamBoard(token: string, f: WmsTeamFilters) {
  return apiFetch<WmsTeamBoard>(`/inventory/wms/team/board?${wmsTeamQueryString(f)}`, { token })
}

export function fetchWmsTeamWorker(token: string, userId: string, f: WmsTeamFilters) {
  return apiFetch<WmsTeamWorkerDetail>(
    `/inventory/wms/team/workers/${encodeURIComponent(userId)}?${wmsTeamQueryString(f, true)}`,
    { token },
  )
}

export function fetchWmsTeamHandout(token: string, f: WmsTeamFilters) {
  return apiFetch<WmsTeamHandout>(`/inventory/wms/team/handout?${wmsTeamQueryString(f)}`, { token })
}

export function fetchWmsTeamMine(token: string) {
  return apiFetch<WmsTeamMine>('/inventory/wms/team/me', { token })
}
