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
  parcelsPrepacked: number
  ordersFromParcels: number
  handoutMissing: number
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
  parcelsPrepacked: number
  handoutReturned: number
  handoutDamaged: number
  handoutMissing: number
  ordersFromParcels: number
  ordersPackedNormal: number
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

export type WmsTeamHandoutRow = {
  handoutId: string
  userId: string
  name: string
  date: string
  shift: 'morning' | 'afternoon'
  status: 'OPEN' | 'CLOSED'
  warehouse: { id: string; name: string }
  openedAt: string
  closedAt: string | null
  closeNote: string | null
  taken: number
  prepacked: number
  parcels: number
  returnedGood: number
  returnedDamaged: number
  lost: number
  held: number
  overdue: boolean
}

export type WmsTeamHandout = {
  range: WmsTeamRange
  items: WmsTeamHandoutRow[]
  alerts: { handoutId: string; userId: string; name: string; date: string; shift: 'morning' | 'afternoon' }[]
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
