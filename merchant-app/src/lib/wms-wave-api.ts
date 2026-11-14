import { apiFetch } from '@/lib/api'

export type PickWaveKind = 'LABEL_ONLY' | 'MONO' | 'MULTI'
export type PickWaveStatus = 'OPEN' | 'PICKING' | 'SORTING' | 'DONE' | 'CANCELLED'
export type PickWavePriorityMode = 'OLDEST' | 'SLA'

export type WaveRow = {
  id: string
  code: string
  kind: PickWaveKind
  status: PickWaveStatus
  orderCount: number
  unitCount: number
  pickedUnits: number
  packedOrders: number
  assignedUserId: string | null
  assignedName?: string | null
  progressPct: number
  createdAt: string
  cutoffAt: string | null
}

export type BoardKpis = {
  buckets: { labelOnly: number; mono: number; multi: number; blocked: number }
  progress: { packing: number; readyToShip: number; shipped: number }
  openWaves: number
  workload: Array<{ userId: string; name?: string; waves: number; orders: number }>
}

export type WaveSuggestion = {
  key: string
  kind: PickWaveKind
  title: string
  orderCount: number
  orderIds: string[]
  variantId?: string
  templateId?: string
}

export function fetchWaveBoardKpis(token: string, warehouseId: string) {
  return apiFetch<BoardKpis>(
    `/inventory/wms/pick/board-kpis?warehouseId=${encodeURIComponent(warehouseId)}`,
    { token },
  )
}

export function fetchWaveSuggestions(token: string, warehouseId: string) {
  return apiFetch<{ items: WaveSuggestion[]; caps: { mono: number; multi: number; labelOnly: number } }>(
    `/inventory/wms/pick/wave-suggestions?warehouseId=${encodeURIComponent(warehouseId)}`,
    { token },
  )
}

export function fetchWaves(
  token: string,
  warehouseId: string,
  opts?: { status?: PickWaveStatus; cursor?: string; take?: number },
) {
  const q = new URLSearchParams({ warehouseId })
  if (opts?.status) q.set('status', opts.status)
  if (opts?.cursor) q.set('cursor', opts.cursor)
  if (opts?.take) q.set('take', String(opts.take))
  return apiFetch<{ items: WaveRow[]; nextCursor: string | null }>(
    `/inventory/wms/pick/waves?${q}`,
    { token },
  )
}

export function createPlannedWave(
  token: string,
  body: {
    warehouseId: string
    kind: PickWaveKind
    orderIds?: string[]
    boutiqueId?: string
    carrierAccountId?: string
    cutoffAt?: string
    priorityMode?: PickWavePriorityMode
    maxOrders?: number
    maxUnits?: number
    variantIds?: string[]
    suggestionKey?: string
  },
) {
  return apiFetch<{ wave: WaveRow; reused?: boolean }>(`/inventory/wms/pick/waves`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function fetchWaveDetail(token: string, waveId: string) {
  return apiFetch<WaveRow & { lines: WaveLine[]; taskCount: number; assignedName: string | null }>(
    `/inventory/wms/pick/waves/${encodeURIComponent(waveId)}`,
    { token },
  )
}

export type WaveLine = {
  id: string
  variantId: string
  locationId: string
  qtyExpected: number
  qtyPicked: number
  sortOrder: number
  variantTitle?: string
  variantSku?: string | null
  variantBarcode?: string | null
  locationCode?: string
  locationBarcode?: string | null
}

export function fetchWaveLines(token: string, waveId: string) {
  return apiFetch<{
    wave: { id: string; code: string; kind: PickWaveKind; status: PickWaveStatus; orderCount: number; unitCount: number; pickedUnits: number }
    lines: WaveLine[]
  }>(`/inventory/wms/pick/waves/${encodeURIComponent(waveId)}/lines`, { token })
}

export function claimWave(token: string, waveId: string) {
  return apiFetch<WaveRow>(`/inventory/wms/pick/waves/${encodeURIComponent(waveId)}/claim`, {
    method: 'POST',
    token,
  })
}

export function confirmWaveLine(token: string, waveId: string, lineId: string, qty: number) {
  return apiFetch(`/inventory/wms/pick/waves/${encodeURIComponent(waveId)}/lines/${encodeURIComponent(lineId)}/confirm`, {
    method: 'POST',
    token,
    body: JSON.stringify({ qty }),
  })
}

export function waveMonoNextScan(token: string, waveId: string, barcode: string) {
  return apiFetch<{
    orderId: string
    taskId: string
    variant: { id: string; title: string; sku: string | null; barcode: string | null }
    printLabel: boolean
  }>(`/inventory/wms/pick/waves/${encodeURIComponent(waveId)}/pack/next-scan`, {
    method: 'POST',
    token,
    body: JSON.stringify({ barcode }),
  })
}

export function waveMultiTote(token: string, waveId: string, toteNumber: number) {
  return apiFetch<{
    toteNumber: number
    taskId: string
    taskStatus: string
    order: { id: string; externalNumber: string | null; customerName: string | null; lines: unknown; status: string } | null
    lines: Array<{ id: string; variantId: string; qtyExpected: number; qtyPicked: number }>
  }>(`/inventory/wms/pick/waves/${encodeURIComponent(waveId)}/pack/tote`, {
    method: 'POST',
    token,
    body: JSON.stringify({ toteNumber }),
  })
}

export function waveMarkPacked(token: string, waveId: string, orderId: string) {
  return apiFetch<{ ok: true }>(
    `/inventory/wms/pick/waves/${encodeURIComponent(waveId)}/pack/mark-packed`,
    { method: 'POST', token, body: JSON.stringify({ orderId }) },
  )
}

export function fetchWaveLabelOrderIds(token: string, waveId: string) {
  return apiFetch<{ waveId: string; kind: PickWaveKind; code: string; orderIds: string[] }>(
    `/inventory/wms/pick/waves/${encodeURIComponent(waveId)}/labels.pdf`,
    { method: 'POST', token, body: JSON.stringify({}) },
  )
}

export function waveLabelOnlyPack(
  token: string,
  waveId: string,
  body: { labelBarcode: string; parcelBarcode: string },
) {
  return apiFetch<{
    ok: boolean
    orderId: string
    scan?: { ok: boolean; code?: string; message?: string }
  }>(`/inventory/wms/pick/waves/${encodeURIComponent(waveId)}/pack/label-only`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function fetchWaveOrders(token: string, waveId: string, opts?: { cursor?: string; take?: number }) {
  const q = new URLSearchParams()
  if (opts?.cursor) q.set('cursor', opts.cursor)
  if (opts?.take) q.set('take', String(opts.take))
  const qs = q.toString()
  return apiFetch<{
    items: Array<{
      taskId: string
      orderId: string | null
      status: string
      toteNumber: number | null
      order: { id: string; externalNumber: string | null; customerName: string | null; status: string } | null
    }>
    nextCursor: string | null
  }>(`/inventory/wms/pick/waves/${encodeURIComponent(waveId)}/orders${qs ? `?${qs}` : ''}`, { token })
}
