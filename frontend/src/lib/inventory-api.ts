import { apiFetch } from '@/lib/api'

export type WarehouseStockBreakdown = {
  warehouseId: string
  warehouseName: string
  onHand: number
  reserved: number
  qualityControl?: number
  damaged?: number
  available: number
  reorderPoint: number
}

export type ProductVariantRow = {
  id: string
  title: string
  sku: string | null
  barcode: string | null
  price: number
  costPrice: number | null
  imageUrl: string | null
  inventoryTracked?: boolean
  onHand: number | null
  reserved: number | null
  available: number | null
  reorderPoint: number
  byWarehouse?: WarehouseStockBreakdown[]
  lowStock: boolean
  outOfStock: boolean
}

export type ProductListItem = {
  id: string
  title: string
  imageUrl: string | null
  status: string
  sellWithoutStock: boolean
  variantsCount: number
  skus: string[]
  priceMin: number | null
  priceMax: number | null
  stockValue: number
  onHand: number | null
  reserved: number | null
  /** null = aucune variante suivie (pas de faux « Rupture »). */
  available: number | null
  lowStock: boolean
  outOfStock: boolean
  untrackedCount?: number
  channels: Array<{ id: string; name: string; provider: string }>
  variants: ProductVariantRow[]
  updatedAt: string
}

export type ProductStats = {
  activeProducts: number
  stockValue: number | null
  stockValueMissingCosts?: boolean
  lowStock: number
  outOfStock: number
  unmapped: number
}

export type StockLinePreview = {
  index: number
  variantId: string | null
  mappingStatus: 'MAPPED' | 'UNMAPPED' | 'UNKNOWN'
  tone: 'green' | 'orange' | 'red'
  available: number | null
  need: number
  reorderPoint: number | null
  label: string
  warehouseId?: string | null
  byWarehouse?: Array<{ warehouseId: string; warehouseName: string; available: number }>
}

export type StockPreviewResult = {
  lines: StockLinePreview[]
  willAwaitStock: boolean
  shortages?: Array<{
    variantId: string
    title: string
    sku: string | null
    need: number
    available: number
  }>
  holdReason?: string | null
  warehouseId?: string | null
  warehouseName?: string | null
  allowConfirmUnmapped: boolean
}

export type WarehouseSelectionMode = 'DEFAULT' | 'PRIORITY' | 'PROXIMITY'

export type InventorySettings = {
  stockSourceMode: 'AFTER_LEAD' | 'CHANNEL'
  masterConnectionId: string | null
  masterConnection: { id: string; name: string; provider: string } | null
  channelInventoryLocationId: string | null
  allowConfirmUnmapped: boolean
  pushStockToChannel: boolean
  defaultReorderPoint: number
  lowStockNotify: boolean
  qcAlertHours: number
  stockRules?: {
    reserveAt: 'CONFIRMED'
    deductAt: 'SHIPPED' | 'DELIVERED'
    failedDeliveryRestock: 'on_return' | 'immediate'
  }
  stockRuleVersion?: number
  manualOrderStageId?: string | null
  manualOrderShippingFee?: number
  warehouseSelectionMode: WarehouseSelectionMode
  allowSplitShipment: boolean
  defaultWarehouse: { id: string; name: string } | null
  lastSourceSwitchAt: string | null
  lastSourceSwitchByUserId: string | null
  lastSourceSwitchFrom: string | null
  lastSourceSwitchTo: string | null
  stockMutationsLocked: boolean
  stockMutationsLockReason: string | null
}

export type WarehouseRow = {
  id: string
  name: string
  code: string | null
  governorate: string | null
  city: string | null
  address: string | null
  phone: string | null
  isDefault: boolean
  active: boolean
  priority: number
  archivedAt: string | null
  externalLocationId: string | null
  externalLocationMissing?: boolean
  /** Utiliser l’adresse entrepôt comme expéditeur bordereau. */
  useAsSender?: boolean
}

export function fetchInventorySettings(token: string) {
  return apiFetch<InventorySettings>('/inventory/settings', { token })
}

export function patchInventorySettings(
  token: string,
  body: Partial<{
    allowConfirmUnmapped: boolean
    defaultReorderPoint: number
    lowStockNotify: boolean
    qcAlertHours: number
    channelInventoryLocationId: string | null
    warehouseSelectionMode: WarehouseSelectionMode
    manualOrderStageId: string | null
    manualOrderShippingFee: number
    stockRules: {
      reserveAt: 'CONFIRMED'
      deductAt: 'SHIPPED' | 'DELIVERED'
      failedDeliveryRestock: 'on_return' | 'immediate'
    }
  }>,
) {
  return apiFetch<InventorySettings>('/inventory/settings', {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export type QcItem = {
  variantId: string
  warehouseId: string
  warehouseName: string
  productTitle: string
  variantTitle: string
  sku: string | null
  qty: number
  enteredAt: string
  ageHours: number
  overdue: boolean
  orders: Array<{ id: string; externalNumber: string | null }>
}

export type QcItemsResponse = {
  items: QcItem[]
  thresholdHours: number
  totalQty: number
  overdueCount: number
}

/** Articles bloqués en contrôle qualité (variante × entrepôt). */
export function fetchQcItems(token: string) {
  return apiFetch<QcItemsResponse>('/inventory/qc-items', { token })
}

export function fetchWarehouses(token: string, includeArchived = false) {
  const q = includeArchived ? '?includeArchived=1' : ''
  return apiFetch<WarehouseRow[]>(`/inventory/warehouses${q}`, { token })
}

export function createWarehouse(
  token: string,
  body: Partial<WarehouseRow> & { name: string },
) {
  return apiFetch<WarehouseRow>('/inventory/warehouses', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function updateWarehouse(
  token: string,
  id: string,
  body: Partial<WarehouseRow>,
) {
  return apiFetch<WarehouseRow>(`/inventory/warehouses/${id}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function archiveWarehouse(token: string, id: string) {
  return apiFetch<WarehouseRow>(`/inventory/warehouses/${id}/archive`, {
    method: 'POST',
    token,
  })
}

export function restoreWarehouse(token: string, id: string) {
  return apiFetch<WarehouseRow>(`/inventory/warehouses/${id}/restore`, {
    method: 'POST',
    token,
  })
}

export function reorderWarehouses(token: string, orderedIds: string[]) {
  return apiFetch<WarehouseRow[]>('/inventory/warehouses/reorder', {
    method: 'POST',
    token,
    body: JSON.stringify({ orderedIds }),
  })
}

export type ChannelWarehouseMapping = {
  locationId: string
  locationName: string
  locationAddress: string | null
  warehouseId: string | null
  warehouseName: string | null
  warehouseActive: boolean | null
  warehouseIsDefault: boolean | null
  externalLocationMissing?: boolean
}

export function fetchChannelWarehouseMappings(token: string) {
  return apiFetch<ChannelWarehouseMapping[]>('/inventory/warehouses/channel-mappings', {
    token,
  })
}

export function syncChannelWarehouseLocations(token: string) {
  return apiFetch<{
    mappings: ChannelWarehouseMapping[]
    created: number
    updated: number
    deactivated: number
  }>('/inventory/warehouses/sync-channel-locations', {
    method: 'POST',
    token,
  })
}

export function transferStock(
  token: string,
  body: {
    fromWarehouseId: string
    toWarehouseId: string
    lines: Array<{ variantId: string; qty: number }>
    reason?: string
  },
) {
  return apiFetch<{ ok: boolean }>('/inventory/transfer', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export type PreparePreviewOrderRow = {
  orderId: string
  externalNumber: string | null
  assignedWarehouseId: string | null
  assignedWarehouseName: string | null
  effectiveWarehouseId: string | null
  stockOk: boolean
  reason: string | null
  shipperRouted: boolean
}

/** Pré-contrôle « Envoyer en préparation » : stock par entrepôt effectif. */
export function previewPrepareWarehouses(
  token: string,
  orderIds: string[],
  targetWarehouseId?: string | null,
) {
  return apiFetch<{ orders: PreparePreviewOrderRow[] }>('/inventory/orders/prepare-preview', {
    method: 'POST',
    token,
    body: JSON.stringify({ orderIds, targetWarehouseId: targetWarehouseId ?? null }),
  })
}

export function changeOrderWarehouse(token: string, orderId: string, warehouseId: string) {
  return apiFetch<{ ok: boolean; warehouseId: string }>(
    `/inventory/orders/${orderId}/warehouse`,
    {
      method: 'POST',
      token,
      body: JSON.stringify({ warehouseId }),
    },
  )
}

export type OrderWarehouseOption = {
  warehouseId: string
  name: string
  isDefault: boolean
  externalLocationMissing?: boolean
  ok: boolean
  available: number
  shortages: Array<{
    variantId: string
    title: string
    sku: string | null
    need: number
    available: number
  }>
  selected: boolean
}

export function fetchOrderWarehouseOptions(token: string, orderId: string) {
  return apiFetch<{
    orderId: string
    currentWarehouseId: string | null
    status: string
    options: OrderWarehouseOption[]
  }>(`/inventory/orders/${orderId}/warehouse-options`, { token })
}

export function switchStockSource(
  token: string,
  body: {
    toMode: 'AFTER_LEAD' | 'CHANNEL'
    masterConnectionId?: string
    afterLeadSeed?: 'copy' | 'zero'
  },
) {
  return apiFetch<{
    settings: InventorySettings
    reservedWarnings: Array<{ variantId: string; reserved: number; onHand: number }>
  }>('/inventory/settings/switch-source', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function fetchProducts(
  token: string,
  params?: {
    q?: string
    lowStock?: boolean
    outOfStock?: boolean
    unmapped?: boolean
    connectionId?: string
    status?: 'ACTIVE' | 'ARCHIVED' | 'ALL'
    page?: number
    pageSize?: number
  },
) {
  const q = new URLSearchParams()
  if (params?.q) q.set('q', params.q)
  if (params?.lowStock) q.set('lowStock', '1')
  if (params?.outOfStock) q.set('outOfStock', '1')
  if (params?.unmapped) q.set('unmapped', '1')
  if (params?.connectionId) q.set('connectionId', params.connectionId)
  if (params?.status) q.set('status', params.status)
  if (params?.page) q.set('page', String(params.page))
  if (params?.pageSize) q.set('pageSize', String(params.pageSize))
  const s = q.toString()
  return apiFetch<{
    items: ProductListItem[]
    total: number
    page: number
    pageSize: number
    pageCount: number
  }>(`/inventory/products${s ? `?${s}` : ''}`, { token })
}

export function fetchProductStats(token: string) {
  return apiFetch<ProductStats>('/inventory/products/stats', { token })
}

export function archiveProduct(token: string, id: string) {
  return apiFetch<{ id: string }>(`/inventory/products/${id}/archive`, {
    method: 'POST',
    token,
  })
}

export function fetchProductDetail(token: string, id: string) {
  return apiFetch<Record<string, unknown>>(`/inventory/products/${id}`, { token })
}

export function patchProduct(
  token: string,
  id: string,
  body: {
    sellWithoutStock?: boolean
    status?: 'ACTIVE' | 'ARCHIVED'
    title?: string
    description?: string | null
  },
) {
  return apiFetch<{
    id: string
    sellWithoutStock: boolean
    status: string
    title: string
    description: string | null
  }>(`/inventory/products/${id}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function patchVariant(
  token: string,
  variantId: string,
  body: { sku?: string | null; costPrice?: number | null; price?: number },
) {
  return apiFetch<{
    id: string
    title: string
    sku: string | null
    price: string | number
    costPrice: string | number | null
  }>(`/inventory/variants/${variantId}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export type UnmappedPayload = {
  mappings: Array<{
    id: string
    externalVariantId: string
    externalSku: string | null
    externalProductId: string | null
    connection: { id: string; name: string; provider: string }
  }>
  orderLineGroups: Array<{
    key: string
    kind: 'order_line' | 'custom'
    externalVariantId: string | null
    sku: string | null
    title: string
    connectionId: string | null
    orderCount: number
    orderIds: string[]
    mappingId: string | null
  }>
}

export function fetchUnmapped(token: string) {
  return apiFetch<UnmappedPayload>('/inventory/unmapped', { token })
}

export function linkOrderLineGroup(
  token: string,
  body: {
    variantId: string
    connectionId?: string | null
    externalVariantId?: string | null
    sku?: string | null
    title?: string | null
  },
) {
  return apiFetch<unknown>('/inventory/unmapped/link-group', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function syncCatalog(token: string, connectionId: string, importChannelStock?: boolean) {
  return apiFetch<{
    upserted: number
    products: number
    variants: number
    mappings: number
    stockImported: number
    pages: number
  }>(`/inventory/catalog/sync/${connectionId}`, {
    method: 'POST',
    token,
    body: JSON.stringify({ importChannelStock: Boolean(importChannelStock) }),
  })
}

export function receiveStock(
  token: string,
  body: {
    lines: Array<{ variantId: string; qty: number }>
    reason?: string
    warehouseId?: string
  },
) {
  return apiFetch<{ ok: boolean }>('/inventory/receive', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function adjustStock(
  token: string,
  body: {
    lines: Array<{ variantId: string; qty: number }>
    reason: string
    warehouseId?: string
  },
) {
  return apiFetch<{ ok: boolean }>('/inventory/adjust', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function importStockCsv(
  token: string,
  csv: string,
  reason?: string,
  warehouseId?: string,
) {
  return apiFetch<{ imported: number; errors: string[] }>('/inventory/import-csv', {
    method: 'POST',
    token,
    body: JSON.stringify({ csv, reason, warehouseId }),
  })
}

export function setReorderPoint(token: string, variantId: string, reorderPoint: number) {
  return apiFetch<{ id: string }>(`/inventory/variants/${variantId}/reorder-point`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ reorderPoint }),
  })
}

export function setBundleComponents(
  token: string,
  bundleVariantId: string,
  components: Array<{ componentVariantId: string; qty: number }>,
) {
  return apiFetch(`/inventory/variants/${bundleVariantId}/bundle`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ components }),
  })
}

export type VariantSearchHit = {
  id: string
  title: string
  sku: string | null
  barcode?: string | null
  imageUrl?: string | null
  /** Prix de vente catalogue. */
  price?: number
  available: number
  byWarehouse?: Array<{
    warehouseId: string
    warehouseName: string
    onHand: number
    reserved: number
    available: number
  }>
  exactMatch?: boolean
  product: { id: string; title: string; imageUrl: string | null }
}

export function searchVariants(token: string, q: string, warehouseId?: string) {
  const params = new URLSearchParams({ q })
  if (warehouseId) params.set('warehouseId', warehouseId)
  return apiFetch<VariantSearchHit[]>(`/inventory/variants/search?${params}`, { token })
}

export function linkMapping(token: string, mappingId: string, variantId: string) {
  return apiFetch(`/inventory/mappings/${mappingId}/link`, {
    method: 'POST',
    token,
    body: JSON.stringify({ variantId }),
  })
}

export type InventoryMovementRow = {
  id: string
  type: string
  qty: number
  reason: string | null
  createdAt: string
  orderId?: string | null
  orderRef?: string | null
  actorUserId?: string | null
  actorName?: string | null
  stockAfter?: number | null
}

export function fetchMovements(token: string, variantId: string, type?: string) {
  const q = type ? `?type=${encodeURIComponent(type)}` : ''
  return apiFetch<InventoryMovementRow[]>(`/inventory/variants/${variantId}/movements${q}`, {
    token,
  })
}

export type StockVariantRow = {
  variantId: string
  productId: string
  productTitle: string
  variantTitle: string
  imageUrl: string | null
  sku: string | null
  barcode: string | null
  /** Coût d’achat — éditable depuis Inventaire / fiche produit (≠ prix de vente). */
  costPrice: number | null
  available: number | null
  reserved: number
  onHand: number
  /** Articles rentrés en attente de décision (non vendables). */
  qualityControl?: number
  /** Articles endommagés en attente de rebut (non vendables). */
  damaged?: number
  reorderPoint: number
  /** Qty demandée par commandes confirmées en attente de stock. */
  awaitingOrdersCount: number
  lastMovementAt: string | null
  inventoryTracked: boolean
  sellWithoutStock: boolean
  byWarehouse?: WarehouseStockBreakdown[]
}

export type StockInventoryStats = {
  unitsOnHand: number
  stockValue: number | null
  stockValueMissingCosts?: boolean
  lowStock: number
  outOfStock: number
  awaitingStockOrders: number
}

export function fetchStockVariants(
  token: string,
  params?: {
    q?: string
    stock?: 'all' | 'in' | 'low' | 'out'
    connectionId?: string
    warehouseId?: string
    sort?: 'available' | 'name' | 'lastMovement'
    page?: number
    pageSize?: number
    includeNonPhysical?: boolean
  },
) {
  const q = new URLSearchParams()
  if (params?.q) q.set('q', params.q)
  if (params?.stock && params.stock !== 'all') q.set('stock', params.stock)
  if (params?.connectionId) q.set('connectionId', params.connectionId)
  if (params?.warehouseId) q.set('warehouseId', params.warehouseId)
  if (params?.sort) q.set('sort', params.sort)
  if (params?.page) q.set('page', String(params.page))
  if (params?.pageSize) q.set('pageSize', String(params.pageSize))
  if (params?.includeNonPhysical) q.set('includeNonPhysical', '1')
  const qs = q.toString()
  return apiFetch<{ items: StockVariantRow[]; total: number; page: number; pageSize: number }>(
    `/inventory/stock/variants${qs ? `?${qs}` : ''}`,
    { token },
  )
}

export function fetchStockInventoryStats(
  token: string,
  warehouseId?: string,
  includeNonPhysical?: boolean,
) {
  const q = new URLSearchParams()
  if (warehouseId) q.set('warehouseId', warehouseId)
  if (includeNonPhysical) q.set('includeNonPhysical', '1')
  const qs = q.toString()
  return apiFetch<StockInventoryStats>(`/inventory/stock/stats${qs ? `?${qs}` : ''}`, { token })
}

export type TenantMovementRow = InventoryMovementRow & {
  variantId: string
  variantTitle: string
  sku: string | null
  productId: string
  productTitle: string
  imageUrl: string | null
  warehouseId?: string
  warehouseName?: string | null
  warehouseCode?: string | null
}

export function fetchTenantMovements(
  token: string,
  params?: {
    type?: string
    q?: string
    from?: string
    to?: string
    actorUserId?: string
    warehouseId?: string
    page?: number
    pageSize?: number
  },
) {
  const q = new URLSearchParams()
  if (params?.type) q.set('type', params.type)
  if (params?.q) q.set('q', params.q)
  if (params?.from) q.set('from', params.from)
  if (params?.to) q.set('to', params.to)
  if (params?.actorUserId) q.set('actorUserId', params.actorUserId)
  if (params?.warehouseId) q.set('warehouseId', params.warehouseId)
  if (params?.page) q.set('page', String(params.page))
  if (params?.pageSize) q.set('pageSize', String(params.pageSize))
  const qs = q.toString()
  return apiFetch<{ items: TenantMovementRow[]; total: number; page: number; pageSize: number }>(
    `/inventory/movements${qs ? `?${qs}` : ''}`,
    { token },
  )
}

export type CatalogCompareResult = {
  connectionId: string
  shop: string
  compared: number
  mismatches: number
  missingInAfterLead: number
  untracked: number
  rows: Array<{
    externalProductId: string
    externalVariantId: string
    productTitle: string
    variantTitle: string
    sku: string | null
    inventoryTracked: boolean
    shopifyAvailable: number | null
    afterLeadOnHand: number | null
    afterLeadReserved: number | null
    delta: number | null
    mismatch: boolean
    variantId: string | null
    productId: string | null
    note?: string
  }>
}

export function compareCatalog(token: string, connectionId: string) {
  return apiFetch<CatalogCompareResult>(`/inventory/catalog/compare/${connectionId}`, { token })
}

export function fetchStockLevels(token: string, variantIds: string[]) {
  if (!variantIds.length) {
    return Promise.resolve(
      {} as Record<string, { available: number; onHand: number; reserved: number; reorderPoint: number }>,
    )
  }
  return apiFetch<
    Record<string, { available: number; onHand: number; reserved: number; reorderPoint: number }>
  >(`/inventory/stock/levels?variantIds=${encodeURIComponent(variantIds.join(','))}`, { token })
}

export function previewOrderStock(
  token: string,
  lines: Array<{
    title?: string
    quantity: number
    unitPrice?: number
    variantId?: string | null
    mappingStatus?: string | null
  }>,
  opts?: { shippingGov?: string | null },
) {
  return apiFetch<StockPreviewResult>('/inventory/stock/preview', {
    method: 'POST',
    token,
    body: JSON.stringify({ lines, shippingGov: opts?.shippingGov }),
  })
}
