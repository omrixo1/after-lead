import { apiFetch } from '@/lib/api'
import type { DocLocale } from '@/print/doc-i18n'

export type ShipmentLotStatus =
  | 'OPEN'
  | 'CLOSED'
  | 'HANDED_OVER'
  | 'DONE'
  | 'CANCELLED'

export type ShipmentLotRow = {
  id: string
  ref: string
  status: ShipmentLotStatus
  carrierAccountId: string | null
  carrierName: string | null
  carrierKey: string | null
  warehouseId: string | null
  warehouseName: string | null
  /** null = illimité */
  capacity: number | null
  boxCount: number
  governorate: string | null
  orderCount: number
  totalCod: number | null
  createdById: string | null
  createdByName: string | null
  closedAt: string | null
  handedOverAt: string | null
  cancelledAt: string | null
  doneAt: string | null
  contentsVerifiedAt?: string | null
  labelNeedsReprintAt?: string | null
  flaggedCount?: number
  manifestId: string | null
  note: string | null
  createdAt: string
  updatedAt: string
  timeline?: Array<{
    action: string
    at: string
    actorUserId: string | null
    metadata?: Record<string, unknown> | null
  }>
  orders?: Array<{
    id: string
    ref: string | null
    customerName: string
    shippingGov: string | null
    total: number
    currency: string
    status: string
    lotBoxIndex: number | null
    lotRemovalRequiredAt?: string | null
    lotRemovalReason?: string | null
  }>
}

export type LotPrintData = {
  type: 'lot_label'
  lotId: string
  /** false = no carrier yet (carrierName is then a French fallback). */
  hasCarrier?: boolean
  documentLocale?: DocLocale
  ref: string
  status: string
  carrierName: string
  warehouseName: string | null
  dateLabel: string
  parcelsCount: number
  totalCod: number
  currency: string
  qrUrl: string
  /** SVG QR inline — obligatoire pour impression sans réseau. */
  qrSvg?: string
  pages: Array<{
    boxIndex: number
    boxCount: number
    continuation: number
    continuationTotal: number
    orders: Array<{
      ref: string
      customerName: string
      shippingGov: string | null
      total: number
    }>
  }>
}

export function listShipmentLots(
  token: string,
  params?: {
    status?: string
    carrierAccountId?: string | null
    warehouseId?: string
    q?: string
  },
) {
  const qs = new URLSearchParams()
  if (params?.status) qs.set('status', params.status)
  if (params?.carrierAccountId !== undefined && params.carrierAccountId !== null) {
    qs.set('carrierAccountId', params.carrierAccountId)
  }
  if (params?.carrierAccountId === null) qs.set('carrierAccountId', 'null')
  if (params?.warehouseId) qs.set('warehouseId', params.warehouseId)
  if (params?.q) qs.set('q', params.q)
  const q = qs.toString()
  return apiFetch<{ items: ShipmentLotRow[] }>(`/shipping/lots${q ? `?${q}` : ''}`, {
    token,
  })
}

export function getShipmentLot(token: string, id: string) {
  return apiFetch<ShipmentLotRow>(`/shipping/lots/${encodeURIComponent(id)}`, { token })
}

export function getCurrentLot(
  token: string,
  params?: { carrierAccountId?: string | null; warehouseId?: string | null },
) {
  const qs = new URLSearchParams()
  if (params?.carrierAccountId === null) qs.set('carrierAccountId', 'null')
  else if (params?.carrierAccountId) qs.set('carrierAccountId', params.carrierAccountId)
  if (params?.warehouseId) qs.set('warehouseId', params.warehouseId)
  const q = qs.toString()
  return apiFetch<{ lot: ShipmentLotRow | null }>(
    `/shipping/lots/current${q ? `?${q}` : ''}`,
    { token },
  )
}

export function createShipmentLot(
  token: string,
  body: {
    carrierAccountId?: string | null
    warehouseId?: string | null
    /** Override 1–500, ou null pour illimité. Omit = réglage tenant. */
    capacity?: number | null
    governorate?: string | null
    note?: string | null
    boxCount?: number
  },
) {
  return apiFetch<ShipmentLotRow>('/shipping/lots', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function ensureLotForOrder(
  token: string,
  body: { orderId: string; preferredLotId?: string | null },
) {
  return apiFetch<ShipmentLotRow>('/shipping/lots/ensure-for-order', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function attachOrdersToLot(
  token: string,
  lotId: string,
  body: { orderIds: string[]; markReady?: boolean; manual?: boolean },
) {
  return apiFetch<ShipmentLotRow>(`/shipping/lots/${encodeURIComponent(lotId)}/attach`, {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function removeOrdersFromLot(
  token: string,
  lotId: string,
  body: { orderIds: string[] },
) {
  return apiFetch<ShipmentLotRow>(`/shipping/lots/${encodeURIComponent(lotId)}/remove`, {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function cartonRemoveFromLot(
  token: string,
  lotId: string,
  body: {
    orderId: string
    scannedOrderId?: string | null
    manualConfirmReason?: string | null
  },
) {
  return apiFetch<ShipmentLotRow>(
    `/shipping/lots/${encodeURIComponent(lotId)}/carton-remove`,
    {
      token,
      method: 'POST',
      body: JSON.stringify(body),
    },
  )
}

export function closeShipmentLot(
  token: string,
  lotId: string,
  body?: { boxCount?: number },
) {
  return apiFetch<{ lot: ShipmentLotRow; autoPrint: boolean }>(
    `/shipping/lots/${encodeURIComponent(lotId)}/close`,
    {
      token,
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    },
  )
}

export function cancelShipmentLot(token: string, lotId: string) {
  return apiFetch<ShipmentLotRow>(`/shipping/lots/${encodeURIComponent(lotId)}/cancel`, {
    token,
    method: 'POST',
    body: JSON.stringify({}),
  })
}

export function fetchLotPrintData(token: string, lotId: string) {
  return apiFetch<LotPrintData>(`/shipping/lots/${encodeURIComponent(lotId)}/print-data`, {
    token,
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
