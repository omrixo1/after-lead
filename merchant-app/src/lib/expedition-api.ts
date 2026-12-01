import { apiFetch } from '@/lib/api'
import type { ScanIndexEntry, ScanMissingItem, ScanState, ScanToPrint } from '@/lib/scan-dispatch-api'

const BASE = '/shipping/scan-dispatch'

export type ExpeditionBag = { packQty: number | null; qty: number; name: string }

export type ExpeditionParcel = {
  orderId: string
  /** Channel / label number (#M17). */
  ref: string
  customerName: string
  governorate: string | null
  cod: number
  currency: string
  status: string
  /** Carrier tracking used for the customer link. */
  trackingNumber: string | null
  /** Carrier's own reference (Shipper order id, Intigo nid…). */
  carrierRef: string | null
  bags: ExpeditionBag[]
}

/** One ramassage (= one lot / one manifest) of a livreur. */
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
  parcels: ExpeditionParcel[]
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

export type ExpeditionPagePayload = {
  parcelOnly: boolean
  today: ExpeditionToday
  state: ScanState | null
  toPrint: ScanToPrint | null
  missing: { items: ScanMissingItem[]; total: number } | null
  index: { truncated: boolean; entries: ScanIndexEntry[] } | null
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
  code: string
  day: string
  carrier: { id: string; name: string; carrierKey: string } | null
  carrierLabel: string | null
  handedOverAt: string | null
  orderCount: number
  totalCod: number
  currency: string
}

export function fetchExpeditionToday(token: string) {
  return apiFetch<ExpeditionToday>(`${BASE}/today`, { token })
}

export function fetchExpeditionPage(token: string) {
  return apiFetch<ExpeditionPagePayload>(`${BASE}/page`, { token })
}

export function fetchExpeditionNavBadge(token: string) {
  return apiFetch<ExpeditionNavBadge>(`${BASE}/nav-badge`, { token })
}

export function fetchExpeditionHistory(
  token: string,
  params: { q?: string; before?: string | null; manifestId?: string | null; take?: number },
) {
  const qs = new URLSearchParams()
  if (params.q?.trim()) qs.set('q', params.q.trim())
  if (params.before) qs.set('before', params.before)
  if (params.manifestId) qs.set('manifestId', params.manifestId)
  if (params.take) qs.set('take', String(params.take))
  const s = qs.toString()
  return apiFetch<{ items: ExpeditionHistoryItem[]; next: string | null }>(`${BASE}/history${s ? `?${s}` : ''}`, { token })
}
