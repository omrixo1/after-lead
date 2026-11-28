import { apiFetch } from '@/lib/api'

const BASE = '/shipping/scan-dispatch'

export type ScanRejectReason = 'cancelled' | 'stage' | 'sent' | 'not_printed' | 'other_store' | 'no_bags'

export type ScanBag = { packQty: number | null; qty: number; name: string }

export type ScanItemStatus = 'SCANNED' | 'SENDING' | 'SENT' | 'FAILED'

export type ScanItem = {
  orderId: string
  ref: string
  customerName: string
  customerPhone: string
  governorate: string | null
  city: string | null
  address: string
  bags: ScanBag[]
  cod: number
  currency: string
  status: ScanItemStatus
  lastError: string | null
  trackingNumber: string | null
  scannedAt: string
}

export type ScanCarrier = {
  id: string
  name: string
  carrierKey: string
  isDefault: boolean
  /** « Étiquette transporteur requise »: print the carrier's own label after the send. */
  labelRequired: boolean
  /** Sandbox carrier: fake tracking numbers. */
  testMode: boolean
}

export type ScanBordereau = { id: string; code: string; orderCount: number; carrierName: string | null }

export type ScanJob = {
  id: string
  status: string
  total: number
  done: number
  okCount: number
  failCount: number
}

export type ScanState = {
  batchId: string | null
  items: ScanItem[]
  printedCount: number
  scannedCount: number
  sending: boolean
  job: ScanJob | null
  bordereaux: ScanBordereau[]
  requireScan: boolean
  carriers: ScanCarrier[]
  carrierAccountId: string | null
}

type Counts = { printedCount: number; scannedCount: number }

export type ScanResult =
  | ({ result: 'ok'; item: ScanItem; titles: string[] } & Counts)
  | ({ result: 'duplicate'; orderId: string; ref: string } & Counts)
  | ({ result: 'rejected'; orderId: string; ref: string; reason: ScanRejectReason; stage?: string } & Counts)
  | ({ result: 'unknown'; barcode: string } & Counts)

export type ScanMissingItem = {
  orderId: string
  ref: string
  customerName: string
  governorate: string | null
  cod: number
  currency: string
}

export function fetchScanState(token: string) {
  return apiFetch<ScanState>(BASE, { token })
}

export function fetchScanMissing(token: string) {
  return apiFetch<{ items: ScanMissingItem[]; total: number }>(`${BASE}/missing`, { token })
}

export function postScan(token: string, body: { barcode: string; boutiqueId?: string | null }) {
  return apiFetch<ScanResult>(`${BASE}/scan`, { token, method: 'POST', body: JSON.stringify(body) })
}

export function deleteScanItem(token: string, orderId: string) {
  return apiFetch<{ removed: boolean }>(`${BASE}/items/${encodeURIComponent(orderId)}`, {
    token,
    method: 'DELETE',
  })
}

export function patchScanItem(
  token: string,
  orderId: string,
  body: { customerPhone?: string; shippingAddress?: string; shippingGov?: string; shippingCity?: string },
) {
  return apiFetch<{ item: ScanItem }>(`${BASE}/items/${encodeURIComponent(orderId)}`, {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export function postAddPrinted(token: string) {
  return apiFetch<{ added: number }>(`${BASE}/add-printed`, { token, method: 'POST' })
}

export function postScanSend(token: string, carrierAccountId: string) {
  return apiFetch<{ jobId: string; total: number }>(`${BASE}/send`, {
    token,
    method: 'POST',
    body: JSON.stringify({ carrierAccountId }),
  })
}

export function postScanRetry(token: string, body: { carrierAccountId?: string; orderId?: string }) {
  return apiFetch<{ jobId: string; total: number }>(`${BASE}/retry`, {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function postScanClose(token: string) {
  return apiFetch<{ closed: boolean }>(`${BASE}/close`, { token, method: 'POST' })
}

/** The print of a bordereau is written to the history of its orders. */
export function postBordereauPrinted(token: string, manifestId: string) {
  return apiFetch<{ logged: number }>(`${BASE}/bordereaux/${encodeURIComponent(manifestId)}/printed`, {
    token,
    method: 'POST',
  })
}
