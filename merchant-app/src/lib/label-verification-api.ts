import { apiFetch } from '@/lib/api'

const BASE = '/inventory/wms/etiquetage'

export type LabelBatch = {
  id: string
  number: number
  orderCount: number
  scannedCount: number
  createdAt: string
}

export type LabelPrintedBatch = {
  id: string
  number: number
  orderCount: number
  createdAt: string
}

export type LabelProgress = { scanned: number; total: number }

export type LabelRejectReason =
  | 'cancelled'
  | 'stage'
  | 'not_in_batch'
  | 'not_printed'
  | 'other_store'
  | 'no_bags'

export type LabelScanBag = { packQty: number | null; qty: number; code: string; name: string }

type WithProgress = { progress: LabelProgress }

export type LabelScanResult =
  | ({
      result: 'ok'
      orderId: string
      ref: string
      bags: LabelScanBag[]
      titles: string[]
    } & WithProgress)
  | ({ result: 'duplicate'; orderId: string; ref: string; scannedAt: string } & WithProgress)
  | ({
      result: 'rejected'
      orderId: string
      ref: string
      reason: LabelRejectReason
      stage?: string
      batchNumbers?: number[]
    } & WithProgress)
  | ({ result: 'unknown'; barcode: string } & WithProgress)

export type LabelMissingItem = {
  orderId: string
  externalNumber: string | null
  trackingNumber: string | null
  customerName: string | null
  batchNumbers: number[]
}

export function fetchLabelBatches(token: string) {
  return apiFetch<{ items: LabelBatch[] }>(`${BASE}/verify/batches`, { token })
}

export function fetchLabelProgress(token: string, batchId: string | null) {
  const qs = batchId ? `?batchId=${encodeURIComponent(batchId)}` : ''
  return apiFetch<LabelProgress>(`${BASE}/verify/progress${qs}`, { token })
}

export function fetchLabelMissing(token: string, batchId: string | null) {
  const qs = batchId ? `?batchId=${encodeURIComponent(batchId)}` : ''
  return apiFetch<{ items: LabelMissingItem[] }>(`${BASE}/verify/missing${qs}`, { token })
}

export function postLabelScan(
  token: string,
  body: { barcode: string; batchId: string | null; boutiqueId?: string | null },
) {
  return apiFetch<LabelScanResult>(`${BASE}/verify/scan`, {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function postLabelLeave(token: string, orderIds: string[]) {
  return apiFetch<{ left: number }>(`${BASE}/verify/leave`, {
    token,
    method: 'POST',
    body: JSON.stringify({ orderIds }),
  })
}
