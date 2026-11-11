import { apiFetch } from '@/lib/api'
import type { LayoutElementDto, LayoutSnapshotDto } from '@afterlead/shared'

export type WarehouseLayoutBundle = {
  layout: {
    id: string
    warehouseId: string
    namingRule: string
    widthM: number
    heightM: number
    draftVersionId: string | null
    publishedVersionId: string | null
    updatedAt?: string
  }
  draft: {
    id: string
    version: number
    status: string
    snapshot: LayoutSnapshotDto
  } | null
  published: {
    id: string
    version: number
    status: string
    snapshot: LayoutSnapshotDto
    publishedAt: string | null
  } | null
  history: Array<{
    id: string
    version: number
    status: string
    note: string | null
    createdAt: string
    publishedAt: string | null
  }>
}

export function fetchWarehouseLayout(token: string, warehouseId: string) {
  return apiFetch<WarehouseLayoutBundle>(`/inventory/wms/warehouses/${warehouseId}/layout`, {
    token,
  })
}

export function saveWarehouseLayoutDraft(
  token: string,
  warehouseId: string,
  body: {
    snapshot: LayoutSnapshotDto
    namingRule?: string
    widthM?: number
    heightM?: number
    expectedUpdatedAt?: string
  },
) {
  return apiFetch<WarehouseLayoutBundle>(`/inventory/wms/warehouses/${warehouseId}/layout/draft`, {
    method: 'PUT',
    token,
    body: JSON.stringify(body),
  })
}

export function checkLayoutRemoval(token: string, warehouseId: string, locationIds: string[]) {
  return apiFetch<{
    ok: boolean
    conflicts?: Array<{ locationId: string; code: string; reasons: string[] }>
    message?: string
  }>(`/inventory/wms/warehouses/${warehouseId}/layout/check-removal`, {
    method: 'POST',
    token,
    body: JSON.stringify({ locationIds }),
  })
}

export function previewWarehouseLayout(
  token: string,
  warehouseId: string,
  body: { snapshot: LayoutSnapshotDto; namingRule?: string },
) {
  return apiFetch<{
    namingRule: string
    count: number
    codes: Array<{ code: string; cellKey: string; elementClientKey: string }>
    configErrors: Array<{ elementClientKey: string; message: string }>
    validationIssues: Array<{ code: string; message: string; elementClientKey?: string }>
  }>(`/inventory/wms/warehouses/${warehouseId}/layout/preview`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function validateWarehouseLayout(
  token: string,
  warehouseId: string,
  body: { snapshot: LayoutSnapshotDto; namingRule?: string },
) {
  return apiFetch<{
    ok: boolean
    issues: Array<{ code: string; message: string; elementClientKey?: string }>
    generated: Array<{ code: string }>
  }>(`/inventory/wms/warehouses/${warehouseId}/layout/validate`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function diffWarehouseLayout(token: string, warehouseId: string) {
  return apiFetch<{
    ok: boolean
    validation: { ok: boolean; issues: Array<{ code: string; message: string }> }
    diff: {
      added: Array<{ code: string }>
      removed: Array<{ code: string; locationId: string }>
      renamed: Array<{ fromCode: string; toCode: string }>
      unchanged: number
    } | null
  }>(`/inventory/wms/warehouses/${warehouseId}/layout/diff`, {
    method: 'POST',
    token,
  })
}

export function publishWarehouseLayout(
  token: string,
  warehouseId: string,
  body?: { note?: string; dryRun?: boolean },
) {
  return apiFetch<{
    ok: boolean
    dryRun?: boolean
    diff?: {
      added: unknown[]
      removed: unknown[]
      renamed: unknown[]
      unchanged: number
    }
    version?: number
  }>(`/inventory/wms/warehouses/${warehouseId}/layout/publish`, {
    method: 'POST',
    token,
    body: JSON.stringify(body ?? {}),
  })
}

export function rollbackWarehouseLayout(
  token: string,
  warehouseId: string,
  versionId: string,
) {
  return apiFetch<WarehouseLayoutBundle>(
    `/inventory/wms/warehouses/${warehouseId}/layout/rollback/${versionId}`,
    { method: 'POST', token },
  )
}

export type OccupancyBin = {
  locationId: string
  code: string
  barcode?: string | null
  zoneType: string
  zoneName?: string
  onHand: number
  reserved: number
  capacity: number | null
  fill: 'empty' | 'partial' | 'full' | 'over'
}

export type WarehouseOccupancy = {
  warehouseId: string
  cachedAt: string
  ttlSeconds: number
  bins: OccupancyBin[]
  summary: Record<'empty' | 'partial' | 'full' | 'over', number>
}

export function fetchLayoutLive(token: string, warehouseId: string) {
  return apiFetch<{
    layout: WarehouseLayoutBundle['layout']
    published: WarehouseLayoutBundle['published']
    occupancy: WarehouseOccupancy
  }>(`/inventory/wms/warehouses/${warehouseId}/layout/live`, { token })
}

export function fetchLayoutOccupancy(token: string, warehouseId: string) {
  return apiFetch<WarehouseOccupancy>(
    `/inventory/wms/warehouses/${warehouseId}/layout/occupancy`,
    { token },
  )
}

export function searchLayoutOccupancy(token: string, warehouseId: string, q: string) {
  return apiFetch<{
    locationIds: string[]
    matches: Array<{ locationId: string; code: string; qty: number; sku?: string; title?: string }>
  }>(
    `/inventory/wms/warehouses/${warehouseId}/layout/search?q=${encodeURIComponent(q)}`,
    { token },
  )
}

export function fetchLayoutBinDetail(token: string, warehouseId: string, locationId: string) {
  return apiFetch<{
    location: {
      id: string
      code: string
      barcode: string | null
      capacity: number | null
      pickable: boolean
      zoneType: string
      zoneName: string
    }
    fill: OccupancyBin['fill']
    onHand: number
    contents: Array<{
      variantId: string
      sku: string | null
      title: string
      barcode: string | null
      onHand: number
      reserved: number
    }>
    fifoLayers: Array<{
      id: string
      variantId: string
      qtyRemaining: number
      receivedAt: string
      expiryDate: string | null
      sourceType: string
    }>
    recentMovements: Array<{
      id: string
      type: string
      qty: number
      createdAt: string
      variantId: string
      reason: string | null
      reasonCode?: string | null
      reasonParams?: Record<string, string | number> | null
    }>
  }>(`/inventory/wms/warehouses/${warehouseId}/layout/bins/${locationId}`, { token })
}

export function fetchLayoutPicks(token: string, warehouseId: string) {
  return apiFetch<{ tasks: unknown[]; locationIds: string[] }>(
    `/inventory/wms/warehouses/${warehouseId}/layout/picks`,
    { token },
  )
}

export function fetchLayoutPutawaySuggestions(token: string, warehouseId: string) {
  return apiFetch<{
    openTasks: unknown[]
    suggestedEmptyBins: OccupancyBin[]
  }>(`/inventory/wms/warehouses/${warehouseId}/layout/putaway-suggestions`, { token })
}

export function fetchWavePickPath(token: string, warehouseId: string, waveId: string) {
  return apiFetch<{
    waveId: string
    stops: Array<{ locationId: string; code: string; qty: number; x: number; y: number }>
  }>(`/inventory/wms/warehouses/${warehouseId}/layout/waves/${waveId}/path`, { token })
}

export function layoutOccupancyStreamUrl(warehouseId: string) {
  return `/api/inventory/wms/warehouses/${warehouseId}/layout/stream`
}

export type { LayoutElementDto, LayoutSnapshotDto }
