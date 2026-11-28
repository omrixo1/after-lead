import { apiFetch } from '@/lib/api'

const BASE = '/shipping/scan-dispatch'

export type ScanRejectReason = 'cancelled' | 'stage' | 'sent' | 'not_printed' | 'other_store' | 'no_bags'

export type ScanBag = { packQty: number | null; qty: number; name: string }

export type ScanItemStatus = 'SCANNED' | 'SENDING' | 'SENT' | 'FAILED'

/** What blocks (`error`: never sent) or deserves a look (`warn`: still sent) on a scanned order. */
export type ScanIssueCode =
  | 'cancelled'
  | 'stage'
  | 'sent'
  | 'no_bags'
  | 'phone'
  | 'address'
  | 'zone'
  | 'cod'
  | 'changed'
export type ScanIssue = { code: ScanIssueCode; severity: 'error' | 'warn'; stage?: string }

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
  issue: ScanIssue | null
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

export function putScanCarrier(token: string, carrierAccountId: string) {
  return apiFetch<{ carrierAccountId: string }>(`${BASE}/carrier`, {
    token,
    method: 'PUT',
    body: JSON.stringify({ carrierAccountId }),
  })
}

/** `sendKey` identifies one confirmation: a double click or a repeated request never sends twice. */
export function postScanSend(token: string, body: { carrierAccountId: string; sendKey: string }) {
  return apiFetch<{ jobId: string; total: number; skipped: number; alreadyRunning: boolean }>(`${BASE}/send`, {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

/** A line refused by the carrier is ready again (it is sent with the next confirmation). */
export function postScanRetry(token: string, body: { orderId?: string }) {
  return apiFetch<{ reset: number }>(`${BASE}/retry`, { token, method: 'POST', body: JSON.stringify(body) })
}

/** « Terminer »: the lines in error move to a new batch. `discard`: start from scratch. */
export function postScanClose(token: string, body: { discard?: boolean } = {}) {
  return apiFetch<{ closed: boolean; carried: number }>(`${BASE}/close`, {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

/** The print of a bordereau is written to the history of its orders. */
export function postBordereauPrinted(token: string, manifestId: string) {
  return apiFetch<{ logged: number }>(`${BASE}/bordereaux/${encodeURIComponent(manifestId)}/printed`, {
    token,
    method: 'POST',
  })
}
