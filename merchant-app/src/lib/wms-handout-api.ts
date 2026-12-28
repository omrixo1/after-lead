import { apiFetch } from '@/lib/api'

export type HandoutVariant = {
  id: string
  sku: string | null
  barcode: string | null
  title: string
  imageUrl: string | null
  productId?: string
  productTitle?: string
  variantTitle?: string | null
}

export type HandoutTotals = {
  taken: number
  prepacked: number
  returnedGood: number
  returnedDamaged: number
  lost: number
  held: number
}

export type HandoutLine = {
  id: string
  variantId: string
  variant: HandoutVariant | null
  taken: number
  prepacked: number
  returnedGood: number
  returnedDamaged: number
  lost: number
  held: number
  /** Packer instruction « À emballer en »: null = none, 1 = unit, N = pack ×N. */
  packAs: number | null
  /** Manager's split by format: `bags` bags of `size` (1 = unit); `done` = parcels already declared. */
  plan: Array<{ size: number; bags: number; done: number }>
  /** Bags really declared by the packer per format (what the handout detail shows once closed). */
  declared?: Array<{ size: number; bags: number }>
}

export type HandoutDetail = {
  id: string
  status: 'OPEN' | 'CLOSED'
  warehouse: { id: string; name: string }
  worker: { userId: string; name: string }
  location: { id: string; code: string; barcode: string | null }
  shiftDate: string
  shift: 'morning' | 'afternoon'
  openedAt: string
  openedBy: string | null
  closedAt: string | null
  closedBy: string | null
  closeNote: string | null
  lines: HandoutLine[]
  totals: HandoutTotals
  batches: Array<{
    id: string
    kind: 'PACK' | 'UNPACK' | 'DAMAGED'
    parcels: number
    template: { id: string; code: string; name: string }
    createdAt: string
  }>
  damages: Array<{
    id: string
    variantId: string
    variant: HandoutVariant | null
    qty: number
    reasonCode: string | null
    note: string | null
    photoUrl: string | null
    createdAt: string
  }>
  /** Kit parcels to assemble from the handed-out components. */
  packPlanMixed?: Array<{
    templateId: string
    parcels: number
    done?: number
    name: string
    code: string | null
    lines: Array<{ variantId: string; qty: number; title: string }>
  }>
  code?: string
  movements?: HandoutMovementRow[]
  movementsTotal?: number
}

export type HandoutMovementRow = {
  id: string
  type: string
  qty: number
  createdAt: string
  displayKind?: string
  productTitle?: string
  variantTitle?: string | null
  sku?: string | null
  reason?: string | null
}

export type HandoutListItem = {
  id: string
  code?: string
  status: 'OPEN' | 'CLOSED'
  warehouse: { id: string; name: string }
  worker: { userId: string; name: string }
  location: string
  shiftDate: string
  shift: 'morning' | 'afternoon'
  openedAt: string
  closedAt: string | null
  products: number
  parcels: number
  totals: HandoutTotals
}

export type PackTemplate = {
  id: string
  code: string
  name: string
  active: boolean
  createdAt: string
  units: number
  /** Single-product bag: 1 = Unité, N = Pack ×N. Null for mixed bundles. */
  packQty: number | null
  lines: Array<{ variantId: string; qty: number; variant: HandoutVariant | null }>
  stock: {
    parcels: number
    reserved: number
    free: number
    byWarehouse: Array<{ warehouseId: string; qtyParcels: number; qtyReserved: number; free: number }>
  }
}

export type MineTemplate = PackTemplate & { maxParcels: number }

export type PrepackStockItem = {
  warehouse: { id: string; name: string }
  parcels: number
  reserved: number
  free: number
  /** Bags put back after a cancel that still carry the old order's label. */
  labelsToRemove?: number
  template: PackTemplate
}

export type PrepackStock = {
  items: PrepackStockItem[]
  /** Sizes (Unité, ×2, ×3, …) each listed product offers: the table's columns. */
  formatSizes?: Array<{ variantId: string; sizes: number[] }>
  unitsByVariant: Array<{ variantId: string; qty: number }>
}

export type OrderPrepack = {
  status: 'RESERVED' | 'USED' | 'AVAILABLE'
  /** Internal bag-format code: never displayed. */
  code?: string
  name: string
  /** Units per bag of the format: 1 = Unité, N = Pack ×N, null = mixed bag. */
  packQty?: number | null
}

export type HandoutSource = {
  locationId: string
  code: string
  isDefault: boolean
  physical: number
  reserved: number
}

export type HandoutHolder = {
  userId: string
  name: string
  qty: number
}

export type HandoutSourcesResponse = {
  locations: HandoutSource[]
  holders: HandoutHolder[]
}

export type HandoutLineInput = {
  variantId: string
  qty: number
  fromLocationId?: string | null
  packAs?: number | null
  /** Split by format handed to the packer (the remainder stays loose). */
  packPlan?: Array<{ size: number; bags: number }> | null
}

export const HANDOUT_DAMAGE_REASONS = ['BROKEN', 'PACKAGING', 'DEFECT', 'WET', 'OTHER'] as const
export type HandoutDamageReason = (typeof HANDOUT_DAMAGE_REASONS)[number]

export type HandoutReturnLine = {
  variantId: string
  good?: number
  damaged?: number
  toLocationId?: string | null
  damageReason?: HandoutDamageReason | null
  note?: string | null
  photoKey?: string | null
  photoMimeType?: string | null
}

const BASE = '/inventory/wms/handouts'

function post<T>(token: string, path: string, body: unknown, timeoutMs = 60_000) {
  return apiFetch<T>(`${BASE}${path}`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
    timeoutMs,
  })
}

function newClientMutationId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `mut_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

export function fetchHandouts(
  token: string,
  opts: { warehouseId?: string | null; date?: string; open?: boolean },
) {
  const p = new URLSearchParams()
  if (opts.warehouseId) p.set('warehouseId', opts.warehouseId)
  if (opts.date) p.set('date', opts.date)
  if (opts.open) p.set('open', '1')
  return apiFetch<{ date: string; items: HandoutListItem[] }>(`${BASE}?${p}`, { token })
}

export type HandoutHistoryParcel = {
  templateId: string
  name: string
  code: string | null
  parcels: number
}

export type HandoutHistoryItem = {
  id: string
  code: string
  status: 'OPEN' | 'CLOSED'
  warehouse: { id: string; name: string }
  worker: { userId: string; name: string }
  shiftDate: string
  shift: 'morning' | 'afternoon'
  openedAt: string
  closedAt: string | null
  openedBy: string | null
  durationMs: number
  products: number
  taken: number
  parcels: HandoutHistoryParcel[]
  parcelsCount: number
  returnedGood: number
  damaged: number
  lost: number
  held: number
  gap: number
  gapReason: string | null
  totals: HandoutTotals
}

export type HandoutHistoryPackerStat = {
  workerUserId: string
  name: string
  parcels: number
  taken: number
  lost: number
  damaged: number
  gapRate: number
}

export type HandoutHistoryResult = {
  from: string
  to: string
  page: number
  pageSize: number
  total: number
  items: HandoutHistoryItem[]
  totals: {
    taken: number
    parcels: number
    returnedGood: number
    damaged: number
    gap: number
  }
  packerStats: HandoutHistoryPackerStat[]
}

export function fetchHandoutHistory(
  token: string,
  opts: {
    warehouseId?: string | null
    from?: string
    to?: string
    workerUserId?: string
    status?: string
    q?: string
    page?: number
    pageSize?: number
  },
) {
  const p = new URLSearchParams()
  if (opts.warehouseId) p.set('warehouseId', opts.warehouseId)
  if (opts.from) p.set('from', opts.from)
  if (opts.to) p.set('to', opts.to)
  if (opts.workerUserId) p.set('workerUserId', opts.workerUserId)
  if (opts.status) p.set('status', opts.status)
  if (opts.q) p.set('q', opts.q)
  if (opts.page) p.set('page', String(opts.page))
  if (opts.pageSize) p.set('pageSize', String(opts.pageSize))
  return apiFetch<HandoutHistoryResult>(`${BASE}/history?${p}`, { token })
}

export type PackerStatRow = {
  workerUserId: string
  name: string
  taken: number
  packed: number
  returned: number
  damaged: number
  lost: number
  openHandouts: number
  closedHandouts: number
  rate: number
}

export function fetchPackerStats(token: string, opts: { warehouseId?: string | null; date?: string }) {
  const p = new URLSearchParams()
  if (opts.warehouseId) p.set('warehouseId', opts.warehouseId)
  if (opts.date) p.set('date', opts.date)
  return apiFetch<{ date: string; items: PackerStatRow[] }>(`${BASE}/packer-stats?${p}`, { token })
}

export function fetchHandout(token: string, id: string) {
  return apiFetch<HandoutDetail>(`${BASE}/${encodeURIComponent(id)}`, { token })
}

export function fetchMyHandout(token: string) {
  return apiFetch<{ handout: HandoutDetail | null; templates: MineTemplate[] }>(`${BASE}/mine`, { token })
}

export function openHandout(
  token: string,
  body: {
    warehouseId: string
    workerUserId: string
    lines: HandoutLineInput[]
    clientMutationId?: string
    /** Explicit override after « X réservés pour des commandes — continuer ? » (SHELF mode). */
    allowReserved?: boolean
    packPlanMixed?: Array<{ templateId: string; parcels: number }> | null
    shift?: 'morning' | 'afternoon'
    shiftDate?: string
  },
) {
  return post<HandoutDetail>(token, '', {
    ...body,
    clientMutationId: body.clientMutationId ?? newClientMutationId(),
  })
}

export function addHandoutLines(
  token: string,
  id: string,
  lines: HandoutLineInput[],
  opts?: { allowReserved?: boolean; packPlanMixed?: Array<{ templateId: string; parcels: number }> | null },
) {
  return post<HandoutDetail>(token, `/${encodeURIComponent(id)}/lines`, {
    lines,
    ...(opts?.allowReserved ? { allowReserved: true } : {}),
    ...(opts?.packPlanMixed?.length ? { packPlanMixed: opts.packPlanMixed } : {}),
  })
}

/** Server refusal when a SHELF-mode handout would take units reserved for confirmed orders. */
export const HANDOUT_TAKES_RESERVED = 'HANDOUT_TAKES_RESERVED'

export function declareParcels(
  token: string,
  id: string,
  body: { templateId: string; parcels: number; clientMutationId?: string },
) {
  return post<{
    handout: HandoutDetail
    label: { code: string; name: string; parcels: number; lines: Array<{ qty: number; title: string; sku: string | null }> }
  }>(token, `/${encodeURIComponent(id)}/prepack`, {
    ...body,
    clientMutationId: body.clientMutationId ?? newClientMutationId(),
  })
}

export function returnHandoutLines(token: string, id: string, lines: HandoutReturnLine[]) {
  return post<HandoutDetail>(token, `/${encodeURIComponent(id)}/return`, { lines })
}

export const HANDOUT_GAP_REASONS = ['LOST', 'RECOUNT', 'OTHER'] as const
export type HandoutGapReason = (typeof HANDOUT_GAP_REASONS)[number]

export type HandoutFinishLine = {
  variantId: string
  /** Bags made now (on top of the ones declared during the day): `count` bags of `size` (1 = unit). */
  bags: Array<{ size: number; count: number }>
  good: number
  damaged: number
  damageReason?: HandoutDamageReason | null
  note?: string | null
  photoKey?: string | null
  photoMimeType?: string | null
}

/** « Retour »: bags (+ mixed) + optional returns/damage; `close: true` also books gap and closes. One transaction. */
export function finishHandout(
  token: string,
  id: string,
  body: {
    lines: HandoutFinishLine[]
    mixedBags?: Array<{ templateId: string; parcels: number }> | null
    toLocationId?: string | null
    gapReason?: HandoutGapReason | null
    gapNote?: string | null
    /** Journal: attribute the gap to the packer (default true). */
    chargeGapToWorker?: boolean | null
    /** false = Enregistrer (leave open). Default true = Clôturer. */
    close?: boolean | null
    clientMutationId: string
  },
) {
  return post<HandoutDetail>(token, `/${encodeURIComponent(id)}/finish`, body)
}

export function newHandoutMutationId() {
  return newClientMutationId()
}

export function closeHandout(token: string, id: string, note: string | null) {
  return post<HandoutDetail>(token, `/${encodeURIComponent(id)}/close`, { note })
}

export type HandoutWorker = {
  userId: string
  name: string
  phone?: string | null
  worker: boolean
  staffOnly?: boolean
}

export function fetchHandoutWorkers(token: string) {
  return apiFetch<HandoutWorker[]>(`${BASE}/workers`, { token })
}

export function ensureMissingPackTemplates(token: string) {
  return post<{
    created: number
    remaining: Array<{ variantId: string; title: string; sku: string | null; isBundle: boolean }>
  }>(token, '/templates/ensure-missing', {})
}

export function fetchHandoutSources(token: string, warehouseId: string, variantId: string) {
  const p = new URLSearchParams({ warehouseId, variantId })
  return apiFetch<HandoutSourcesResponse>(`${BASE}/sources?${p}`, { token })
}

export function uploadHandoutPhoto(token: string, body: { mimeType: string; contentBase64: string }) {
  return post<{ key: string; mimeType: string }>(token, '/photos', body)
}

export function fetchPackTemplates(token: string, includeInactive = false) {
  return apiFetch<PackTemplate[]>(`${BASE}/templates${includeInactive ? '?all=1' : ''}`, { token })
}

export function fetchPrepackStock(token: string, warehouseId?: string | null) {
  const q = warehouseId ? `?warehouseId=${encodeURIComponent(warehouseId)}` : ''
  return apiFetch<PrepackStock>(`${BASE}/prepack/stock${q}`, { token })
}

/** Confirmed orders waiting for a ready bag (oldest confirmation first) + the demand per bag format. */
export type PrepackWaiting = {
  orders: Array<{
    id: string
    externalNumber: string | null
    warehouseId: string | null
    confirmedAt: string
    missing: Array<{ templateId: string | null; name: string; qty: number; variantId?: string | null; reason?: string | null }>
  }>
  /** One row per bag format (product + units per bag). */
  formats: Array<{
    templateId: string | null
    name: string
    kind?: 'single' | 'kit' | 'unconfigured'
    kitVariantId?: string | null
    lines?: Array<{ variantId: string; qty: number; variant: HandoutVariant | null }> | null
    /** Single-product bag: its product; null for a bundle bag. */
    variantId: string | null
    productName: string
    productId?: string | null
    productTitle?: string | null
    variantTitle?: string | null
    sku?: string | null
    imageUrl?: string | null
    /** Units of the product in one bag (Sac ×N); null for a bundle bag. */
    unitsPerBag: number | null
    /** Bags still to make for the waiting orders. */
    bags: number
    /** Distinct waiting orders that need this format. */
    orders: number
    /** Waiting orders for this format (for expand / hover). */
    orderRefs?: Array<{ id: string; externalNumber: string | null }>
    oldestConfirmedAt: string | null
    /** Shelf physical (excludes chez préparateur / colis prêts). */
    shelfUnits?: number | null
    /** Units currently on open handouts (chez préparateurs). */
    withPackerUnits?: number | null
    /** Loose units (onHand − reserved) of the product; null = not a single-product bag. */
    looseUnits: number | null
    /** Bags of this format the loose stock can make, shared with the product's other waiting formats. */
    packable: number | null
    /** What the product's loose units can make over all its waiting formats, largest bag first. */
    packPlan: Array<{ unitsPerBag: number; bags: number }> | null
  }>
  suggestion?: {
    lines: Array<{ variantId: string; qty: number }>
    packPlanMixed: Array<{ templateId: string; parcels: number }>
  }
}

export type ParcelStationOrder = {
  orderId: string
  externalNumber: string | null
  trackingNumber: string | null
  customerName: string | null
  carrier: { id: string; name: string; carrierKey: string } | null
  bags: Array<{ templateId: string; code: string; name: string; qty: number; packQty: number | null }>
}

export type ParcelStation = {
  setup: {
    missing: Array<{ id: 'sender' | 'templates' | 'carrier'; count?: number }>
    missingTemplates: Array<{ variantId: string; title: string; sku: string | null; isBundle: boolean }>
  }
  counters: {
    freeBags: number
    toLabel: number
    shortageOrders: number
    readyToShip: number
  }
  groups: Array<{ key: string; name: string; orders: ParcelStationOrder[] }>
  shortages: PrepackWaiting['formats']
  items: ParcelStationOrder[]
}

export function fetchParcelStation(token: string, warehouseId?: string | null) {
  const q = warehouseId ? `?warehouseId=${encodeURIComponent(warehouseId)}` : ''
  return apiFetch<ParcelStation>(`/inventory/wms/etiquetage/station${q}`, { token })
}

export function scanParcelLabel(
  token: string,
  body: { labelBarcode: string; parcelBarcode?: string | null; warehouseId?: string | null },
) {
  return apiFetch<{
    ok: true
    orderId: string
    externalNumber: string | null
    trackingNumber: string | null
    bagsUsed: number
  }>('/inventory/wms/etiquetage/scan', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function fetchPrepackWaiting(token: string, warehouseId?: string | null) {
  const q = warehouseId ? `?warehouseId=${encodeURIComponent(warehouseId)}` : ''
  return apiFetch<PrepackWaiting>(`${BASE}/prepack/waiting${q}`, { token })
}

export function unpackParcels(
  token: string,
  body: {
    warehouseId: string
    templateId: string
    parcels: number
    toLocationId?: string | null
    damaged?: boolean
    reasonCode?: string | null
    note?: string | null
  },
) {
  return post<{ ok: true }>(token, '/prepack/unpack', body)
}

export function clearLabelsToRemove(token: string, body: { warehouseId: string; templateId: string; count?: number }) {
  return post<{ cleared: number; left: number }>(token, '/prepack/labels-removed', body)
}

export function fetchOverdueHandouts(token: string, warehouseId?: string | null) {
  const q = warehouseId ? `?warehouseId=${encodeURIComponent(warehouseId)}` : ''
  return apiFetch<{ items: OverdueHandout[] }>(`${BASE}/overdue${q}`, { token })
}

export type OverdueHandout = {
  handoutId: string
  worker: { userId: string; name: string }
  warehouse: { id: string; name: string }
  date: string
  shift: 'morning' | 'afternoon'
  shiftEnd: string
  previousDay: boolean
  /** Shift days since the handout's day (0 = today, 1 = yesterday). */
  daysAgo: number
  held: number
  openedAt: string
}

export function fetchOrdersPrepack(token: string, orderIds: string[]) {
  const ids = orderIds.slice(0, 200).join(',')
  return apiFetch<{ items: Record<string, OrderPrepack> }>(`${BASE}/prepack/orders?ids=${encodeURIComponent(ids)}`, {
    token,
  })
}

export async function templateLabelsPdf(token: string, templateId: string, count: number): Promise<Blob> {
  const { getApiFetchBase } = await import('@/lib/api-base')
  const res = await fetch(`${getApiFetchBase()}${BASE}/templates/${encodeURIComponent(templateId)}/labels`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ count }),
  })
  if (!res.ok) {
    const { pdfResponseError } = await import('@/lib/pdf-response')
    throw await pdfResponseError(res)
  }
  return res.blob()
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
}
