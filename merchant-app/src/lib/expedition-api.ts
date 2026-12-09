import { apiFetch } from '@/lib/api'
import type { ScanIndexEntry, ScanMissingItem, ScanState, ScanToPrint } from '@/lib/scan-dispatch-api'

const BASE = '/shipping/scan-dispatch'

export type ExpeditionBag = { packQty: number | null; qty: number; name: string }

export type ExpeditionParcel = {
  orderId: string
  /** Channel / label number (#M17). */
  ref: string
  customerName: string
  customerPhone?: string | null
  governorate: string | null
  cod: number
  currency: string
  status: string
  cancelled?: boolean
  /** Carrier tracking used for the customer link. */
  trackingNumber: string | null
  /** Carrier's own reference (Shipper order id, Intigo nid…). */
  carrierRef: string | null
  lastError?: string | null
  /** When the parcel was sent to the carrier (ISO). */
  syncedAt?: string | null
  bags?: ExpeditionBag[]
  labelVersion?: number
}

/** One ramassage (= one lot / one manifest) of a livreur — summary only (no parcels[]). */
export type ExpeditionCard = {
  lotId: string
  ref: string
  manifestId: string | null
  handed: boolean
  handedOverAt: string | null
  /** When the first parcel was sent to the carrier (ISO). */
  sentAt: string | null
  /** Tunis day of the manifest (« 2026-11-30 »). */
  day: string
  carrier: { id: string; name: string; carrierKey: string } | null
  orderCount: number
  totalCod: number
  currency: string
  /** Progress on the lot (« scannés X/Y »). */
  scannedCount: number
  /** Handed-over count (0 until remis; full when handed). */
  remisCount: number
}

export type ExpeditionToday = {
  cards: ExpeditionCard[]
  /** Previous-day lots still waiting (red banner; not mixed into today's livreur cards). */
  late: ExpeditionCard[]
  counters: {
    /** Waiting for the livreur today. */
    sent: number
    handedOver: number
    late: number
  }
}

export type ExpeditionCarrierAlert = {
  id: string
  name: string
  carrierKey: string
  credentialsStatus: 'ok' | 'refused' | 'untested'
  credentialsLastError: string | null
  /** Intigo create 402 — wallet empty; block send until topped up. */
  balanceInsufficient?: boolean
  balanceLastError?: string | null
}

/** First-paint counters (no station rows). Station lists load via /to-print, /, /missing. */
export type ExpeditionPageKpis = {
  toPrint: number
  toScan: number
  ready: number
  waiting: number
  late: number
}

export type ExpeditionPagePayload = {
  parcelOnly: boolean
  today: ExpeditionToday
  kpis?: ExpeditionPageKpis
  /** Lazy: null on /page — client loads GET /shipping/scan-dispatch. */
  state: ScanState | null
  /** Lazy: null on /page — client loads GET …/to-print. */
  toPrint: ScanToPrint | null
  /** Lazy: null on /page — client loads GET …/missing. */
  missing: { items: ScanMissingItem[]; total: number } | null
  index: { truncated: boolean; entries: ScanIndexEntry[] } | null
  /** API carriers whose key was refused — block sending until tested OK. */
  carrierAlerts?: ExpeditionCarrierAlert[]
}

export type ExpeditionNavBadge = {
  count: number
  late: number
  toPrint: number
  toScan: number
  ready: number
  waiting: number
}

export type ExpeditionHistoryItem = {
  manifestId: string
  lotId: string | null
  code: string
  day: string
  createdAt?: string
  carrier: { id: string; name: string; carrierKey: string } | null
  carrierLabel: string | null
  handedOverAt: string | null
  orderCount: number
  totalCod: number
  currency: string
}

export type ExpeditionHistoryPage = {
  items: ExpeditionHistoryItem[]
  total: number
  nextCursor: string | null
  prevCursor: string | null
  /** @deprecated legacy ISO createdAt for `?before=` — prefer nextCursor */
  next: string | null
}

export type LotParcelsFilter = 'toHand' | 'handed' | 'missing' | 'cancelled' | 'carrierError' | null

export type LotParcelsPage = {
  lotId: string
  lotRef: string
  day?: string
  handed: boolean
  handedOverAt: string | null
  carrier?: { id: string; name: string; carrierKey: string } | null
  orderCount?: number
  totalCod?: number
  currency?: string
  scannedCount?: number
  remisCount?: number
  total: number
  filteredTotalCod?: number
  filterCounts?: {
    all: number
    toHand: number
    handed: number
    missing: number
    cancelled: number
    carrierError: number
  }
  items: ExpeditionParcel[]
  next: string | null
}

export function fetchExpeditionToday(token: string, boutiqueId?: string | null) {
  const qs = boutiqueId ? `?boutiqueId=${encodeURIComponent(boutiqueId)}` : ''
  return apiFetch<ExpeditionToday>(`${BASE}/today${qs}`, { token })
}

export function fetchExpeditionPage(token: string, boutiqueId?: string | null) {
  const qs = boutiqueId ? `?boutiqueId=${encodeURIComponent(boutiqueId)}` : ''
  return apiFetch<ExpeditionPagePayload>(`${BASE}/page${qs}`, { token })
}

export function fetchExpeditionNavBadge(token: string, boutiqueId?: string | null) {
  const qs = boutiqueId ? `?boutiqueId=${encodeURIComponent(boutiqueId)}` : ''
  return apiFetch<ExpeditionNavBadge>(`${BASE}/nav-badge${qs}`, { token })
}

export function fetchExpeditionHistory(
  token: string,
  params: {
    q?: string
    before?: string | null
    cursor?: string | null
    dir?: 'next' | 'prev'
    manifestId?: string | null
    take?: number
    from?: string | null
    to?: string | null
    carrierAccountId?: string | null
    boutiqueId?: string | null
  },
) {
  const qs = new URLSearchParams()
  if (params.q?.trim()) qs.set('q', params.q.trim())
  if (params.before) qs.set('before', params.before)
  if (params.cursor) qs.set('cursor', params.cursor)
  if (params.dir) qs.set('dir', params.dir)
  if (params.manifestId) qs.set('manifestId', params.manifestId)
  if (params.take) qs.set('take', String(params.take))
  if (params.from) qs.set('from', params.from)
  if (params.to) qs.set('to', params.to)
  if (params.carrierAccountId) qs.set('carrierAccountId', params.carrierAccountId)
  if (params.boutiqueId) qs.set('boutiqueId', params.boutiqueId)
  const s = qs.toString()
  return apiFetch<ExpeditionHistoryPage>(`${BASE}/history${s ? `?${s}` : ''}`, { token })
}

export function fetchLotParcels(
  token: string,
  lotId: string,
  params: {
    take?: number
    cursor?: string | null
    q?: string
    filter?: LotParcelsFilter | string | null
    governorate?: string | null
  } = {},
) {
  const qs = new URLSearchParams()
  if (params.take) qs.set('take', String(params.take))
  if (params.cursor) qs.set('cursor', params.cursor)
  if (params.q?.trim()) qs.set('q', params.q.trim())
  if (params.filter) qs.set('filter', params.filter)
  if (params.governorate?.trim()) qs.set('governorate', params.governorate.trim())
  const s = qs.toString()
  return apiFetch<LotParcelsPage>(`/shipping/lots/${encodeURIComponent(lotId)}/parcels${s ? `?${s}` : ''}`, { token })
}
