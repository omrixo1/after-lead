import { apiFetch } from '@/lib/api'

export type InventoryItemRow = {
  id: string
  sku: string | null
  name: string
  designation: string
  quantityInternal: number
  quantityReserved: number
  quantityFulfillment: number
  createdAt?: string
  updatedAt?: string
}

export type InventoryLevelRow = {
  id: string
  sku: string | null
  name: string
  designation: string
  quantityInternal: number
  quantityReserved: number
  quantityAvailable: number
  quantityIncoming: number
  quantityFulfillment: number
  quantityDamaged: number
  costPrice: number
  minQuantity: number | null
  status: 'ok' | 'low' | 'out'
  warehouseId: string | null
  updatedAt: string
}

export type InventoryWarehouseStockRow = {
  warehouseId: string
  name: string
  quantityInternal: number
  quantityReserved: number
  quantityDamaged?: number
  quantityAvailable?: number
}

export type InventoryItemWarehouseStockResponse = {
  inventoryItemId: string
  warehouses: InventoryWarehouseStockRow[]
}

export type InventoryLevelsResponse = {
  data: InventoryLevelRow[]
  nextCursor: string | null
  hasMore: boolean
  summary?: {
    totalQuantityDamaged: number
  }
}

export type InventoryStockSummary = {
  usesInventoryLevels: boolean
  totalQuantityDamaged: number
  totalQuantityInternal: number
  totalQuantityReserved: number
  totalQuantityIncoming: number
  totalQuantityFulfillment: number
}

export function getInventoryStockSummary(token: string, warehouseId?: string) {
  const q = new URLSearchParams()
  if (warehouseId?.trim()) q.set('warehouseId', warehouseId.trim())
  const suffix = q.toString() ? `?${q.toString()}` : ''
  return apiFetch<InventoryStockSummary>(`/inventory/stock-summary${suffix}`, { token })
}

export type WarehouseRow = {
  id: string
  name: string
  isDefault: boolean
  addressLine1?: string | null
  addressLine2?: string | null
  city?: string | null
  zip?: string | null
  province?: string | null
  country?: string | null
  itemCount?: number
  createdAt?: string
  updatedAt?: string
}

export type WarehouseProductRow = {
  id: string
  sku: string | null
  designation: string
  quantityInternal: number
  quantityReserved: number
  quantityDamaged?: number
  quantityAvailable: number
}

export type WarehouseDetail = WarehouseRow & {
  products: WarehouseProductRow[]
}

export type WarehouseAssignableItem = {
  id: string
  sku: string | null
  designation: string
  channelName: string | null
  channelIntegrationId: string | null
  quantityInternal: number
  quantityReserved: number
  quantityAvailable: number
  warehouseId: string | null
  warehouseName: string | null
  inCurrentWarehouse: boolean
}

export type WarehouseInput = {
  name: string
  isDefault?: boolean
  addressLine1?: string
  addressLine2?: string
  city?: string
  zip?: string
  province?: string
  country?: string
}

export type ChannelIntegrationSummary = {
  id: string
  type: string
  name: string
  shopDomain: string | null
  status: string
  lastSyncAt: string | null
}

export type InventorySourceMode = 'ERP_MANAGED' | 'CHANNEL_SYNC'

export type InventorySourceStatus = {
  inventorySourceMode: InventorySourceMode
  shopifyInitialStockImportedAt: string | null
  allItemsQuantityOnHandZero: boolean
  hasShopifyIntegration: boolean
  canRunInitialImport: boolean
}

export type InventoryMovementRow = {
  id: string
  type: string
  quantity: number
  reason: string
  date: string
}

export function listInventoryLevels(
  token: string,
  filters?: {
    status?: 'ok' | 'low' | 'out'
    warehouseId?: string
    channelIntegrationId?: string
    search?: string
    cursor?: string | null
    limit?: number
  },
) {
  const q = new URLSearchParams()
  if (filters?.status) q.set('status', filters.status)
  if (filters?.warehouseId) q.set('warehouseId', filters.warehouseId)
  if (filters?.channelIntegrationId) q.set('channelIntegrationId', filters.channelIntegrationId)
  if (filters?.search?.trim()) q.set('search', filters.search.trim())
  if (filters?.cursor) q.set('cursor', filters.cursor)
  if (filters?.limit != null) q.set('limit', String(filters.limit))
  const suffix = q.toString() ? `?${q.toString()}` : ''
  return apiFetch<InventoryLevelsResponse>(`/inventory/levels${suffix}`, { token })
}

export function listWarehouses(token: string) {
  return apiFetch<WarehouseRow[]>('/inventory/warehouses', { token })
}

export function getWarehouse(token: string, id: string) {
  return apiFetch<WarehouseDetail>(`/inventory/warehouses/${id}`, { token })
}

export function createWarehouse(token: string, body: WarehouseInput) {
  return apiFetch<WarehouseRow>('/inventory/warehouses', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function updateWarehouse(token: string, id: string, body: Partial<WarehouseInput>) {
  return apiFetch<WarehouseRow>(`/inventory/warehouses/${id}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function deleteWarehouse(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/inventory/warehouses/${id}`, {
    method: 'DELETE',
    token,
  })
}

export function listWarehouseAssignableItems(
  token: string,
  filters?: { warehouseId?: string; channelIntegrationId?: string },
) {
  const q = new URLSearchParams()
  if (filters?.warehouseId) q.set('warehouseId', filters.warehouseId)
  if (filters?.channelIntegrationId) q.set('channelIntegrationId', filters.channelIntegrationId)
  const suffix = q.toString() ? `?${q.toString()}` : ''
  return apiFetch<WarehouseAssignableItem[]>(`/inventory/warehouses/assignable-items${suffix}`, {
    token,
  })
}

export function setWarehouseStock(
  token: string,
  warehouseId: string,
  assignments: { inventoryItemId: string; quantity: number }[],
) {
  return apiFetch<{ ok: true; itemCount: number }>(`/inventory/warehouses/${warehouseId}/stock`, {
    method: 'PUT',
    token,
    body: JSON.stringify({ assignments }),
  })
}

export function listInventoryChannelIntegrations(token: string, tenantId?: string) {
  const q = new URLSearchParams()
  if (tenantId?.trim()) q.set('tenantId', tenantId.trim())
  const suffix = q.toString() ? `?${q.toString()}` : ''
  return apiFetch<ChannelIntegrationSummary[]>(`/inventory/channel-integrations${suffix}`, { token })
}

/** Intégrations canal — changent surtout à la connexion/déconnexion boutique. */
export const CHANNEL_INTEGRATIONS_STALE_MS = 5 * 60 * 1000

/** Clé React Query partagée — fulfillment nav, pack-pick, finance, analytics, settings. */
export function channelIntegrationsQueryKey(tenantId?: string) {
  return ['channels', 'integrations', tenantId ?? ''] as const
}

export function getInventorySourceStatus(token: string, tenantId?: string) {
  const q = new URLSearchParams()
  if (tenantId?.trim()) q.set('tenantId', tenantId.trim())
  const suffix = q.toString() ? `?${q.toString()}` : ''
  return apiFetch<InventorySourceStatus>(`/inventory/source-status${suffix}`, { token })
}

export function initialStockImportFromShopify(
  token: string,
  params: { channelIntegrationId: string; tenantId?: string },
) {
  const q = new URLSearchParams()
  q.set('channelIntegrationId', params.channelIntegrationId.trim())
  if (params.tenantId?.trim()) q.set('tenantId', params.tenantId.trim())
  return apiFetch<{
    synced: number
    created: number
    updated: number
    quantitiesApplied: number
    shopifyInitialStockImportedAt: string
  }>(`/inventory/initial-stock-import?${q.toString()}`, {
    method: 'POST',
    token,
  })
}

export function syncInventoryFromChannel(
  token: string,
  params: { channelIntegrationId: string; tenantId?: string },
) {
  const q = new URLSearchParams()
  q.set('channelIntegrationId', params.channelIntegrationId.trim())
  if (params.tenantId?.trim()) q.set('tenantId', params.tenantId.trim())
  return apiFetch<{ synced: number; created: number; updated: number }>(
    `/inventory/sync-from-channel?${q.toString()}`,
    { token },
  )
}

export function listInventoryMovements(token: string, itemId: string, limit = 20) {
  return apiFetch<InventoryMovementRow[]>(
    `/inventory/items/${itemId}/movements?limit=${Math.max(1, limit)}`,
    { token },
  )
}

export function upsertReorderRule(token: string, itemId: string, minQuantity: number) {
  return apiFetch<unknown>(`/inventory/items/${itemId}/reorder-rule`, {
    method: 'PATCH',
    body: JSON.stringify({ minQuantity }),
    token,
  })
}

export function deleteInventoryItem(token: string, itemId: string) {
  return apiFetch<{ ok: true }>(`/inventory/items/${itemId}`, {
    method: 'DELETE',
    token,
  })
}

export function transferInventoryFromFulfillment(token: string, itemId: string, quantity: number) {
  return apiFetch<InventoryItemRow>(`/inventory/items/${itemId}/transfer-from-fulfillment`, {
    method: 'POST',
    body: JSON.stringify({ quantity }),
    token,
  })
}

export function getInventoryItemWarehouseStock(token: string, itemId: string, tenantId?: string) {
  const q = new URLSearchParams()
  if (tenantId?.trim()) q.set('tenantId', tenantId.trim())
  const suffix = q.toString() ? `?${q.toString()}` : ''
  return apiFetch<InventoryItemWarehouseStockResponse>(
    `/inventory/items/${itemId}/warehouse-stock${suffix}`,
    { token },
  )
}

export type ChannelProductMappingRow = {
  id: string
  channelType: string
  sourceVariantId: string
  sourceProductId: string | null
  channelSku: string | null
  channelName: string | null
  isActive: boolean
  inventoryItemId: string
}

export function listChannelMappings(token: string, inventoryItemId?: string) {
  const q = new URLSearchParams()
  if (inventoryItemId?.trim()) q.set('inventoryItemId', inventoryItemId.trim())
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<ChannelProductMappingRow[]>(`/inventory/mappings${suffix}`, { token })
}

export function createChannelMapping(
  token: string,
  body: {
    inventoryItemId: string
    channelType: string
    sourceVariantId: string
    sourceProductId?: string
    channelSku?: string
    channelName?: string
    isActive?: boolean
  },
) {
  return apiFetch<ChannelProductMappingRow>('/inventory/mappings', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function deleteChannelMapping(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/inventory/mappings/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token,
  })
}

export function applyManualInventoryAdjustment(
  token: string,
  itemId: string,
  deltaInternal: number,
  opts?: { warehouseId?: string },
) {
  return apiFetch<InventoryItemRow>(`/inventory/items/${itemId}/manual-adjustment`, {
    method: 'POST',
    body: JSON.stringify({
      deltaInternal,
      ...(opts?.warehouseId?.trim() ? { warehouseId: opts.warehouseId.trim() } : {}),
    }),
    token,
  })
}
