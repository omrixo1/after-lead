import type {
  DetectedSlot,
  PutawayChoice,
  StructureBinFill,
  StructureRowFill,
  WarehouseRackType,
} from '@afterlead/shared'

import { apiFetch } from '@/lib/api'

export type StructureRowStats = {
  bins: number
  onHand: number
  capacity: number
  emptyBins: number
  fullBins: number
  fill: StructureRowFill
  percent: number
}

export type StructureBin = {
  locationId: string
  code: string
  binNo: number
  capacity: number | null
  onHand: number
  reserved: number
  fill: StructureBinFill
}

export type StructureLevel = { levelNo: number; stats: StructureRowStats; bins: StructureBin[] }
export type StructureRack = {
  rackNo: number
  rackType: WarehouseRackType
  stats: StructureRowStats
  levels: StructureLevel[]
}
export type StructureAisle = { aisle: string; stats: StructureRowStats; racks: StructureRack[] }
export type StructureZone = {
  areaId: string | null
  name: string | null
  stats: StructureRowStats
  aisles: StructureAisle[]
}
export type AreaFlags = { temperatureControlled?: boolean; secure?: boolean; returnsArea?: boolean }
export type StructureArea = AreaFlags & { id: string; name: string; sortOrder: number; existing?: boolean }

export type WarehouseStructure = {
  warehouse: { id: string; name: string }
  namingRule: string
  areas: StructureArea[]
  zones: StructureZone[]
  totals: StructureRowStats
  aisles: string[]
  other: { locations: number; systemLocations: number; onHand: number }
  generalStock: { locationId: string; code: string; onHand: number; reserved: number } | null
  unorganized: { count: number; onHand: number; items: UnorganizedPlace[] }
  aisleUsage: AisleUsage[]
  hasStructure: boolean
  hasLocations: boolean
}

export type UnorganizedPlace = {
  locationId: string
  code: string
  onHand: number
  reserved: number
  detected: DetectedSlot | null
}

/** places = on shelves; unorganized = old codes that point to this aisle. */
export type AisleUsage = { aisle: string; places: number; unorganized: number }

export type OrganizeItem = { locationId: string; aisle: string; rackNo: number; levelNo: number; binNo: number }
export type OrganizeProblem =
  | 'NOT_FOUND'
  | 'SYSTEM'
  | 'ALREADY_ORGANIZED'
  | 'RANGE'
  | 'SLOT_TAKEN'
  | 'DUPLICATE'
  | 'CODE_TAKEN'
export type OrganizeInput = {
  items: OrganizeItem[]
  renameCodes: boolean
  areaId?: string | null
  zoneName?: string | null
  rackType?: WarehouseRackType
}
export type OrganizePreview = {
  ok: boolean
  rows: Array<{
    locationId: string
    code: string
    newCode: string
    slot: Omit<OrganizeItem, 'locationId'>
    problem: OrganizeProblem | null
  }>
}
export type ArchiveEmptyResult = {
  archivable: Array<{ locationId: string; code: string }>
  blocked: Array<{ locationId: string; code: string; reasons: string[] }>
  archived: number
}

export type RacksInput = {
  areaId?: string | null
  rackType: WarehouseRackType
  aisle: string
  rackCount: number
  levels: number
  binsPerLevel: number
  capacity?: number | null
  areaFlags?: AreaFlags
}

export type RacksPreview = {
  count: number
  startRack: number
  first: string | null
  last: string | null
  codes: string[]
  truncated: boolean
  conflicts: string[]
  namingRule: string
}

export type DeactivateScope = {
  areaId?: string
  aisle?: string
  rackNo?: number
  levelNo?: number
  locationIds?: string[]
}

export type RemovalConflict = {
  locationId: string
  code: string
  reasons: string[]
  onHand: number
  reserved: number
  products: Array<{ variantId: string; sku: string | null; title: string; onHand: number }>
}

export type StructureLocationRow = {
  id: string
  code: string
  barcode: string | null
  areaId: string | null
  areaName: string | null
  zoneName: string
  zoneType: string
  rackType: WarehouseRackType | null
  aisle: string | null
  rackNo: number | null
  levelNo: number | null
  binNo: number | null
  capacity: number | null
  onHand: number
  reserved: number
  productCount: number
  fill: StructureBinFill
  isSystem: boolean
  matches: Array<{ variantId: string; sku: string | null; title: string; qty: number }>
}

export type StructureLocationFilters = {
  areaId?: string
  aisle?: string
  fill?: '' | 'empty' | 'partial' | 'full'
  q?: string
}

export type StructureLocationDetail = {
  location: {
    id: string
    code: string
    barcode: string | null
    capacity: number | null
    zoneName?: string | null
    areaName: string | null
    rackType: WarehouseRackType | null
    aisle: string | null
    rackNo: number | null
    levelNo: number | null
    binNo: number | null
    isSystem: boolean
  }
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
    sku: string | null
    title: string
    qtyRemaining: number
    receivedAt: string
    expiryDate: string | null
  }>
  recentMovements: Array<{
    id: string
    type: string
    qty: number
    createdAt: string
    variantId: string
    sku: string | null
    title: string
    fromCode: string | null
    toCode: string | null
    actorName: string | null
  }>
}

const base = (warehouseId: string) => `/inventory/wms/warehouses/${encodeURIComponent(warehouseId)}`

function post<T>(token: string, path: string, body: unknown) {
  return apiFetch<T>(path, { method: 'POST', token, body: JSON.stringify(body) })
}

export function fetchStructure(token: string, warehouseId: string) {
  return apiFetch<WarehouseStructure>(`${base(warehouseId)}/structure`, { token })
}

export function fetchStructureSettings(token: string) {
  return apiFetch<{ namingRule: string }>('/inventory/wms/structure/settings', { token })
}

export function saveStructureNamingRule(token: string, namingRule: string) {
  return apiFetch<{ namingRule: string }>('/inventory/wms/structure/settings', {
    method: 'PUT',
    token,
    body: JSON.stringify({ namingRule }),
  })
}

export function createStructureZone(token: string, warehouseId: string, name: string) {
  return post<StructureArea>(token, `${base(warehouseId)}/structure/zones`, { name })
}

export function renameStructureZone(token: string, warehouseId: string, areaId: string, name: string) {
  return apiFetch<{ id: string; name: string }>(
    `${base(warehouseId)}/structure/zones/${encodeURIComponent(areaId)}`,
    { method: 'PATCH', token, body: JSON.stringify({ name }) },
  )
}

export function previewRacks(token: string, warehouseId: string, input: RacksInput, signal?: AbortSignal) {
  return apiFetch<RacksPreview>(`${base(warehouseId)}/structure/racks/preview`, {
    method: 'POST',
    token,
    body: JSON.stringify(input),
    signal,
  })
}

export function createRacks(token: string, warehouseId: string, input: RacksInput) {
  return post<{ created: number; first: string | null; last: string | null }>(
    token,
    `${base(warehouseId)}/structure/racks`,
    input,
  )
}

export function addStructureLevel(
  token: string,
  warehouseId: string,
  input: { aisle: string; rackNo: number; bins?: number },
) {
  return post<{ created: number; levelNo: number; first: string | null; last: string | null }>(
    token,
    `${base(warehouseId)}/structure/levels`,
    input,
  )
}

export function addStructureBins(
  token: string,
  warehouseId: string,
  input: { aisle: string; rackNo: number; levelNo: number; count: number },
) {
  return post<{ created: number; first: string | null; last: string | null }>(
    token,
    `${base(warehouseId)}/structure/bins`,
    input,
  )
}

export function renameStructureAisle(token: string, warehouseId: string, aisle: string, newAisle: string) {
  return post<{ renamed: number }>(token, `${base(warehouseId)}/structure/aisles/rename`, { aisle, newAisle })
}

export function renameStructureLocation(token: string, warehouseId: string, locationId: string, code: string) {
  return apiFetch<{ id: string; code: string }>(
    `${base(warehouseId)}/locations/${encodeURIComponent(locationId)}`,
    { method: 'PATCH', token, body: JSON.stringify({ code }) },
  )
}

export function checkStructureDeactivate(token: string, warehouseId: string, scope: DeactivateScope) {
  return post<{ locations: number; conflicts: RemovalConflict[] }>(
    token,
    `${base(warehouseId)}/structure/deactivate/check`,
    scope,
  )
}

export function deactivateStructure(token: string, warehouseId: string, scope: DeactivateScope) {
  return post<{ deactivated: number }>(token, `${base(warehouseId)}/structure/deactivate`, scope)
}

export function previewOrganize(token: string, warehouseId: string, input: OrganizeInput, signal?: AbortSignal) {
  return apiFetch<OrganizePreview>(`${base(warehouseId)}/structure/organize/preview`, {
    method: 'POST',
    token,
    body: JSON.stringify(input),
    signal,
  })
}

export function organizePlaces(token: string, warehouseId: string, input: OrganizeInput) {
  return post<{ organized: number; renamed: number }>(token, `${base(warehouseId)}/structure/organize`, input)
}

export function archiveEmptyUnorganized(token: string, warehouseId: string, dryRun: boolean) {
  return post<ArchiveEmptyResult>(token, `${base(warehouseId)}/structure/unorganized/archive-empty`, { dryRun })
}

export function fetchStructureLocations(
  token: string,
  warehouseId: string,
  filters: StructureLocationFilters,
) {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(filters)) {
    if (v) qs.set(k, String(v))
  }
  const q = qs.toString()
  return apiFetch<{ total: number; truncated: boolean; rows: StructureLocationRow[] }>(
    `${base(warehouseId)}/locations${q ? `?${q}` : ''}`,
    { token },
  )
}

export function fetchStructureLocation(token: string, warehouseId: string, locationId: string) {
  return apiFetch<StructureLocationDetail>(
    `${base(warehouseId)}/locations/${encodeURIComponent(locationId)}`,
    { token },
  )
}

export function fetchPutawaySuggestion(token: string, warehouseId: string, variantId: string, qty: number) {
  return apiFetch<{ suggestion: PutawayChoice | null }>(
    `${base(warehouseId)}/putaway-suggestion?variantId=${encodeURIComponent(variantId)}&qty=${qty}`,
    { token },
  )
}

/** Location ids of a scope (whole aisle, rack, level or a selection) — for label printing. */
export function structureScopeLocationIds(
  structure: WarehouseStructure,
  scope: { areaId?: string | null; aisle?: string; rackNo?: number; levelNo?: number },
): string[] {
  const ids: string[] = []
  for (const z of structure.zones) {
    if (scope.areaId !== undefined && z.areaId !== scope.areaId) continue
    for (const a of z.aisles) {
      if (scope.aisle && a.aisle !== scope.aisle) continue
      for (const r of a.racks) {
        if (scope.rackNo != null && r.rackNo !== scope.rackNo) continue
        for (const l of r.levels) {
          if (scope.levelNo != null && l.levelNo !== scope.levelNo) continue
          for (const b of l.bins) ids.push(b.locationId)
        }
      }
    }
  }
  return ids
}
