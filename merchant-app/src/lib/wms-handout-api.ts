import { apiFetch } from '@/lib/api'

export type HandoutVariant = {
  id: string
  sku: string | null
  barcode: string | null
  title: string
  imageUrl: string | null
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
}

export type HandoutListItem = {
  id: string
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

/** Pack formats of one variant: one single-product bag model per size (1 = Unité, N = Pack ×N). */
export type PackFormatsItem = {
  variantId: string
  formats: Array<{
    templateId: string
    size: number
    name: string
    code: string
    active: boolean
    parcels: number
    reserved: number
    free: number
  }>
}

export function fetchPackFormats(token: string, variantIds: string[]) {
  return apiFetch<{ items: PackFormatsItem[] }>(`${BASE}/pack-formats?variantIds=${encodeURIComponent(variantIds.join(','))}`, { token })
}

export function savePackFormats(token: string, variantId: string, sizes: number[]) {
  return apiFetch<{ items: PackFormatsItem[] }>(`${BASE}/pack-formats/${encodeURIComponent(variantId)}`, {
    method: 'PUT',
    token,
    body: JSON.stringify({ sizes }),
  })
}

export type MineTemplate = PackTemplate & { maxParcels: number }

export type TemplateSuggestion = {
  orders: number
  name: string
  lines: Array<{ variantId: string; qty: number; variant: HandoutVariant | null }>
}

export type PrepackStockItem = {
  warehouse: { id: string; name: string }
  parcels: number
  reserved: number
  free: number
  template: PackTemplate
}

export type PrepackStock = {
  items: PrepackStockItem[]
  unitsByVariant: Array<{ variantId: string; qty: number }>
}

export type OrderPrepack = {
  status: 'RESERVED' | 'USED' | 'AVAILABLE'
  code: string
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

export function fetchHandouts(token: string, opts: { warehouseId?: string | null; date?: string }) {
  const p = new URLSearchParams()
  if (opts.warehouseId) p.set('warehouseId', opts.warehouseId)
  if (opts.date) p.set('date', opts.date)
  return apiFetch<{ date: string; items: HandoutListItem[] }>(`${BASE}?${p}`, { token })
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

export type EtiquetageQueueItem = {
  orderId: string
  externalNumber: string | null
  trackingNumber: string | null
  status: string
  warehouseId: string | null
  customerName: string | null
  carrier: { id: string; name: string; carrierKey: string } | null
  /** Packed bags to pick per product/bundle template. */
  bags: Array<{ templateId: string; code: string; name: string; qty: number; packQty: number | null }>
  /** Sum of bag quantities (inner packed bags). */
  bagsTotal: number
  /** Always 1 — one carrier label per order. */
  labels: number
}

export type EtiquetageQueue = {
  items: EtiquetageQueueItem[]
  carriers: Array<{ id: string | null; name: string; count: number }>
  total: number
}

const ETIQ = '/inventory/wms/etiquetage'

export function fetchEtiquetageQueue(
  token: string,
  opts: { warehouseId?: string | null; carrierAccountId?: string | null; boutiqueId?: string | null },
) {
  const p = new URLSearchParams()
  if (opts.boutiqueId) p.set('boutiqueId', opts.boutiqueId)
  if (opts.warehouseId) p.set('warehouseId', opts.warehouseId)
  if (opts.carrierAccountId) p.set('carrierAccountId', opts.carrierAccountId)
  return apiFetch<EtiquetageQueue>(`${ETIQ}/queue?${p}`, { token })
}

export function etiquetageBatchPrint(token: string, orderIds: string[]) {
  return apiFetch<{ orderIds: string[] }>(`${ETIQ}/batch-print`, {
    method: 'POST',
    token,
    body: JSON.stringify({ orderIds }),
  })
}

export function etiquetageScan(token: string, body: { labelBarcode: string; warehouseId?: string | null }) {
  return apiFetch<{
    ok: true
    orderId: string
    externalNumber: string | null
    trackingNumber: string | null
    bagsUsed: number
    remainingReserved: number
    /** Critical-path server time (lookup + commit); deferred work excluded. */
    serverMs?: number
    criticalQueries?: number
  }>(`${ETIQ}/scan`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function fetchHandout(token: string, id: string) {
  return apiFetch<HandoutDetail>(`${BASE}/${encodeURIComponent(id)}`, { token })
}

export function fetchMyHandout(token: string) {
  return apiFetch<{ handout: HandoutDetail | null; templates: MineTemplate[] }>(`${BASE}/mine`, { token })
}

export function openHandout(
  token: string,
  body: { warehouseId: string; workerUserId: string; lines: HandoutLineInput[]; clientMutationId?: string },
) {
  return post<HandoutDetail>(token, '', {
    ...body,
    clientMutationId: body.clientMutationId ?? newClientMutationId(),
  })
}

export function addHandoutLines(token: string, id: string, lines: HandoutLineInput[]) {
  return post<HandoutDetail>(token, `/${encodeURIComponent(id)}/lines`, { lines })
}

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

/** « Fin de journée »: bags + loose good units + damaged units + closing, in one server transaction. */
export function finishHandout(
  token: string,
  id: string,
  body: {
    lines: HandoutFinishLine[]
    toLocationId?: string | null
    gapReason?: HandoutGapReason | null
    gapNote?: string | null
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

export function createHandoutWorker(token: string, body: { name: string; phone?: string | null }) {
  return post<HandoutWorker>(token, '/workers', body)
}

export function ensureMissingPackTemplates(token: string) {
  return post<{
    created: number
    remaining: Array<{ variantId: string; title: string; sku: string | null; isBundle: boolean }>
  }>(token, '/templates/ensure-missing', {})
}

export function fetchHandoutSources(token: string, warehouseId: string, variantId: string) {
  const p = new URLSearchParams({ warehouseId, variantId })
  return apiFetch<HandoutSource[]>(`${BASE}/sources?${p}`, { token })
}

export function uploadHandoutPhoto(token: string, body: { mimeType: string; contentBase64: string }) {
  return post<{ key: string; mimeType: string }>(token, '/photos', body)
}

export function fetchPackTemplates(token: string, includeInactive = false) {
  return apiFetch<PackTemplate[]>(`${BASE}/templates${includeInactive ? '?all=1' : ''}`, { token })
}

export function fetchTemplateSuggestions(token: string) {
  return apiFetch<{ days: number; items: TemplateSuggestion[] }>(`${BASE}/templates/suggestions`, { token })
}

export function createPackTemplate(token: string, body: { name?: string | null; lines: Array<{ variantId: string; qty: number }> }) {
  return post<PackTemplate>(token, '/templates', body)
}

export function updatePackTemplate(token: string, id: string, body: { name?: string | null; active?: boolean }) {
  return apiFetch<PackTemplate>(`${BASE}/templates/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function fetchPrepackStock(token: string, warehouseId?: string | null) {
  const q = warehouseId ? `?warehouseId=${encodeURIComponent(warehouseId)}` : ''
  return apiFetch<PrepackStock>(`${BASE}/prepack/stock${q}`, { token })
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
