import { apiFetch } from '@/lib/api'

const BASE = '/shipping/scan-dispatch'

export type ScanRejectReason =
  | 'cancelled'
  | 'stage'
  | 'sent'
  | 'sent_carrier'
  | 'not_printed'
  | 'other_store'
  | 'no_bags'
  | 'no_carrier'
  | 'label_stale'
  | 'other_carrier'
  | 'no_carrier_ref'
  | 'intigo_nid'
  | 'intigo_bordereau'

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
  | 'delegation'
  | 'delegation_mismatch'
  | 'cod'
  | 'changed'
  | 'sent_carrier'
  | 'no_carrier'
  | 'label_stale'
  | 'shipper_product'
  | 'shipper_sku'
export type ScanIssue = {
  code: ScanIssueCode
  severity: 'error' | 'warn'
  stage?: string
  carrier?: string
  delegation?: string
  governorate?: string
  actualGovernorate?: string
  /** Product(s) not created on Shipper (shipper_product / shipper_sku). */
  product?: string
}

export type ScanBoutiqueChip = { id: string; name: string; color: string | null }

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
  /** Carrier the parcel goes to (assigned before printing). Null = none: the line is red. */
  carrier: { id: string; name: string; carrierKey: string } | null
  issue: ScanIssue | null
  boutique?: ScanBoutiqueChip | null
}

export type ScanCarrier = {
  id: string
  name: string
  carrierKey: string
  /** « Étiquette transporteur requise »: print the carrier's own label after the send. */
  labelRequired: boolean
  /** Sandbox carrier: fake tracking numbers. */
  testMode: boolean
}

export type ScanManifest = {
  id: string
  code: string
  orderCount: number
  carrierName: string | null
  carrierAccountId: string | null
}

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
  bordereaux: ScanManifest[]
  requireScan: boolean
  carriers: ScanCarrier[]
  /** « Ne scanner que »: only this carrier's parcels are accepted (null = all). */
  filterCarrierAccountId: string | null
}

type Counts = { printedCount: number; scannedCount: number }

export type ScanResult =
  | ({ result: 'ok'; item: ScanItem; titles: string[] } & Counts)
  | ({ result: 'duplicate'; orderId: string; ref: string } & Counts)
  | ({
      result: 'rejected'
      orderId: string
      ref: string
      reason: ScanRejectReason
      stage?: string
      carrierName?: string
      nid?: string
    } & Counts)
  /** `reason`: a well-formed QR of another workspace. `barcode` is the scan as received (a link stays a link). */
  | ({ result: 'unknown'; barcode: string; reason?: 'other_workspace' } & Counts)

export type ScanMissingItem = {
  orderId: string
  ref: string
  customerName: string
  governorate: string | null
  cod: number
  currency: string
  labelPrintedAt?: string | null
  carrier?: { id: string; name: string; carrierKey: string } | null
}

/** Step 1 « Imprimer »: orders whose label still has to come out (never printed, or printed for an older version). */
export type ScanToPrint = {
  orderIds: string[]
  newCount: number
  reprintCount: number
  /** Orders no livreur resolves for: the page asks which one before printing. */
  missingCarrier?: Array<{ orderId: string; ref: string }>
  /** The labels to print, one line each (the « À imprimer » drawer). */
  items?: Array<{
    orderId: string
    ref: string
    customerName: string
    governorate: string | null
    carrierName?: string | null
    carrierKey?: string | null
    trackingNumber?: string | null
    shipmentLastError?: string | null
    shipmentSyncedAt?: string | null
    /** Warehouse now has an Intigo pickup index (Ramassage linked). */
    intigoPickupConfigured?: boolean
    cod: number
    currency: string
    /** Printed before for an older version of the label. */
    reprint: boolean
    boutique?: ScanBoutiqueChip | null
  }>
}

function boutiqueQs(boutiqueId?: string | null) {
  return boutiqueId ? `?boutiqueId=${encodeURIComponent(boutiqueId)}` : ''
}

export function fetchScanToPrint(token: string, boutiqueId?: string | null) {
  return apiFetch<ScanToPrint>(`${BASE}/to-print${boutiqueQs(boutiqueId)}`, { token })
}

/** « Réimprimer… »: labels already printed, to pick the ones to print again. */
export function fetchScanPrinted(token: string, boutiqueId?: string | null) {
  return apiFetch<{ items: ScanMissingItem[]; total: number }>(`${BASE}/printed${boutiqueQs(boutiqueId)}`, { token })
}

export function fetchScanState(token: string, boutiqueId?: string | null) {
  return apiFetch<ScanState>(`${BASE}${boutiqueQs(boutiqueId)}`, { token })
}

/** A printed label the screen can answer for at once (the line that would be added + what identifies the label). */
export type ScanIndexEntry = {
  orderId: string
  trackingNumber: string | null
  ref: string
  externalNumber: string | null
  labelVersion: number
  precreated: boolean
  titles: string[]
  item: ScanItem
}

export function fetchScanIndex(token: string, boutiqueId?: string | null) {
  return apiFetch<{ truncated: boolean; entries: ScanIndexEntry[] }>(`${BASE}/index${boutiqueQs(boutiqueId)}`, {
    token,
  })
}

export function fetchScanMissing(token: string, boutiqueId?: string | null) {
  return apiFetch<{ items: ScanMissingItem[]; total: number }>(`${BASE}/missing${boutiqueQs(boutiqueId)}`, {
    token,
  })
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

/** « Ne scanner que »: set aside the parcels of other carriers while scanning (null = every carrier). */
export function putScanFilter(token: string, carrierAccountId: string | null) {
  return apiFetch<{ filterCarrierAccountId: string | null }>(`${BASE}/filter`, {
    token,
    method: 'PUT',
    body: JSON.stringify({ carrierAccountId }),
  })
}

/**
 * `sendKey` identifies one confirmation: a double click or a repeated request never sends twice.
 * `carrierAccountId`: send only this livreur's scanned parcels (« Envoyer N → » of a group); none = everyone's.
 */
export function postScanSend(token: string, body: { sendKey: string; carrierAccountId?: string }) {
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

/** The print of a manifest is written to the history of its orders. */
export function postManifestPrinted(token: string, manifestId: string) {
  return apiFetch<{ logged: number }>(`${BASE}/bordereaux/${encodeURIComponent(manifestId)}/printed`, {
    token,
    method: 'POST',
  })
}
