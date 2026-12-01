import { apiFetch } from '@/lib/api'
import type { PrintLotLabelPayload } from '@afterlead/shared'

export type ShipmentLotStatus =
  | 'OPEN'
  | 'CLOSED'
  | 'HANDED_OVER'
  | 'DONE'
  | 'CANCELLED'

/** A lot = the manifest of one livreur for one day (created by the sends, never by hand). */
export type ShipmentLotRow = {
  id: string
  ref: string
  status: ShipmentLotStatus
  carrierAccountId: string | null
  carrierName: string | null
  carrierKey: string | null
  warehouseId?: string | null
  warehouseName?: string | null
  /** Tunis calendar day, « 2026-11-30 ». */
  day: string
  orderCount: number
  totalCod: number | null
  manifestId: string | null
  handedOverAt: string | null
  createdAt: string
  orders?: Array<{
    id: string
    ref: string | null
    customerName: string
    shippingGov: string | null
    total: number
    currency: string
    status: string
  }>
}

export type LotPrintData = PrintLotLabelPayload

export function listShipmentLots(
  token: string,
  params?: {
    status?: string
    carrierAccountId?: string | null
    q?: string
  },
) {
  const qs = new URLSearchParams()
  if (params?.status) qs.set('status', params.status)
  if (params?.carrierAccountId !== undefined && params.carrierAccountId !== null) {
    qs.set('carrierAccountId', params.carrierAccountId)
  }
  if (params?.carrierAccountId === null) qs.set('carrierAccountId', 'null')
  if (params?.q) qs.set('q', params.q)
  const q = qs.toString()
  return apiFetch<{ items: ShipmentLotRow[] }>(`/shipping/lots${q ? `?${q}` : ''}`, {
    token,
  })
}

export function getShipmentLot(token: string, id: string) {
  return apiFetch<ShipmentLotRow>(`/shipping/lots/${encodeURIComponent(id)}`, { token })
}

/** Prints the lot's manifest: its manifest id, kept equal to the lot's parcels. */
export function lotManifest(token: string, lotId: string) {
  return apiFetch<{ manifestId: string; code: string }>(`/shipping/lots/${encodeURIComponent(lotId)}/bordereau`, {
    token,
    method: 'POST',
    body: JSON.stringify({}),
  })
}

/** « Remis au livreur »: every parcel of the lot moves to En livraison (one server job). */
export function handOverLot(
  token: string,
  lotId: string,
  body?: { scannedOrderIds?: string[]; detachMissing?: boolean },
) {
  return apiFetch<{
    jobId?: string
    validated: boolean
    handedOver: number
    failed: Array<{ orderId: string; error?: string }>
    missing?: Array<{ id: string; ref: string | null; customerName: string }>
  }>(`/shipping/lots/${encodeURIComponent(lotId)}/hand-over`, {
    token,
    method: 'POST',
    body: JSON.stringify(body ?? {}),
  })
}

/** Async manifest PDF job for a lot — poll then download. */
export function startLotManifestPdfJob(token: string, lotId: string) {
  return apiFetch<{
    jobId: string
    status: string
    downloadPath: string | null
    error: string | null
  }>(`/shipping/lots/${encodeURIComponent(lotId)}/manifest-pdf`, {
    token,
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function fetchExpeditionJob(token: string, jobId: string) {
  return apiFetch<{
    id: string
    kind: string
    status: string
    downloadPath?: string | null
    error?: string | null
    handedOver?: number
    failed?: Array<{ orderId: string; error?: string }>
    missing?: Array<{ id: string; ref: string | null; customerName: string }>
  }>(`/shipping/expedition-jobs/${encodeURIComponent(jobId)}`, { token })
}

/** Parcels missing at pickup leave the lot: they stay « Prêt à expédier », in the next lot of their livreur. */
export function removeOrdersFromLot(token: string, lotId: string, body: { orderIds: string[] }) {
  return apiFetch<{ moved: number; lotId: string; lotRef: string }>(`/shipping/lots/${encodeURIComponent(lotId)}/remove`, {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function verifyLotContents(
  token: string,
  lotId: string,
  scannedOrderIds: string[],
  opts?: { detachMissing?: boolean; manifestId?: string | null },
) {
  return apiFetch<{
    lotId: string
    ref: string
    expectedCount: number
    scannedCount: number
    complete: boolean
    missing: Array<{ id: string; ref: string | null; customerName: string }>
    extra: Array<{ id: string; ref: string | null; customerName: string }>
    detached: Array<{ id: string; ref: string | null; customerName: string }>
    alert: string | null
  }>(`/shipping/lots/${encodeURIComponent(lotId)}/verify-contents`, {
    token,
    method: 'POST',
    body: JSON.stringify({
      scannedOrderIds,
      detachMissing: opts?.detachMissing === true,
      manifestId: opts?.manifestId,
    }),
  })
}

export function addLotToManifest(token: string, manifestId: string, lotId: string) {
  return apiFetch<{
    lotId: string
    ref: string
    ok: Array<{ orderId: string }>
    failed: Array<{ orderId: string; reason: string }>
    total: number
  }>(`/shipping/manifests/${encodeURIComponent(manifestId)}/items`, {
    token,
    method: 'POST',
    body: JSON.stringify({ lotId }),
  })
}
