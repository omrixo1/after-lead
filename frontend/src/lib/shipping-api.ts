import { apiFetch } from '@/lib/api'
import { getApiFetchBase } from '@/lib/api-base'

export type ShippingMode = 'SIMPLE' | 'WAREHOUSE'
export type LabelFormat = 'A6_THERMAL' | 'A4_1' | 'A4_4'

export type ShippingSettings = {
  mode: ShippingMode
  dailyCutoffTime: string
  labelFormat: LabelFormat
  defaultCarrierAccountId: string | null
  senderName: string | null
  senderPhone: string | null
  senderAddress: string | null
  senderCity: string | null
  senderGov: string | null
}

export type CarrierCapabilities = {
  labels: { provided: boolean; printedByCarrier: boolean }
  statusUpdates: 'webhook' | 'polling' | 'none'
  pickupRequest: boolean
  cashReport: 'api' | 'file' | 'none'
}

export type CarrierAccount = {
  id: string
  carrierKey: string
  displayName: string
  name: string
  isDefault: boolean
  active: boolean
  warehouseId: string | null
  warehouseName: string | null
  capabilities: CarrierCapabilities
  hasCredentials: boolean
  createdAt: string
}

export type SyncResult = {
  ok: Array<{
    orderId: string
    trackingNumber: string
    carrier: string
    pickupDate: string
    printedByCarrier: boolean
  }>
  failed: Array<{ orderId: string; reason: string }>
  total: number
  done: number
}

export type ShippingManifestListItem = {
  id: string
  code: string
  status: string
  locked: boolean
  validatedAt: string | null
  createdAt: string
  warehouse: { id: string; name: string } | null
  carrierAccount: { id: string; name: string; carrierKey: string } | null
  _count: { items: number }
}

export function fetchShippingSettings(token: string) {
  return apiFetch<ShippingSettings>('/shipping/settings', { token })
}

export function patchShippingSettings(token: string, body: Partial<ShippingSettings>) {
  return apiFetch<ShippingSettings>('/shipping/settings', {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export function fetchCarrierAccounts(token: string) {
  return apiFetch<{ items: CarrierAccount[] }>('/shipping/accounts', { token })
}

export function fetchCarrierAdapters(token: string) {
  return apiFetch<{
    adapters: Array<{ key: string; displayName: string; capabilities: CarrierCapabilities }>
  }>('/shipping/adapters', { token })
}

export function createCarrierAccount(
  token: string,
  body: {
    carrierKey: string
    name: string
    warehouseId?: string | null
    isDefault?: boolean
    credentials?: Record<string, unknown>
  },
) {
  return apiFetch<CarrierAccount>('/shipping/accounts', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function patchCarrierAccount(
  token: string,
  id: string,
  body: Partial<{
    name: string
    warehouseId: string | null
    isDefault: boolean
    active: boolean
    credentials: Record<string, unknown>
  }>,
) {
  return apiFetch<CarrierAccount>(`/shipping/accounts/${id}`, {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export function ensureInternalCarrier(token: string) {
  return apiFetch<{ id: string; carrierKey: string; name: string }>('/shipping/ensure-internal', {
    token,
    method: 'POST',
    body: '{}',
  })
}

export function syncShipments(
  token: string,
  orderIds: string[],
  carrierAccountId?: string,
) {
  return apiFetch<SyncResult>('/shipping/sync', {
    token,
    method: 'POST',
    body: JSON.stringify({ orderIds, carrierAccountId }),
  })
}

export function cancelShipment(token: string, orderId: string) {
  return apiFetch<{ ok: true }>(`/shipping/cancel/${orderId}`, {
    token,
    method: 'POST',
    body: '{}',
  })
}

export async function downloadLabelsPdf(token: string, orderIds: string[]) {
  const base = getApiFetchBase()
  const res = await fetch(`${base}/shipping/labels/print`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ orderIds }),
  })
  const ct = res.headers.get('content-type') || ''
  if (ct.includes('application/json')) {
    return { kind: 'json' as const, data: (await res.json()) as { printedByCarrier?: boolean; message?: string } }
  }
  if (!res.ok) throw new Error(await res.text())
  return { kind: 'pdf' as const, blob: await res.blob() }
}

export async function downloadPickingListPdf(
  token: string,
  body: { warehouseId?: string; orderIds?: string[]; statuses?: string[] },
) {
  const base = getApiFetchBase()
  const res = await fetch(`${base}/shipping/picking-list`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.blob()
}

export function fetchManifests(token: string) {
  return apiFetch<{ items: ShippingManifestListItem[] }>('/shipping/manifests', { token })
}

export function createManifest(
  token: string,
  body: {
    warehouseId?: string
    carrierAccountId?: string
    orderIds?: string[]
    note?: string
  },
) {
  return apiFetch<Record<string, unknown>>('/shipping/manifests', {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function validateManifest(token: string, id: string) {
  return apiFetch<{
    validated: boolean
    results: Array<{ orderId: string; ok: boolean; error?: string }>
  }>(`/shipping/manifests/${id}/validate`, {
    token,
    method: 'POST',
    body: '{}',
  })
}

export async function downloadManifestPdf(token: string, id: string) {
  const base = getApiFetchBase()
  const res = await fetch(`${base}/shipping/manifests/${id}/pdf`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(await res.text())
  return res.blob()
}

export function fetchReadyFilter(token: string, chip: 'unsynced' | 'synced' | 'printed') {
  return apiFetch<{ orderIds: string[] }>(`/shipping/ready-filter?chip=${chip}`, { token })
}

export function openPdfBlob(blob: Blob) {
  const url = URL.createObjectURL(blob)
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}