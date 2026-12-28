import { apiFetch } from '@/lib/api'
import { UNMAPPED_STOCK_LABELS } from '@/lib/catalog-data-values'

export type WarehouseStockBreakdown = {
  warehouseId: string
  warehouseName: string
  onHand: number
  /** Of Physique: units inside ready bags. */
  inBags?: number
  /** Of Physique: packed units awaiting carrier (not in ready bags). */
  inExpedition?: number
  /** Units with a packer (open dotation): not in Physique, not disponible. */
  withPacker?: number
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
  /** Quantity offer: no stock at all, only a pointer to its base product (« Offre ×N de <produit> »). */
  isQuantityOffer?: boolean
  /** Commercial kit parent (not a quantity offer). */
  isBundle?: boolean
  kitComponentCount?: number
  kitComponents?: Array<{ variantId: string; qty: number; title?: string | null }>
  /** Component that caps « N kits possibles ». */
  kitLimiting?: { variantId: string; title: string; available: number; qty: number } | null
  offer?: { baseVariantId: string; qty: number; baseProductId: string; baseProductTitle: string } | null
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
  negativeStock?: boolean
  untrackedCount?: number
  missingSku?: boolean
  /** Quantity offers of the product (catalog badge « Offres ×2 ×3 »). */
  offerCount?: number
  offerQuantities?: number[]
  /** Commercial kit (mixed parcel) — badge « Kit · N produits ». */
  isKit?: boolean
  kitComponentCount?: number
  kitComponents?: Array<{ variantId: string; qty: number; title?: string | null }>
  kitLimiting?: { variantId: string; title: string; available: number; qty: number } | null
  kitVariantPossibles?: Array<{ id: string; title: string; kitsPossible: number }>
  categoryId?: string | null
  category?: { id: string; name: string } | null
  channels: Array<{ id: string; name: string; provider: string }>
  brands?: Array<{ id: string; name: string; logo: string | null; color?: string | null }>
  variants: ProductVariantRow[]
  updatedAt: string
  /** Commercial BrandListing rows (product detail). */
  brandSales?: BrandSaleRow[]
}

export type BrandSaleRow = {
  id: string
  variantId: string
  variantTitle: string
  boutique: { id: string; name: string; logo: string | null; color: string | null }
  title: string
  price: number
  compareAtPrice: number | null
  active: boolean
  mappingId: string | null
  shopifyUrl: string | null
}

export type ProductStats = {
  activeProducts: number
  draftProducts?: number
  archivedProducts?: number
  stockValue: number | null
  stockValueMissingCosts?: boolean
  lowStock: number
  outOfStock: number
  unmapped: number
  categoriesCount?: number
}

export type StockLinePreview = {
  index: number
  variantId: string | null
  mappingStatus: 'MAPPED' | 'UNMAPPED' | 'UNKNOWN'
  tone: 'green' | 'orange' | 'red'
  available: number | null
  /** Loose shelf units (PARCEL_ONLY preview when exposed by the API). */
  shelfAvailable?: number | null
  need: number
  /** PARCEL_ONLY preview: units of the product the line asks for (« Aucun colis prêt (x2) »). */
  units?: number
  reorderPoint: number | null
  label: string
  warehouseId?: string | null
  byWarehouse?: Array<{ warehouseId: string; warehouseName: string; available: number }>
}


export function isUnmappedStockLine(line: Pick<StockLinePreview, 'mappingStatus' | 'label'>): boolean {
  return line.mappingStatus === 'UNMAPPED' || UNMAPPED_STOCK_LABELS.has(line.label)
}

export type StockPreviewResult = {
  lines: StockLinePreview[]
  willAwaitStock: boolean
  /**
   * SHELF: confirming now lands in Attente stock (short, and « Vente sans stock » does not allow this order).
   * False when stock is enough, or when every short line may sell without stock.
   */
  confirmAwaitsStock?: boolean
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
  /** PARCEL_ONLY → show packed bags, not shelf qty. */
  reservationMode?: 'SHELF' | 'PARCEL_ONLY'
  /** « Confirmer sans colis prêt » (PARCEL_ONLY): OFF = Confirmer is blocked when a bag is missing. */
  allowConfirmWithoutParcel?: boolean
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
  addShippingToFreeChannelOrders?: boolean
  /** Parcel mode: allow « Confirmer » without a ready parcel (default OFF = strict). */
  allowConfirmWithoutParcel?: boolean
  /** Block out-of-stock orders before confirmation (default OFF). */
  blockOrdersWithoutStockBeforeConfirm?: boolean
  sellWithoutStockMode?: 'NEVER' | 'ALWAYS' | 'FOLLOW_SHOPIFY'
  warehouseSelectionMode: WarehouseSelectionMode
  allowSplitShipment: boolean
  wmsEnabled?: boolean
  wmsPackVerify?: boolean
  wmsWavePicking?: boolean
  wmsIssueRule?: 'FIFO' | 'FEFO'
  wmsFefo?: boolean
  /** SHELF = classic; PARCEL_ONLY = reserve ready parcels only. */
  reservationMode?: 'SHELF' | 'PARCEL_ONLY'
  reservationModeJob?: ReservationModeJob | null
  /** Call-centre → warehouse handoff timing. */
  warehouseReleaseMode?: 'AUTO_ON_CONFIRM' | 'BATCH_SCHEDULE' | 'MANUAL'
  /** Africa/Tunis HH:mm slots when mode is BATCH_SCHEDULE. */
  warehouseReleaseTimes?: string[]
  defaultWarehouse: { id: string; name: string } | null
  lastSourceSwitchAt: string | null
  lastSourceSwitchByUserId: string | null
  lastSourceSwitchFrom: string | null
  lastSourceSwitchTo: string | null
  stockMutationsLocked: boolean
  stockMutationsLockReason: string | null
  bundleComponentHasFreeColumn?: boolean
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
  /** Utiliser l’adresse entrepôt comme expéditeur étiquette. */
  useAsSender?: boolean
  stockUnits?: number
  kind?: 'INTERNAL' | 'WAREHOUSE' | 'EXTERNAL_FULFILLMENT'
  fulfillmentProvider?: string | null
  fulfillmentOrgName?: string | null
  /** Provider warehouse in fulfillment mode: read-only, never offered for our operations. */
  providerManaged?: boolean
}

export type ReservationMode = 'SHELF' | 'PARCEL_ONLY'

export type ReservationModeJob = {
  id: string
  to: ReservationMode
  status: 'PENDING' | 'RUNNING' | 'DONE' | 'FAILED'
  done: number
  total: number
  error: string | null
  startedAt: string
  finishedAt: string | null
}

export type ReservationModePreview = {
  from: ReservationMode
  to: ReservationMode
  missingTemplates: Array<{ variantId: string; title: string; sku: string | null; isBundle: boolean }>
  shelfReservedOrders: number
  parcelReservedOrders: number
  openPickTasks: number
  canApply: boolean
  blockers: string[]
  shelfOrdersFate: string
  pickTasksFate: string
  missingTemplatesFate: string
}

export function fetchInventorySettings(token: string) {
  return apiFetch<InventorySettings>('/inventory/settings', { token })
}

export function previewReservationMode(token: string, to: ReservationMode) {
  return apiFetch<ReservationModePreview>(
    `/inventory/settings/reservation-mode/preview?to=${encodeURIComponent(to)}`,
    { token },
  )
}

export function switchReservationMode(token: string, to: ReservationMode) {
  return apiFetch<{ settings: InventorySettings; preview: ReservationModePreview; job: ReservationModeJob }>(
    '/inventory/settings/reservation-mode',
    { method: 'POST', token, body: JSON.stringify({ to }) },
  )
}

export type WmsDisablePreview = {
  nothingToDo: boolean
  warehouses: Array<{
    id: string
    name: string
    units: number
    locations: Array<{ id: string; code: string; variants: number; units: number }>
  }>
  totals: { locations: number; variants: number; units: number }
  openPutawayTasks: number
  openPickTasks: number
  openPickWaves: number
}

export type WmsDisableResult = {
  moved: { locations: number; variants: number; units: number }
  closedPutawayTasks: number
  closedPickTasks: number
  closedPickWaves: number
  settings: InventorySettings
}

/** « Emplacements » ON → OFF: what the switch-off would regroup and close (read-only). */
export function previewWmsDisable(token: string) {
  return apiFetch<WmsDisablePreview>('/inventory/settings/wms/disable-preview', { token })
}

/** Regroups every bin on STOCK-GENERAL, closes the open putaway / pick tasks and turns locations off — one transaction. */
export function applyWmsDisable(token: string) {
  return apiFetch<WmsDisableResult>('/inventory/settings/wms/disable', { method: 'POST', token, body: '{}' })
}

export function fetchReservationModeJob(token: string) {
  return apiFetch<{ job: ReservationModeJob | null }>('/inventory/settings/reservation-mode/job', { token })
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
    addShippingToFreeChannelOrders: boolean
    allowConfirmWithoutParcel: boolean
    blockOrdersWithoutStockBeforeConfirm: boolean
    sellWithoutStockMode?: 'NEVER' | 'ALWAYS' | 'FOLLOW_SHOPIFY'
    wmsEnabled: boolean
    wmsPackVerify: boolean
    wmsWavePicking: boolean
    wmsIssueRule: 'FIFO' | 'FEFO'
    warehouseReleaseMode: 'AUTO_ON_CONFIRM' | 'BATCH_SCHEDULE' | 'MANUAL'
    warehouseReleaseTimes: string[]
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

export type PreparePreviewShortage = {
  variantId: string
  title: string
  sku: string | null
  need: number
  available: number
}

export type PreparePreviewOrderRow = {
  orderId: string
  externalNumber: string | null
  assignedWarehouseId: string | null
  assignedWarehouseName: string | null
  effectiveWarehouseId: string | null
  stockOk: boolean
  reason: string | null
  shortages?: PreparePreviewShortage[]
  /** Sent to / prepared by a fulfillment provider, not by us. */
  shipperRouted: boolean
  fulfillmentProvider?: string | null
  /** No governorate on the order: no delivery fee, carriers may refuse it. */
  missingGovernorate?: boolean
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

/** ADJUST des manques (OWNER/TENANT_ADMIN) avant envoi en préparation. */
export function forcePrepareStock(
  token: string,
  body: { orderIds: string[]; warehouseId: string; reason: string },
) {
  return apiFetch<{ adjusted: Array<{ orderId: string; variantId: string; qty: number }> }>(
    '/inventory/orders/prepare-force-stock',
    {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    },
  )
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

function productsQueryString(params?: {
  q?: string
  lowStock?: boolean
  outOfStock?: boolean
  unmapped?: boolean
  missingSku?: boolean
  connectionId?: string
  boutiqueId?: string
  status?: 'ACTIVE' | 'ARCHIVED' | 'ALL' | 'DRAFT'
  categoryId?: string
  page?: number
  pageSize?: number
}) {
  const q = new URLSearchParams()
  if (params?.q) q.set('q', params.q)
  if (params?.lowStock) q.set('lowStock', '1')
  if (params?.outOfStock) q.set('outOfStock', '1')
  if (params?.unmapped) q.set('unmapped', '1')
  if (params?.missingSku) q.set('missingSku', '1')
  if (params?.connectionId) q.set('connectionId', params.connectionId)
  if (params?.boutiqueId) q.set('boutiqueId', params.boutiqueId)
  if (params?.status) q.set('status', params.status)
  if (params?.categoryId) q.set('categoryId', params.categoryId)
  if (params?.page) q.set('page', String(params.page))
  if (params?.pageSize) q.set('pageSize', String(params.pageSize))
  return q.toString()
}

export function fetchProducts(
  token: string,
  params?: {
    q?: string
    lowStock?: boolean
    outOfStock?: boolean
    unmapped?: boolean
    connectionId?: string
    boutiqueId?: string
    status?: 'ACTIVE' | 'ARCHIVED' | 'ALL' | 'DRAFT'
    categoryId?: string
    page?: number
    pageSize?: number
  },
) {
  const s = productsQueryString(params)
  return apiFetch<{
    items: ProductListItem[]
    total: number
    page: number
    pageSize: number
    pageCount: number
  }>(`/inventory/products${s ? `?${s}` : ''}`, { token })
}

/** Catalogue index: list + KPI stats in one request. */
export function fetchProductsPage(
  token: string,
  params?: Parameters<typeof fetchProducts>[1],
) {
  const s = productsQueryString(params)
  return apiFetch<{
    items: ProductListItem[]
    total: number
    page: number
    pageSize: number
    pageCount: number
    stats: ProductStats
  }>(`/inventory/products/page${s ? `?${s}` : ''}`, { token })
}

/** Sidebar badge: one COUNT, no catalogue stats. */
export function fetchUnmappedCount(token: string) {
  return apiFetch<{ unmapped: number }>('/inventory/products/unmapped-count', { token })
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

export function patchBrandListing(
  token: string,
  listingId: string,
  body: {
    title?: string
    price?: number
    compareAtPrice?: number | null
    active?: boolean
  },
) {
  return apiFetch<BrandSaleRow>(`/inventory/brand-listings/${listingId}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function patchProduct(
  token: string,
  id: string,
  body: {
    sellWithoutStock?: boolean
    sellWithoutStockOverride?: 'INHERIT' | 'YES' | 'NO'
    status?: 'ACTIVE' | 'ARCHIVED'
    title?: string
    description?: string | null
    categoryId?: string | null
    /** « Produits suggérés » (cross-sell in « + Ajouter »): 3 products at most. */
    suggestedProductIds?: string[]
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

export function fetchRecentReceipts(token: string, warehouseId?: string) {
  const q = warehouseId ? `?warehouseId=${encodeURIComponent(warehouseId)}` : ''
  return apiFetch<TenantMovementsResult>(`/inventory/receive/recent${q}`, { token })
}

export function receiveStock(
  token: string,
  body: {
    lines: Array<{ variantId: string; qty: number; unitCost?: number | null; locationId?: string | null }>
    reason?: string
    warehouseId?: string
  },
) {
  return apiFetch<{ ok: boolean; elapsedMs?: number }>('/inventory/receive', {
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

export const STOCK_COUNT_MOTIVES = ['inventory', 'breakage', 'loss', 'correction'] as const
export type StockCountMotive = (typeof STOCK_COUNT_MOTIVES)[number]

export type StockCountSheet = {
  warehouse: { id: string; name: string }
  variant: { id: string; sku: string | null; title: string }
  locations: Array<{ locationId: string; code: string; onHand: number; qualityControl: number; damaged: number }>
  bags: Array<{ templateId: string; name: string; size: number; parcels: number; reserved: number; labelsToRemove: number }>
  /** Units the count never touches: scanned bags waiting for the carrier, units held by packers. */
  outOfCount: { staging: number; withPacker: number }
}

export function fetchStockCountSheet(token: string, warehouseId: string, variantId: string) {
  const p = new URLSearchParams({ warehouseId, variantId })
  return apiFetch<StockCountSheet>(`/inventory/stock/count-sheet?${p}`, { token })
}

export function applyStockCount(
  token: string,
  body: {
    warehouseId: string
    variantId: string
    locations?: Array<{ locationId: string; counted: number }>
    bags?: Array<{ templateId: string; counted: number }>
    motive: StockCountMotive
  },
) {
  return apiFetch<{ changes: Array<{ kind: 'location' | 'bags'; ref: string; before: number; after: number }> }>(
    '/inventory/stock/count',
    { method: 'POST', token, body: JSON.stringify(body) },
  )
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
  components: Array<{ componentVariantId: string; qty: number; free?: boolean }>,
  applyToOpenOrders?: boolean,
) {
  return apiFetch(`/inventory/variants/${bundleVariantId}/bundle`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ components, applyToOpenOrders }),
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
  /** Null for a quantity offer: offers have no stock. */
  available: number | null
  byWarehouse?: Array<{
    warehouseId: string
    warehouseName: string
    onHand: number
    reserved: number
    available: number
  }>
  exactMatch?: boolean
  isBundle?: boolean
  /** Quantity offer ("2 pièces"): no stock of its own, availability derived from its base. */
  isQuantityOffer?: boolean
  /** Pack ×N formats (N ≥ 2) of this item, from its quantity offers. */
  packOptions?: number[]
  /** Handout picker only: shelf stock a worker can really be handed in the searched warehouse. */
  shelfStock?: number
  /** Handout picker only: pack format sizes of the product (always includes 1). */
  formats?: number[]
  /** « Offre ×N de <produit> » pointer of a quantity offer. */
  offer?: { baseVariantId: string; qty: number; baseProductId: string; baseProductTitle: string } | null
  product: { id: string; title: string; imageUrl: string | null }
}

// ——— Quantity offers ("1 pièce / 2 pièces / 3 pièces" = variants of ONE physical item) ———

export type QuantityOfferWarehouseFact = {
  warehouseId: string
  warehouseName: string
  sellable: number
  reserved: number
}

export type QuantityOfferVariant = {
  id: string
  title: string
  sku: string | null
  isPack: boolean
  isQuantityOffer: boolean
  baseVariantId: string | null
  qty: number | null
  sellable: number
  warehouses: QuantityOfferWarehouseFact[]
}

export type QuantityOffersOverview = {
  productId: string
  productTitle: string
  parcelOnly: boolean
  maxQuantity: number
  variants: QuantityOfferVariant[]
  /** Bases living in another product (SKU rule « BASE-x2 »). */
  externalBases?: Array<{ id: string; title: string; sku: string | null; productId: string; productTitle: string }>
  proposal: {
    detected: boolean
    items: Array<{
      variantId: string
      qty: number | null
      baseVariantId: string | null
      role: 'base' | 'offer' | 'unknown'
    }>
  }
  /** Open orders using these variants: they block a conversion (their reservation uses the old catalog). */
  openOrders: Array<{ id: string; externalNumber: string | null; status: string }>
}

export type ApplyQuantityOffersBody = {
  offers: Array<{ variantId: string; baseVariantId: string; qty: number }>
  /** Move the offers' existing sellable stock into their base (explicit confirmation only). */
  mergeStock?: boolean
  /** 10 × "2 pièces" become 20 base units (default) — false adds the figures as they are. */
  multiplyByQuantity?: boolean
}

export function fetchQuantityOffers(token: string, productId: string) {
  return apiFetch<QuantityOffersOverview>(`/inventory/products/${productId}/quantity-offers`, { token })
}

export function applyQuantityOffers(token: string, productId: string, body: ApplyQuantityOffersBody) {
  return apiFetch<{
    applied: Array<{ variantId: string; baseVariantId: string; qty: number }>
    merged: Array<{ variantId: string; baseVariantId: string; units: number; baseUnitsAdded: number }>
  }>(`/inventory/products/${productId}/quantity-offers`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function removeQuantityOffer(token: string, variantId: string) {
  return apiFetch<{ ok: true }>(`/inventory/variants/${variantId}/quantity-offer`, {
    method: 'DELETE',
    token,
  })
}

// ——— Offres de quantité: candidates from the SKU rules, reviewed in bulk ———

export type OfferCandidateSource = 'sku-suffix' | 'sku-name' | 'sku-price'
export type OfferCandidateReason = 'price-off' | 'base-guess' | 'base-ambiguous'

export type OfferCandidateItem = {
  variantId: string
  variantTitle: string
  sku: string | null
  price: number | null
  baseVariantId: string
  baseTitle: string
  baseSku: string | null
  baseProductId: string
  baseProductTitle: string
  n: number
  source: OfferCandidateSource
  status: 'ready' | 'review'
  reason: OfferCandidateReason | null
  ratio: number | null
  /** Sellable units on the offer variant: merged into the base on confirmation. */
  offerUnits: number
  /** Open orders use this variant: it cannot be converted yet. */
  blocked: boolean
}

export type OfferCandidateRow = {
  productId: string
  productTitle: string
  imageUrl: string | null
  status: 'ready' | 'review'
  items: OfferCandidateItem[]
  baseOptions: Array<{ id: string; title: string; sku: string | null }>
}

export type ChannelCandidateItem = {
  mappingId: string
  connectionName: string
  channelTitle: string
  channelPrice: number | null
  baseMappingId: string
  baseTitle: string
  basePrice: number | null
  n: number
  source: OfferCandidateSource
  status: 'ready' | 'review'
  reason: OfferCandidateReason | null
  ratio: number | null
  /** Open orders already hold stock for this shop variant: the multiplier waits. */
  blocked: boolean
}

/** Shop variants that collapsed into ONE ERP item (same SKU): a multiplier (units per item) per shop variant. */
export type ChannelCandidateRow = {
  variantId: string
  productId: string
  productTitle: string
  variantTitle: string
  sku: string | null
  imageUrl: string | null
  status: 'ready' | 'review'
  items: ChannelCandidateItem[]
}

export type ChannelCandidates = {
  rows: ChannelCandidateRow[]
  ready: number
  review: number
  ignored: number
  /** Shop variants whose title/price are not stored yet (the next catalog sync fills them). */
  awaitingSync: number
}

export type OfferCandidates = {
  items: OfferCandidateRow[]
  channel: ChannelCandidates
  ready: number
  review: number
  ignored: number
}

export type ConfirmChannelUnitsResult = {
  converted: Array<{ mappingId: string; n: number; ordersRewritten: number }>
  failed: Array<{
    mappingId: string
    title: string
    reason: string
    reasonCode?: string | null
    reasonParams?: Record<string, string | number> | null
  }>
}

export type ConfirmOfferCandidatesResult = {
  converted: Array<{ productId: string; offers: number; mergedUnits: number }>
  failed: Array<{
    productId: string
    productTitle: string
    reason: string
    reasonCode?: string | null
    reasonParams?: Record<string, string | number> | null
  }>
  mergeSkipped: boolean
}

export function fetchOfferCandidates(token: string) {
  return apiFetch<OfferCandidates>('/inventory/quantity-offers/candidates', { token })
}

export function fetchOfferCandidateCount(token: string) {
  return apiFetch<{
    total: number
    ready: number
    review: number
    ignored: number
    existing: number
    productIds: string[]
  }>('/inventory/quantity-offers/candidates/count', { token })
}

export function confirmOfferCandidates(
  token: string,
  rows: Array<{ productId: string; offers: Array<{ variantId: string; baseVariantId: string; n: number }> }>,
) {
  return apiFetch<ConfirmOfferCandidatesResult>('/inventory/quantity-offers/candidates/confirm', {
    method: 'POST',
    token,
    body: JSON.stringify({ rows }),
  })
}

export function confirmChannelUnits(token: string, rows: Array<{ mappingId: string; n: number }>) {
  return apiFetch<ConfirmChannelUnitsResult>('/inventory/quantity-offers/candidates/channel/confirm', {
    method: 'POST',
    token,
    body: JSON.stringify({ rows }),
  })
}

export function ignoreChannelUnits(token: string, mappingIds: string[]) {
  return apiFetch<{ ignored: number }>('/inventory/quantity-offers/candidates/channel/ignore', {
    method: 'POST',
    token,
    body: JSON.stringify({ mappingIds }),
  })
}

export function ignoreOfferCandidates(token: string, variantIds: string[]) {
  return apiFetch<{ ignored: number }>('/inventory/quantity-offers/candidates/ignore', {
    method: 'POST',
    token,
    body: JSON.stringify({ variantIds }),
  })
}

export function resetIgnoredOfferCandidates(token: string) {
  return apiFetch<{ restored: number }>('/inventory/quantity-offers/candidates/reset-ignored', { method: 'POST', token })
}

// ——— Conflits SKU (same SKU on several physical items that are not a consistent quantity offer) ———

export type SkuConflictChannel = {
  connectionId: string
  connectionName: string
  provider: string
  externalVariantId: string
  canPushSku: boolean
}

export type SkuConflictVariant = {
  variantId: string
  productId: string
  productTitle: string
  variantTitle: string
  sku: string
  price: number | null
  imageUrl: string | null
  onHand: number
  available: number
  channels: SkuConflictChannel[]
}

export type SkuConflict = {
  key: string
  sku: string
  kind: 'cross-product' | 'inconsistent'
  variants: SkuConflictVariant[]
}

export function fetchSkuConflicts(token: string) {
  return apiFetch<{ total: number; rows: SkuConflict[] }>('/inventory/sku-conflicts', { token })
}

export function fetchSkuConflictCount(token: string) {
  return apiFetch<{ total: number }>('/inventory/sku-conflicts/count', { token })
}

export function resolveSkuConflictSame(
  token: string,
  body: {
    offers: Array<{ variantId: string; baseVariantId: string; qty: number }>
    mergeStock?: boolean
    multiplyByQuantity?: boolean
  },
) {
  return apiFetch<{ converted: number }>('/inventory/sku-conflicts/same', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function resolveSkuConflictDifferent(
  token: string,
  body: { items: Array<{ variantId: string; sku: string }>; pushToChannel?: boolean },
) {
  return apiFetch<{
    updated: number
    pushed: number
    pushFailed: Array<{ variantId: string; connectionName: string; message: string }>
  }>('/inventory/sku-conflicts/different', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

/** `stockable`: stock screens (receiving, counts, dotations, pack components) never list quantity offers. */
export function searchVariants(
  token: string,
  q: string,
  warehouseId?: string,
  opts?: { stockable?: boolean; signal?: AbortSignal },
) {
  const params = new URLSearchParams({ q })
  if (warehouseId) params.set('warehouseId', warehouseId)
  if (opts?.stockable) params.set('stockable', '1')
  return apiFetch<VariantSearchHit[]>(`/inventory/variants/search?${params}`, {
    token,
    signal: opts?.signal,
  })
}

export function linkMapping(token: string, mappingId: string, variantId: string) {
  return apiFetch(`/inventory/mappings/${mappingId}/link`, {
    method: 'POST',
    token,
    body: JSON.stringify({ variantId }),
  })
}

export type MovementDisplayKind =
  | 'RECEIVE_SUPPLIER'
  | 'SHIP_SALE'
  | 'INTERNAL_RELEASE'
  | 'RETURN_CUSTOMER'
  | 'INTERNAL_RETURN'
  | 'HANDOUT_OUT'
  | 'HANDOUT_RETURN'
  | 'PREPACK'
  | 'ADJUST'
  | 'DAMAGE_LOSS'
  | 'INTERNAL_TRANSFER'
  | 'ORDER_RESERVATION'
  | 'ORDER_RELEASE'
  | 'OTHER'

export type MovementLocationRef = {
  id: string
  code: string
  label: string
  heldByUserId: string | null
  heldByFirstName?: string | null
  kind?: 'preparer' | 'prepack' | 'staging' | 'warehouse' | 'bin'
}

export type InventoryMovementRow = {
  id: string
  type: string
  qty: number
  reason: string | null
  reasonCode?: string | null
  reasonParams?: Record<string, string | number> | null
  createdAt: string
  orderId?: string | null
  orderRef?: string | null
  actorUserId?: string | null
  actorName?: string | null
  /** @deprecated Wrong backward approx removed — always null until balanceAfter lands. */
  stockAfter?: number | null
  balanceAfter?: number | null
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
  /** Of Physique: units inside ready bags (Colis prêts). */
  inBags?: number
  /** Of Physique: packed, awaiting carrier send (En expédition). */
  inExpedition?: number
  /** Units with a packer (open dotation): not in Physique, not disponible until the dotation is closed. */
  withPacker?: number
  /** Of Réservé: units of ready bags reserved by orders. */
  reservedBags?: number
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
  negativeStock?: boolean
  /** Commercial kit — available = kits possibles. */
  isBundle?: boolean
  kitComponentCount?: number
  kitLimiting?: { variantId: string; title: string; available: number; qty: number } | null
  /** Kits that consume this physical variant. */
  usedInKits?: Array<{ variantId: string; productTitle: string; variantTitle: string; qty: number }>
  brands?: Array<{ id: string; name: string; logo: string | null; color?: string | null }>
  byWarehouse?: WarehouseStockBreakdown[]
}

export type StockKitRow = {
  variantId: string
  productId: string
  productTitle: string
  variantTitle: string
  sku: string | null
  kitsPossible: number
  kitComponents: Array<{ variantId: string; qty: number; title: string | null }>
  kitLimiting: { variantId: string; title: string; available: number; qty: number } | null
}

export type StockInventoryStats = {
  unitsOnHand: number
  stockValue: number | null
  stockValueMissingCosts?: boolean
  lowStock: number
  outOfStock: number
  awaitingStockOrders: number
  inStock?: number
  trackedProducts?: number
  untracked?: number
  kits?: number
  kitsPossible?: number
}

export function fetchStockVariants(
  token: string,
  params?: {
    q?: string
    stock?: 'all' | 'in' | 'low' | 'out'
    connectionId?: string
    boutiqueId?: string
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
  if (params?.boutiqueId) q.set('boutiqueId', params.boutiqueId)
  if (params?.warehouseId) q.set('warehouseId', params.warehouseId)
  if (params?.sort) q.set('sort', params.sort)
  if (params?.page) q.set('page', String(params.page))
  if (params?.pageSize) q.set('pageSize', String(params.pageSize))
  if (params?.includeNonPhysical) q.set('includeNonPhysical', '1')
  const qs = q.toString()
  return apiFetch<{
    items: StockVariantRow[]
    kits?: StockKitRow[]
    total: number
    page: number
    pageSize: number
  }>(`/inventory/stock/variants${qs ? `?${qs}` : ''}`, { token })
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
  displayKind?: MovementDisplayKind
  scopeQty?: number
  locationFrom?: MovementLocationRef | null
  locationTo?: MovementLocationRef | null
  handoutId?: string | null
  handoutRef?: string | null
  handoutWorkerName?: string | null
}

export type TenantMovementsResult = {
  items: TenantMovementRow[]
  total: number
  page: number
  pageSize: number
  balanceAfterAvailable?: boolean
  summary?: { inbound: number; outbound: number; adjustments: number }
}

export function fetchTenantMovements(
  token: string,
  params?: {
    type?: string
    kinds?: string[]
    q?: string
    from?: string
    to?: string
    actorUserId?: string
    warehouseId?: string
    categoryId?: string
    variantId?: string
    handoutId?: string
    page?: number
    pageSize?: number
  },
) {
  const q = new URLSearchParams()
  if (params?.type) q.set('type', params.type)
  if (params?.kinds?.length) q.set('kinds', params.kinds.join(','))
  if (params?.q) q.set('q', params.q)
  if (params?.from) q.set('from', params.from)
  if (params?.to) q.set('to', params.to)
  if (params?.actorUserId) q.set('actorUserId', params.actorUserId)
  if (params?.warehouseId) q.set('warehouseId', params.warehouseId)
  if (params?.categoryId) q.set('categoryId', params.categoryId)
  if (params?.variantId) q.set('variantId', params.variantId)
  if (params?.handoutId) q.set('handoutId', params.handoutId)
  if (params?.page) q.set('page', String(params.page))
  if (params?.pageSize) q.set('pageSize', String(params.pageSize))
  const qs = q.toString()
  return apiFetch<TenantMovementsResult>(`/inventory/movements${qs ? `?${qs}` : ''}`, { token })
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

// ─── Catégories produits (Produits → Catégories) ────────────────────────────

export type CategoryRow = {
  id: string
  name: string
  parentId: string | null
  parentName: string | null
  imageUrl: string | null
  archivedAt: string | null
  productsCount: number
  createdAt: string
  updatedAt: string
}

export function fetchCategories(token: string) {
  return apiFetch<CategoryRow[]>('/inventory/categories', { token })
}

export function createCategory(
  token: string,
  body: { name: string; parentId?: string | null; imageUrl?: string | null },
) {
  return apiFetch<CategoryRow>('/inventory/categories', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function updateCategory(
  token: string,
  id: string,
  body: { name?: string; parentId?: string | null; imageUrl?: string | null },
) {
  return apiFetch<CategoryRow>(`/inventory/categories/${id}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function archiveCategory(token: string, id: string) {
  return apiFetch<CategoryRow>(`/inventory/categories/${id}/archive`, { method: 'POST', token })
}

export function restoreCategory(token: string, id: string) {
  return apiFetch<CategoryRow>(`/inventory/categories/${id}/restore`, { method: 'POST', token })
}

export function assignCategory(token: string, productIds: string[], categoryId: string | null) {
  return apiFetch<{ updated: number }>('/inventory/categories/assign', {
    method: 'POST',
    token,
    body: JSON.stringify({ productIds, categoryId }),
  })
}

export function importCategoriesFromShopify(token: string) {
  return apiFetch<{
    perConnection: Array<{ connectionId: string; name: string; created: number; existing: number }>
    totalCreated: number
    totalExisting: number
  }>('/inventory/categories/import-shopify', { method: 'POST', token })
}

// ─── Création / import / export catalogue ────────────────────────────────────

export type CreateProductVariantInput = {
  title: string
  sku: string
  barcode?: string
  price?: number
  cost?: number
  stock?: Array<{ warehouseId: string; qty: number }>
}

export type CreateProductInput = {
  title: string
  description?: string
  imageUrl?: string
  categoryId?: string | null
  variants: CreateProductVariantInput[]
}

export function createProduct(token: string, input: CreateProductInput) {
  return apiFetch<{ id: string }>('/inventory/products', {
    method: 'POST',
    token,
    body: JSON.stringify(input),
  })
}

export type ImportProductRow = {
  title?: string
  variant?: string
  sku?: string
  barcode?: string
  price?: number | string
  cost?: number | string
  category?: string
  stock?: number | string
}

export type ImportProductsReport = {
  total: number
  created: number
  updated: number
  errors: Array<{ line: number; reason: string; reasonCode?: string; reasonParams?: Record<string, string | number> }>
}

export function importProductsCatalog(token: string, rows: ImportProductRow[]) {
  return apiFetch<ImportProductsReport>('/inventory/products/import', {
    method: 'POST',
    token,
    body: JSON.stringify({ rows }),
  })
}

export function exportProductsCatalog(token: string) {
  return apiFetch<{ csv: string; count: number }>('/inventory/products/export', { token })
}

// ─── Synchronisation du stock (par connexion boutique) ───────────────────────

export type StockSyncRow = {
  connectionId: string
  name: string
  provider: string
  account: string | null
  connectionStatus: string
  enabled: boolean
  enabledAt: string | null
  direction: 'FROM_AFTERLEAD' | 'TO_AFTERLEAD'
  isMaster: boolean
  health: 'ok' | 'action_required' | 'pending' | 'disconnected'
  lastSyncAt: string | null
  lastWebhookAt: string | null
  lastError: string | null
  sourceMode: 'AFTER_LEAD' | 'CHANNEL'
  pushEnabled: boolean
  pushScopeState: 'ok' | 'needs_reconnect'
  locationMappings: Record<string, string>
  locations: Array<{ id: string; name: string }>
  lastPushAt: string | null
  pushError: string | null
  variantErrors: Array<{ variantId: string; message: string; at: string }>
}

export function fetchStockSync(token: string) {
  return apiFetch<StockSyncRow[]>('/inventory/stock-sync', { token })
}

export function setStockSyncEnabled(token: string, connectionId: string, enabled: boolean) {
  return apiFetch<StockSyncRow>(`/inventory/stock-sync/${connectionId}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ enabled }),
  })
}

/** Active / coupe l’envoi du stock After Lead → boutique. */
export function setStockPushEnabled(token: string, connectionId: string, enabled: boolean) {
  return apiFetch<StockSyncRow>(`/inventory/stock-sync/${connectionId}/push`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ enabled }),
  })
}

/** Associe emplacements boutique → emplacements After Lead. */
export function setStockPushLocations(
  token: string,
  connectionId: string,
  mappings: Record<string, string>,
) {
  return apiFetch<StockSyncRow>(`/inventory/stock-sync/${connectionId}/locations`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ mappings }),
  })
}

/** Reconcile immédiate : repousse toutes les quantités vers la boutique. */
export function pushStockNow(token: string, connectionId: string) {
  return apiFetch<{ pushed: number; skipped: number; errors: number; row: StockSyncRow }>(
    `/inventory/stock-sync/${connectionId}/push-now`,
    { method: 'POST', token },
  )
}

// ─── Synchronisation catalogue (vue d’ensemble par produit canal) ────────────

export type CatalogSyncRow = {
  key: string
  kind: 'mapping' | 'order_line'
  connectionId: string | null
  connectionName: string | null
  provider: string | null
  externalProductId: string | null
  externalVariantId: string | null
  title: string
  sku: string | null
  imageUrl: string | null
  status: 'linked' | 'unlinked' | 'failed'
  reason: string | null
  variantsCount: number
  linkedCount: number
  inventoryAvailable: number | null
  ordersCount: number
  mappingId: string | null
  productId: string | null
  linkedIsBundle?: boolean
}

export type CatalogSyncOverview = {
  rows: CatalogSyncRow[]
  kpi: { total: number; linked: number; unlinked: number; failed: number }
}

export function fetchCatalogSyncOverview(
  token: string,
  params?: { connectionId?: string; status?: string; q?: string },
) {
  const q = new URLSearchParams()
  if (params?.connectionId) q.set('connectionId', params.connectionId)
  if (params?.status) q.set('status', params.status)
  if (params?.q) q.set('q', params.q)
  const qs = q.toString()
  return apiFetch<CatalogSyncOverview>(`/inventory/catalog-sync/overview${qs ? `?${qs}` : ''}`, { token })
}

/* ——— WMS Phase 2 ——— */

export type WmsPickTaskLine = {
  id: string
  variantId: string
  locationId: string
  qtyExpected: number
  qtyPicked: number
  sortOrder: number
  oldestReceivedAt: string | null
  fifoHint: string | null
  showFifoHint: boolean
  shortReason: string | null
  variant: {
    id: string
    title: string
    /** Product name (+ variant unless « Default Title »). */
    displayTitle?: string
    sku: string | null
    barcode: string | null
  } | null
  location: { id: string; code: string; barcode: string | null } | null
}

export type WmsPickTask = {
  id: string
  warehouseId: string
  waveId?: string | null
  orderId: string | null
  status: string
  order?: { id: string; externalNumber: string | null; customerName: string } | null
  lines: WmsPickTaskLine[]
}

export function fetchWmsPickTasks(
  token: string,
  opts?: { warehouseId?: string; mine?: boolean },
) {
  const q = new URLSearchParams()
  if (opts?.warehouseId) q.set('warehouseId', opts.warehouseId)
  if (opts?.mine) q.set('mine', '1')
  const qs = q.toString()
  return apiFetch<WmsPickTask[]>(`/inventory/wms/pick/tasks${qs ? `?${qs}` : ''}`, { token })
}

export function fetchWmsPickTask(token: string, taskId: string) {
  return apiFetch<WmsPickTask>(`/inventory/wms/pick/tasks/${taskId}`, { token })
}

export function confirmWmsPickLine(
  token: string,
  taskId: string,
  lineId: string,
  qty: number,
) {
  return apiFetch(`/inventory/wms/pick/tasks/${taskId}/lines/${lineId}/confirm`, {
    method: 'POST',
    token,
    body: JSON.stringify({ qty }),
  })
}

export function shortWmsPickLine(
  token: string,
  taskId: string,
  lineId: string,
  reason?: string,
  resolution?: 'MARK_ONLY' | 'AWAIT_STOCK' | 'PARTIAL_SHIP',
) {
  return apiFetch(`/inventory/wms/pick/tasks/${taskId}/lines/${lineId}/short`, {
    method: 'POST',
    token,
    body: JSON.stringify({ reason, resolution }),
  })
}

export function fetchWmsWaveConsolidated(token: string, waveId: string) {
  return apiFetch<{
    wave: { id: string; status: string; warehouseId: string }
    lines: Array<{
      locationId: string
      variantId: string
      qtyExpected: number
      qtyPicked: number
      fifoHint: string | null
      location: { id: string; code: string; barcode: string | null } | null
      variant: {
        id: string
        title: string
        displayTitle?: string
        sku: string | null
        barcode: string | null
      } | null
      orderIds: string[]
    }>
  }>(`/inventory/wms/pick/waves/${waveId}/consolidated`, { token })
}

export function fetchWmsWaveSort(token: string, waveId: string, barcode: string) {
  const q = new URLSearchParams({ barcode })
  return apiFetch<{
    variant: { id: string; title: string; displayTitle?: string; sku: string | null; barcode: string | null }
    targets: Array<{
      taskId: string
      orderId: string | null
      binLabel: string
      customerName: string | null
      qtyStillNeeded: number
      qtyPicked: number
    }>
  }>(`/inventory/wms/pick/waves/${waveId}/sort?${q}`, { token })
}

export function createWmsPickTasks(
  token: string,
  body: { warehouseId: string; orderIds: string[] },
) {
  return apiFetch<WmsPickTask[]>('/inventory/wms/pick/tasks', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export type WmsPickBoardTask = {
  id: string
  status: string
  waveId: string | null
  createdAt: string
  order: { id: string; externalNumber: string | null; customerName: string } | null
  assignee: { id: string; name: string } | null
  done: number
  total: number
}

/** « Préparation & vagues » for one warehouse: all open tasks, orders without a task, pickers. */
export type WmsPickBoard = {
  tasks: WmsPickBoardTask[]
  ordersWithoutTask: Array<{ id: string; externalNumber: string | null; customerName: string; updatedAt: string }>
  pickers: Array<{ id: string; name: string }>
}

export function fetchWmsPickBoard(token: string, warehouseId: string) {
  return apiFetch<WmsPickBoard>(
    `/inventory/wms/pick/board?warehouseId=${encodeURIComponent(warehouseId)}`,
    { token },
  )
}

export function claimWmsPickTask(token: string, taskId: string) {
  return apiFetch<{ id: string; assignedUserId: string | null }>(
    `/inventory/wms/pick/tasks/${taskId}/claim`,
    { method: 'POST', token },
  )
}

export function assignWmsPickTask(token: string, taskId: string, userId: string | null) {
  return apiFetch<{ id: string; assignedUserId: string | null }>(
    `/inventory/wms/pick/tasks/${taskId}/assign`,
    { method: 'POST', token, body: JSON.stringify({ userId }) },
  )
}

export type WmsPutawayTask = {
  id: string
  warehouseId: string
  status: string
  sourceType?: string | null
  sourceRef?: string | null
  lines: Array<{
    id: string
    variantId: string
    qtyExpected: number
    qtyPutaway: number
    fromLocationId: string | null
    suggestedLocationId: string | null
    toLocationId: string | null
    variant?: { id: string; title: string; sku: string | null; barcode: string | null } | null
    fromLocation?: { id: string; code: string; barcode?: string | null } | null
    suggestedLocation?: { id: string; code: string; barcode?: string | null } | null
  }>
}

export function fetchWmsPutawayTasks(token: string, warehouseId?: string) {
  const q = warehouseId ? `?warehouseId=${encodeURIComponent(warehouseId)}` : ''
  return apiFetch<WmsPutawayTask[]>(`/inventory/wms/putaway${q}`, { token })
}

export function fetchWmsPutawayTask(token: string, taskId: string) {
  return apiFetch<WmsPutawayTask>(`/inventory/wms/putaway/${taskId}`, { token })
}

export function confirmWmsPutawayLine(
  token: string,
  taskId: string,
  lineId: string,
  qty: number,
  toLocationId?: string,
) {
  return apiFetch(`/inventory/wms/putaway/${taskId}/lines/${lineId}/confirm`, {
    method: 'POST',
    token,
    body: JSON.stringify({ qty, toLocationId }),
  })
}

/* ——— WMS Phase 3 : Colisage ——— */

export type WmsPackLine = {
  id: string
  variantId: string
  qtyExpected: number
  qtyScanned: number
  missingReason?: string | null
  variant: {
    id: string
    title: string
    sku: string | null
    barcode: string | null
    productTitle?: string | null
    imageUrl?: string | null
  } | null
}

export type WmsPackVerification = {
  id: string
  orderId: string
  status: 'OPEN' | 'PASSED' | 'FAILED' | 'CANCELLED'
  allDone: boolean
  order?: { id: string; externalNumber: string | null; customerName: string } | null
  lines: WmsPackLine[]
}

export type WmsPackScanResult = {
  ok: boolean
  code: string
  message: string
  messageCode?: string
  messageParams?: Record<string, string | number>
  pack: WmsPackVerification
  variant?: { id: string; title: string; sku: string | null; barcode: string | null }
}

export type WmsPackQueuePickState = 'NO_TASK' | 'TO_PICK' | 'PICKING' | 'PICKED'

/** « En préparation » order waiting at the pack station. */
export type WmsPackQueueRow = {
  id: string
  externalNumber: string | null
  customerName: string
  updatedAt: string
  units: number
  warehouse: { id: string; name: string } | null
  carrierAccount: { id: string; name: string } | null
  pickState: WmsPackQueuePickState
  picker: { id: string; name: string } | null
  packStatus: WmsPackVerification['status'] | null
  /** Matching pre-packed parcel (reserved for the order, or free in stock). */
  prepack: { status: 'RESERVED' | 'USED' | 'AVAILABLE'; code: string; name: string } | null
}

export function fetchWmsPackQueue(token: string, opts?: { warehouseId?: string | null }) {
  const q = opts?.warehouseId ? `?warehouseId=${encodeURIComponent(opts.warehouseId)}` : ''
  return apiFetch<{ items: WmsPackQueueRow[] }>(`/inventory/wms/pack/queue${q}`, { token })
}

export function startWmsPack(token: string, orderId: string) {
  return apiFetch<WmsPackVerification>(`/inventory/wms/pack/${orderId}/start`, {
    method: 'POST',
    token,
  })
}

export function fetchWmsPack(token: string, orderId: string) {
  return apiFetch<WmsPackVerification>(`/inventory/wms/pack/${orderId}`, { token })
}

export function scanWmsPack(token: string, orderId: string, code: string) {
  return apiFetch<WmsPackScanResult>(`/inventory/wms/pack/${orderId}/scan`, {
    method: 'POST',
    token,
    body: JSON.stringify({ code }),
  })
}

export function completeWmsPack(token: string, orderId: string) {
  return apiFetch<WmsPackVerification>(`/inventory/wms/pack/${orderId}/complete`, {
    method: 'POST',
    token,
  })
}

export function confirmWmsPackLine(token: string, orderId: string, lineId: string) {
  return apiFetch<WmsPackVerification>(`/inventory/wms/pack/${orderId}/lines/${lineId}/confirm`, {
    method: 'POST',
    token,
  })
}

export function markWmsPackMissing(
  token: string,
  orderId: string,
  lineId: string,
  reason: 'RUPTURE' | 'DAMAGED' | 'NOT_FOUND',
) {
  return apiFetch<WmsPackVerification>(
    `/inventory/wms/pack/${orderId}/lines/${lineId}/missing`,
    {
      method: 'POST',
      token,
      body: JSON.stringify({ reason }),
    },
  )
}

export function resetWmsPack(token: string, orderId: string) {
  return apiFetch<WmsPackVerification>(`/inventory/wms/pack/${orderId}/reset`, {
    method: 'POST',
    token,
  })
}

/* ——— WMS emplacements / barcodes / labels ——— */

export type WmsTreeLocation = {
  id: string
  code: string
  barcode: string | null
  pickable: boolean
  isDefault: boolean
  sortOrder: number
}

export type WmsTreeZone = {
  id: string
  type: string
  name: string
  locations: WmsTreeLocation[]
}

export function fetchWmsTree(token: string, warehouseId: string) {
  return apiFetch<{
    warehouse: { id: string; name: string }
    zones: WmsTreeZone[]
  }>(`/inventory/wms/warehouses/${warehouseId}/tree`, { token })
}

export function fetchWmsLocationStock(token: string, locationId: string) {
  return apiFetch<{
    location: { id: string; code: string }
    levels: Array<{
      id: string
      onHand: number
      reserved: number
      variant: { id: string; title: string; sku: string | null; barcode: string | null }
    }>
  }>(`/inventory/wms/locations/${locationId}/stock`, { token })
}

export function bulkCreateWmsLocations(
  token: string,
  body: {
    warehouseId: string
    zoneType?: string
    aisle: string
    rackFrom: number
    rackTo: number
    levelFrom: number
    levelTo: number
    bin?: string | null
    pickable?: boolean
  },
) {
  return apiFetch<{ created: number; codes: string[] }>('/inventory/wms/locations/bulk', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function wmsMoveStock(
  token: string,
  body: { fromLocationId: string; toLocationId: string; variantId: string; qty: number },
) {
  return apiFetch<{ ok: true; from: string; to: string; qty: number }>('/inventory/wms/move', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

/** `stockable`: stock screens (move, count) never resolve a quantity offer; POS keeps resolving it. */
export function resolveWmsBarcode(token: string, q: string, opts?: { stockable?: boolean }) {
  return apiFetch<{
    variant: { id: string; title: string; sku: string | null; barcode: string | null; productId: string } | null
  }>(`/inventory/wms/resolve-barcode?q=${encodeURIComponent(q)}${opts?.stockable ? '&stockable=1' : ''}`, { token })
}

export function fetchWmsVariantBarcodes(token: string, variantId: string) {
  return apiFetch<{
    variant: { id: string; barcode: string | null; sku: string | null; title: string }
    aliases: Array<{ id: string; value: string; kind: string }>
  }>(`/inventory/wms/variants/${variantId}/barcodes`, { token })
}

export function upsertWmsBarcode(
  token: string,
  variantId: string,
  body: { value?: string; kind?: 'EAN' | 'INTERNAL' | 'ALIAS'; ensureInternal?: boolean },
) {
  return apiFetch(`/inventory/wms/variants/${variantId}/barcode`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

async function wmsLabelPdf(
  token: string,
  path: string,
  body: Record<string, unknown>,
): Promise<Blob> {
  const { getApiFetchBase } = await import('@/lib/api-base')
  const base = getApiFetchBase()
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const { pdfResponseError } = await import('@/lib/pdf-response')
    throw await pdfResponseError(res)
  }
  return res.blob()
}

export function printWmsLocationLabels(
  token: string,
  locationIds: string[],
  format: '50x30' | '50x25' | '100x50' | 'A4' = '50x30',
) {
  return wmsLabelPdf(token, '/inventory/wms/labels/locations', { locationIds, format })
}

export function printWmsProductLabels(
  token: string,
  variantIds: string[],
  format: '50x30' | '100x150' = '50x30',
) {
  return wmsLabelPdf(token, '/inventory/wms/labels/products', { variantIds, format })
}

/** Warehouses the signed-in user may work in (`all` = no restriction). */
export type WmsWarehouseScope = {
  all: boolean
  reason: 'admin' | 'manager' | 'unassigned' | 'assigned'
  warehouseIds: string[]
}

export function fetchMyWmsWarehouses(token: string) {
  return apiFetch<WmsWarehouseScope>('/inventory/wms/my-warehouses', { token })
}

export type WmsUnassignedStaff = {
  userId: string
  email: string
  name: string | null
  role: string
}

export function fetchWmsUnassignedStaff(token: string) {
  return apiFetch<{ items: WmsUnassignedStaff[] }>('/inventory/wms/staff-unassigned', { token })
}

export function fetchWmsStaff(token: string, userId: string) {
  return apiFetch<{
    items: Array<{
      id: string
      warehouseId: string
      warehouse: { id: string; name: string; code: string | null }
    }>
  }>(`/inventory/wms/staff/${userId}`, { token })
}

export function setWmsStaff(token: string, userId: string, warehouseIds: string[]) {
  return apiFetch<{
    items: Array<{
      id: string
      warehouseId: string
      warehouse: { id: string; name: string; code: string | null }
    }>
  }>(`/inventory/wms/staff/${userId}`, {
    method: 'POST',
    token,
    body: JSON.stringify({ warehouseIds }),
  })
}
