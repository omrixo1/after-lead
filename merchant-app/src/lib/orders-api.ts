import type { ApiMessageParams, ApiText, StageNameI18n } from '@afterlead/shared'

import { apiFetch } from '@/lib/api'
import type { ShipmentTimelineEvent } from '@/lib/shipment-events'
import { getApiFetchBase } from '@/lib/api-base'
import { formatMoney } from '@/lib/money'

export type OrderStatusApi =
  | 'PENDING'
  | 'CONFIRMED'
  | 'AWAITING_STOCK'
  | 'AWAITING_PARCEL'
  | 'PACKING'
  | 'READY_TO_SHIP'
  | 'POSTPONED'
  | 'SHIPPED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERY_FAILED'
  | 'DELIVERED'
  | 'PAID'
  | 'CANCELLED'
  | 'RETURN_IN_TRANSIT'
  | 'RETURNED'
  | 'UNREACHABLE'
  | 'AT_FULFILLMENT'
  | 'ON_HOLD'
  | 'PARTIALLY_DELIVERED'
  | 'LOST'
  | 'STORE_PICKUP'
  | 'RETURN_REQUESTED'
  | 'EXCHANGE_REQUESTED'
  | 'RETURN_QC'

export type OrderListItem = {
  id: string
  externalNumber: string | null
  source: string
  connection: { id: string; name: string; provider: string } | null
  boutique: { id: string; name: string } | null
  salesChannel: { id: string; name: string; integration: string } | null
  customerName: string
  phone: string
  phoneE164: string
  governorate: string | null
  city: string
  address: string
  total: number
  currency: string
  shippingFee: number
  /** Sum of lines (quantity × unit price, before any channel discount). */
  linesSubtotal?: number
  /** Channel discount (lines + fee − total), 0 when none. */
  discount?: number
  /** Channel's name for the discount (« QUANTITY DISCOUNT »…). */
  discountLabel?: string | null
  isCod: boolean
  /** Tentatives d’appel sans contact (confirmation). */
  attemptCount?: number
  /** « Livrer plus tard »: delivery day (YYYY-MM-DD), null when none. */
  deliveryNotBefore?: string | null
  /** Confirmed and held until its release day (the date is still editable). */
  scheduleHeld?: boolean
  isFree?: boolean
  isLead?: boolean
  leadCampaign?: string | null
  origin?: {
    kind: 'lead' | 'manual' | 'shopify' | 'channel'
    actorName: string | null
    campaignId: string | null
    campaignLabel: string | null
    at: string
    shopName: string | null
  } | null
  cancelMeta?: {
    at: string
    actorName: string | null
    whoKind: string
    rule: string | null
    reason: string | null
  } | null
  freeReason?: string | null
  customerShippingWaived?: boolean
  shippingFeeEdited?: boolean
  confirmedAtCreation?: boolean
  recallBeforeShip?: boolean
  /** Même téléphone sur une autre commande des dernières 48 h. */
  probableDuplicate?: boolean
  /** Ligne catalogue signalée comme kit sans composition définie. */
  hasUndefinedKit?: boolean
  releasedToWarehouseAt?: string | null
  unreleasedReason?: 'address' | 'carrier' | 'stock' | null
  blockReasons?: Array<'no_template' | 'carrier'>
  blockVariantId?: string | null
  warehouseId?: string | null
  warehouse?: { id: string; name: string; code: string | null } | null
  carrierAccountId?: string | null
  carrierAccount?: { id: string; name: string; carrierKey?: string | null } | null
  linesSummary: {
    title: string
    count: number
    qty: number
    imageUrl?: string | null
    variantId?: string | null
    mappingStatus?: string | null
    /** Produits non physiques (carte cadeau…) présents / seuls. */
    hasNonPhysical?: boolean
    nonPhysicalOnly?: boolean
    /** Lignes (plafonnées) pour le survol « +N ». */
    items?: Array<{
      title: string
      variantTitle?: string | null
      variantId?: string | null
      qty: number
      unitPrice?: number
      imageUrl?: string | null
      nonPhysical?: boolean
      /** Channel sold-as-N / quantity-offer variant → Pack ×N. */
      unitsPerItem?: number
      /** Line discount % (quantity rule / shop). */
      discountPct?: number
    }>
  }
  status: OrderStatusApi
  cancelReason?: string | null
  stageId?: string | null
  stageName?: string | null
  stageNameI18n?: StageNameI18n | null
  stageStatus?: OrderStatusApi | null
  stageColor?: string | null
  confirmedAt?: string | null
  carrier?: string | null
  trackingNumber?: string | null
  carrierStatusRaw?: string | null
  carrierUpdatedAt?: string | null
  deliveryAttempts?: number
  deliveryFee?: number | null
  returnFee?: number | null
  relanceFees?: number | null
  otherFees?: number | null
  shippingTotalCost?: number | null
  deliveryFeeSource?: 'ESTIMATE' | 'API' | 'MANUAL' | null
  returnFeeSource?: 'ESTIMATE' | 'API' | 'MANUAL' | null
  relanceFeesSource?: 'ESTIMATE' | 'API' | 'MANUAL' | null
  otherFeesSource?: 'ESTIMATE' | 'API' | 'MANUAL' | null
  tariffVersionId?: string | null
  apiFetchedAt?: string | null
  costDiscrepancy?: boolean
  costDiscrepancyAmount?: number | null
  carrierDistrictFallback?: string | null
  shipmentSyncedAt?: string | null
  shipmentLastError?: string | null
  fulfillmentProvider?: string | null
  fulfillmentExternalId?: string | null
  fulfillmentError?: string | null
  fulfillmentPartial?: boolean
  fulfillmentStatusRaw?: string | null
  customerPhone2?: string | null
  labelPrintedAt?: string | null
  printCount?: number
  pickupDate?: string | null
  /** When the order entered its current status. */
  statusEnteredAt?: string | null
  createdAt: string
  updatedAt: string
  externalChangedAt: string | null
  /** Manques physiques (Attente stock). */
  shortages?: Array<{
    variantId: string
    title: string
    sku: string | null
    need: number
    available: number
  }> | null
  stockHoldReason?: string | null
  /** Order is in an open scan batch (« En cours d'envoi par … »). */
  scanLock?: { by: string | null; status: string } | null
  /** Carrier of an « À étiqueter » order (assigned, or what the rules / default would pick). Null = none. */
  assignedCarrier?: { id: string; name: string; carrierKey: string } | null
  /** Printed label is out of date (carrier changed since): reprint it. */
  labelStale?: boolean
  /** An After Lead label was printed for this Intigo order: use the Intigo bordereau. */
  afterLeadLabelOnIntigo?: boolean
  /** Manques de colis prêts (Attente colis). */
  parcelWait?: Array<{
    templateId: string | null
    name: string
    qty: number
    reason: string | null
    variantId?: string | null
  }> | null
  deliveryNote?: string | null
  internalNote?: string | null
  courierNoteSync?: 'sent' | 'not_sent' | null
  packageOpen?: boolean | null
  lotId?: string | null
  lot?: { id: string; ref: string; status?: string; carrierAccountId?: string | null; manifestId?: string | null; day?: string } | null
}

export type OrderDetail = OrderListItem & {
  customerEmail: string | null
  shippingLocality?: string | null
  shippingLandmark?: string | null
  shippingZip?: string | null
  /** Address as typed in the store (« Saisi par le client »). */
  customerAddressRaw?: string | null
  shippingNotes: string | null
  deliveryNote?: string | null
  internalNote?: string | null
  packageOpen?: boolean | null
  paymentMethod: string | null
  externalStatus: string | null
  cancelled: boolean
  cancelFlagged: boolean
  externalChangeSummary: unknown
  createdAtExternal: string | null
  attemptCount?: number
  callbackAt?: string | null
  callbackScheduledByUserId?: string | null
  callbackScheduledByName?: string | null
  unreachableAt?: string | null
  allowedNextStatuses: OrderStatusApi[]
  probableDuplicate?: boolean
  statusHistory: Array<{
    id: string
    fromStatus: OrderStatusApi | null
    toStatus: OrderStatusApi
    actorUserId: string | null
    actorName?: string | null
    fromStatusLabel?: string | null
    toStatusLabel?: string
    reason: string | null
    reasonCode?: string | null
    reasonParams?: Record<string, string | number> | null
    createdAt: string
  }>
  confirmationAttempts?: Array<{
    id: string
    outcome: string
    reason: string | null
    callbackAt: string | null
    nextStatus: OrderStatusApi | null
    agentUserId: string
    agentName: string
    createdAt: string
  }>
  lines: Array<{
    title: string
    variantTitle: string | null
    quantity: number
    unitPrice: number
    /** Effective line discount (offer), computed server-side. */
    discountPct?: number
    imageUrl: string | null
    sku: string | null
    variantId?: string | null
    mappingStatus?: 'MAPPED' | 'UNMAPPED'
    /** Shop variant sold as N units ("2 pièces"): quantity is already in physical units. */
    unitsPerItem?: number
    channelQuantity?: number
    isBundle?: boolean
    bundleComponents?: Array<{ variantId: string; qty: number; title?: string }>
  }>
  manifest?: {
    id: string
    code: string
    status: string
    createdAt: string
    closedAt: string | null
    validatedAt: string | null
    scannedAt: string
    courierLabel: string | null
  } | null
  stockMovements?: Array<{
    id: string
    type: string
    qty: number
    reason: string | null
    reasonCode?: string | null
    reasonParams?: Record<string, string | number> | null
    actorUserId: string | null
    actorName: string | null
    createdAt: string
    warehouse: { id: string; name: string; code: string | null } | null
    variant: { id: string; sku: string | null; title: string } | null
  }>
  shipmentEvents?: ShipmentTimelineEvent[]
  carrierStatus?: {
    raw: string | null
    status: string | null
    stageId: string | null
    stageName: string | null
    stageNameI18n?: StageNameI18n | null
    stageStatus?: OrderStatusApi | null
    exchangeStatus?: number | null
    exchangeStatusLabel?: string | null
  } | null
  exchangeStatus?: number | null
  exchangeStatusLabel?: string | null
  /** Embedded by GET /orders/:id — no follow-up /orders/phone-stats. */
  phoneStats?: { orders: number; delivered: number; returns: number } | null
  /** Embedded drawer stock strip — no follow-up /inventory/stock/preview. */
  stockPreview?: import('@/lib/inventory-api').StockPreviewResult | null
  /** Embedded prepack chip — no follow-up /inventory/wms/handouts/prepack/orders. */
  prepack?: import('@/lib/wms-handout-api').OrderPrepack | null
  /** Historique tab badge counts — no timeline fetch on Résumé open. */
  timelineCounts?: {
    all: number
    status: number
    call: number
    shipping: number
    stock: number
    note: number
  } | null
}

export type OrdersListResponse = {
  items: OrderListItem[]
  total: number
  page: number
  pageSize: number
  pageCount: number
  /** Hours an order may stay in each status (tenant overrides over defaults): the Âge column turns orange past it. */
  statusSlaHours?: Record<string, number>
  /** Agrégat qty manquante par variante (onglet Attente stock). */
  purchaseNeeds?: Array<{
    variantId: string
    title: string
    sku: string | null
    need: number
    available: number
  }>
}

export type OrdersCountsResponse = {
  all: number
  returns: number
  /** Release failures (shipmentLastError, not yet released). */
  releaseBlocked?: number
  /** CONFIRMED without releasedToWarehouseAt. */
  confirmedUnreleased?: number
  /** CONFIRMED with releasedToWarehouseAt. */
  confirmedReleased?: number
  /** Confirmed « livrer plus tard » orders held until their release day (not in confirmedUnreleased). */
  scheduled?: number
  byStatus: Record<OrderStatusApi, number>
  byStage?: Record<string, number>
  /** Terminal statuses (Livrée, Annulée, Retournée…) are counted over this many days only… */
  terminalWindowDays?: number
  /** …except these, counted over the whole history (the terminal tab being opened). */
  exactStatuses?: OrderStatusApi[]
}

export type OrdersSourcesResponse = {
  connections: Array<{
    id: string
    name: string
    provider: string
    status: string
    externalAccountId?: string
  }>
  sources: string[]
  governorates: string[]
}

export type OrdersQuery = {
  status?: string
  stageId?: string
  stockKind?: 'confirmed' | 'uncalled' | 'all'
  /** Warehouse handoff: 0 = not released, 1 = released. */
  released?: '0' | '1'
  /** Release failures only. */
  releaseBlocked?: '1' | 'true'
  /** 1 = held « livrer plus tard » orders only, 0 = every other order. */
  scheduled?: '0' | '1'
  /** 1 = commandes gratuites seulement. */
  free?: '1'
  connectionId?: string
  boutiqueId?: string
  salesChannelId?: string
  source?: string
  /** Exact tag filter (e.g. confirmation:shipper). */
  tag?: string
  q?: string
  governorate?: string
  city?: string
  product?: string
  lotId?: string
  lotRef?: string
  leadImportBatchId?: string
  createdFrom?: string
  createdTo?: string
  page?: number
  pageSize?: number
  sort?: 'createdAt' | 'updatedAt' | 'total'
  sortDir?: 'asc' | 'desc'
}

function qs(params?: OrdersQuery) {
  const q = new URLSearchParams()
  if (!params) return ''
  for (const [k, v] of Object.entries(params)) {
    if (v == null || v === '') continue
    q.set(k, String(v))
  }
  const s = q.toString()
  return s ? `?${s}` : ''
}

export function fetchOrders(token: string, params?: OrdersQuery) {
  return apiFetch<OrdersListResponse>(`/orders${qs(params)}`, { token })
}

/** Select-all cross-page : IDs matching les filtres courants. */
export function fetchOrderIds(token: string, params?: Omit<OrdersQuery, 'page' | 'pageSize'>) {
  return apiFetch<{ ids: string[]; total: number; capped: boolean }>(`/orders/ids${qs(params)}`, {
    token,
  })
}

export function fetchOrderCounts(
  token: string,
  params?: Omit<OrdersQuery, 'status' | 'page' | 'pageSize' | 'sort' | 'sortDir' | 'stockKind'> & { exact?: string },
) {
  return apiFetch<OrdersCountsResponse>(`/orders/counts${qs(params)}`, { token })
}

export function fetchOrderSources(token: string) {
  return apiFetch<OrdersSourcesResponse>('/orders/sources', { token })
}

export function fetchOrderDetail(token: string, id: string) {
  return apiFetch<OrderDetail>(`/orders/${id}`, { token })
}

export type OrderUnblockResult = {
  orderId: string
  ref: string
  unblocked: boolean
  reasons: Array<'no_template' | 'carrier'>
  remainingReason: 'no_template' | 'carrier' | null
  status: OrderStatusApi
}

export function recheckOrderUnblock(token: string, id: string) {
  return apiFetch<OrderUnblockResult>(`/orders/${encodeURIComponent(id)}/unblock`, { token, method: 'POST' })
}

export function linkOrderPackTemplate(token: string, id: string, templateId: string) {
  return apiFetch<OrderUnblockResult>(`/orders/${encodeURIComponent(id)}/unblock/link-template`, {
    token,
    method: 'POST',
    body: JSON.stringify({ templateId }),
  })
}

export function createOrderPackTemplate(
  token: string,
  id: string,
  body: { name?: string; lines: Array<{ variantId: string; qty: number }> },
) {
  return apiFetch<OrderUnblockResult>(`/orders/${encodeURIComponent(id)}/unblock/create-template`, {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function shelfReleaseOrder(token: string, id: string, reason: string) {
  return apiFetch<OrderUnblockResult>(`/orders/${encodeURIComponent(id)}/unblock/shelf`, {
    token,
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}

export function retryOrderCarrier(token: string, id: string) {
  return apiFetch<OrderUnblockResult>(`/orders/${encodeURIComponent(id)}/unblock/retry-carrier`, {
    token,
    method: 'POST',
  })
}

export type OrderTimelineFilter = 'all' | 'status' | 'call' | 'shipping' | 'stock' | 'note'

export function fetchOrderTimeline(
  token: string,
  id: string,
  opts: { cursor?: string | null; take?: number; filter?: OrderTimelineFilter } = {},
) {
  const q = new URLSearchParams()
  if (opts.cursor) q.set('cursor', opts.cursor)
  if (opts.take != null) q.set('take', String(opts.take))
  if (opts.filter) q.set('filter', opts.filter)
  const qs = q.toString()
  return apiFetch<import('@/lib/activity-timeline-types').OrderTimelineResponse>(
    `/orders/${id}/timeline${qs ? `?${qs}` : ''}`,
    { token },
  )
}

export function postOrderTimelineNote(token: string, id: string, body: string) {
  return apiFetch<import('@/lib/activity-timeline-types').OrderTimelineResponse>(
    `/orders/${id}/timeline/notes`,
    { method: 'POST', token, body: JSON.stringify({ body }) },
  )
}

export type OrderPhoneStats = { orders: number; delivered: number; returns: number }

/** Aggregated counts for a customer phone (drawer Client card) — one query. */
export function fetchOrderPhoneStats(token: string, phone: string) {
  const q = new URLSearchParams({ phone })
  return apiFetch<OrderPhoneStats>(`/orders/phone-stats?${q}`, { token })
}

export type OrderLookupGuidance = {
  tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger'
  title: string
  detail: string | null
  titleParts?: ApiText[]
  detailPart?: ApiText | null
}

export type OrderLookupOrder = OrderDetail & {
  statusLabel?: string
  paymentStatus?: string
  stockMovements?: Array<{
    id: string
    type: string
    qty: number
    reason: string | null
    reasonCode?: string | null
    reasonParams?: Record<string, string | number> | null
    actorUserId: string | null
    actorName: string | null
    createdAt: string
    warehouse: { id: string; name: string; code: string | null } | null
    variant: { id: string; sku: string | null; title: string } | null
  }>
  manifest?: {
    id: string
    code: string
    status: string
    createdAt: string
    closedAt: string | null
    validatedAt: string | null
    scannedAt: string
    courierLabel: string | null
  } | null
  shipmentEvents?: ShipmentTimelineEvent[]
  statusHistory: Array<{
    id: string
    fromStatus: OrderStatusApi | null
    toStatus: OrderStatusApi
    actorUserId: string | null
    actorName?: string | null
    fromStatusLabel?: string | null
    toStatusLabel?: string
    reason: string | null
    reasonCode?: string | null
    reasonParams?: Record<string, string | number> | null
    createdAt: string
  }>
}

export type OrderLookupResult =
  | { kind: 'not_found'; code: string; message: string; messageCode?: string; messageParams?: ApiMessageParams }
  | {
      kind: 'found'
      code: string
      message: string
      guidance: OrderLookupGuidance
      revokedToken: boolean
      /** The label scanned is an older version of the one the order needs now. */
      labelStale?: boolean
      order: OrderLookupOrder
    }

/** Identification colis lecture seule (Scanner global). */
export function lookupOrder(token: string, code: string) {
  const q = new URLSearchParams({ code })
  return apiFetch<OrderLookupResult>(`/orders/lookup?${q}`, { token })
}

export type BulkOrderStatusResult =
  | { id: string; ok: true; fromStatus: OrderStatusApi; appliedStatus: OrderStatusApi; shortages: number }
  | {
      id: string
      ok: false
      reason: string
      reasonCode?: string
      reasonParams?: Record<string, string | number>
    }

/** One request for many orders (no per-order prompt); server runs the transitions. */
export function bulkPatchOrderStatus(
  token: string,
  ids: string[],
  status: OrderStatusApi,
  reason?: string,
  extra?: { callbackAt?: string | null },
) {
  return apiFetch<{ results: BulkOrderStatusResult[]; ok: number; failed: number }>('/orders/bulk-status', {
    method: 'POST',
    token,
    body: JSON.stringify({ ids, status, reason, callbackAt: extra?.callbackAt }),
  })
}

export function patchOrderStatus(
  token: string,
  id: string,
  status: OrderStatusApi,
  reason?: string,
  extra?: {
    source?: 'table' | 'drawer' | 'bulk'
    codAmount?: number
    codReference?: string
    returnDecisions?: Array<{
      lineIndex?: number
      variantId?: string
      mode: 'RETURN_IN' | 'DAMAGED'
      packMode?: 'whole' | 'partial'
      selectedComponents?: Array<{ variantId: string; qty: number }>
    }>
    /** Status the user saw: the API answers 409 STATUS_CHANGED if the order moved since. */
    expectedStatus?: OrderStatusApi
    /** ISO callback when status is POSTPONED (Reporter sheet). */
    callbackAt?: string | null
    paymentMethod?: string
  },
) {
  return apiFetch<
    OrderListItem & {
      allowedNextStatuses: OrderStatusApi[]
      appliedStatus?: OrderStatusApi
      shortages?: Array<{ variantId: string; need: number; available: number }> | null
    }
  >(`/orders/${id}/status`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({
      status,
      reason,
      source: extra?.source,
      codAmount: extra?.codAmount,
      codReference: extra?.codReference,
      returnDecisions: extra?.returnDecisions,
      expectedStatus: extra?.expectedStatus,
      callbackAt: extra?.callbackAt,
      paymentMethod: extra?.paymentMethod,
    }),
  })
}

export function patchOrderLabel(
  token: string,
  id: string,
  body: {
    deliveryNote?: string | null
    internalNote?: string | null
    packageOpen?: boolean | null
    shippingNotes?: string | null
  },
) {
  return apiFetch<OrderDetail>(`/orders/${id}/label`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function patchOrderShippingFee(
  token: string,
  id: string,
  shippingFee: number,
  shippingFeeWaiveReason?: string,
) {
  return apiFetch<OrderDetail>(`/orders/${id}/shipping-fee`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ shippingFee, ...(shippingFeeWaiveReason ? { shippingFeeWaiveReason } : {}) }),
  })
}

export function patchOrderAddress(
  token: string,
  id: string,
  body: {
    shippingAddress?: string
    shippingGov?: string
    shippingCity?: string
    shippingLocality?: string
    shippingLandmark?: string
    shippingZip?: string
  },
) {
  return apiFetch<OrderDetail>(`/orders/${id}/address`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

/** « Livrer plus tard »: move the delivery day of a held order (null = deliver as soon as possible). Logged. */
export function patchDeliveryDate(token: string, id: string, date: string | null) {
  return apiFetch<{ deliveryNotBefore: string | null; released: boolean }>(`/shipping/orders/${id}/delivery-date`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ date }),
  })
}

export function patchOrderCarrier(
  token: string,
  id: string,
  body: {
    carrier?: string | null
    trackingNumber?: string | null
    carrierStatusRaw?: string | null
    deliveryAttempts?: number
    applyStatusFromRaw?: boolean
  },
) {
  return apiFetch<OrderDetail>(`/orders/${id}/carrier`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function createManualOrder(
  token: string,
  body: {
    customerName: string
    customerPhone: string
    customerPhone2?: string
    customerEmail?: string
    shippingCity?: string
    shippingAddress?: string
    shippingGov?: string
    shippingLocality?: string
    shippingLandmark?: string
    shippingZip?: string
    shippingNotes?: string
    deliveryNote?: string
    currency?: string
    /** Server computes it from the lines (catalog price − offer) + fee. */
    computeTotal: true
    shippingFee?: number
    isCod?: boolean
    salesChannelId?: string
    /** Store when no channel is chosen (its default channel is used). */
    boutiqueId?: string
    isFree?: boolean
    freeReason?: string
    freeReasonNote?: string
    customerShippingWaived?: boolean
    skipConfirmation?: boolean
    lines: Array<{
      title: string
      quantity: number
      unitPrice: number
      discountPct?: number
      variantTitle?: string
      variantId?: string
    }>
  },
) {
  return apiFetch<OrderListItem>('/orders', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function deleteOrder(token: string, id: string, expectedStatus?: OrderStatusApi) {
  const qs = expectedStatus ? `?expectedStatus=${encodeURIComponent(expectedStatus)}` : ''
  return apiFetch<{ ok: boolean }>(`/orders/${id}${qs}`, { method: 'DELETE', token })
}

/** SSE Commandes — events orders.created / orders.updated / orders.deleted. */
export function openOrdersStream(
  token: string,
  handlers: {
    onChange: (payload: { type: string; orderId?: string; status?: string; fromStatus?: string }) => void
    /** The stream is open (first time or after a reconnect). */
    onOpen?: () => void
    onError?: (err: unknown) => void
  },
  signal: AbortSignal,
): Promise<void> {
  const base = getApiFetchBase().replace(/\/$/, '')
  return (async () => {
    const res = await fetch(`${base}/orders/stream`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'text/event-stream',
      },
      signal,
    })
    if (!res.ok || !res.body) {
      throw new Error(`SSE ${res.status}`)
    }
    handlers.onOpen?.()
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buf = ''
    let eventName = 'message'
    while (!signal.aborted) {
      const { done, value } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      const parts = buf.split('\n')
      buf = parts.pop() ?? ''
      for (const line of parts) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim()
          continue
        }
        if (
          line.startsWith('data:') &&
          (eventName === 'orders.created' || eventName === 'orders.updated' || eventName === 'orders.deleted')
        ) {
          try {
            const data = JSON.parse(line.slice(5).trim()) as {
              type?: string
              orderId?: string
              status?: string
              fromStatus?: string
            }
            handlers.onChange({
              type: eventName,
              orderId: data.orderId,
              status: data.status,
              fromStatus: data.fromStatus,
            })
          } catch {
            /* ignore */
          }
          eventName = 'message'
        }
        if (line === '') eventName = 'message'
      }
    }
  })().catch((err) => {
    if (signal.aborted) return
    handlers.onError?.(err)
    throw err
  })
}

/** UI camelCase ↔ API enum */
export const UI_TO_API_STATUS: Record<string, OrderStatusApi> = {
  pending: 'PENDING',
  confirmed: 'CONFIRMED',
  stock: 'AWAITING_STOCK',
  parcel: 'AWAITING_PARCEL',
  fulfillment: 'AT_FULFILLMENT',
  packing: 'PACKING',
  ready: 'READY_TO_SHIP',
  rescheduled: 'POSTPONED',
  shipped: 'SHIPPED',
  delivering: 'OUT_FOR_DELIVERY',
  deliveryFailed: 'DELIVERY_FAILED',
  delivered: 'DELIVERED',
  paid: 'PAID',
  cancelled: 'CANCELLED',
  returnPending: 'RETURN_IN_TRANSIT',
  returnReceived: 'RETURNED',
  unreachable: 'UNREACHABLE',
  onHold: 'ON_HOLD',
  partiallyDelivered: 'PARTIALLY_DELIVERED',
  lost: 'LOST',
  storePickup: 'STORE_PICKUP',
  returnRequested: 'RETURN_REQUESTED',
  exchangeRequested: 'EXCHANGE_REQUESTED',
  returnQc: 'RETURN_QC',
}

export const API_TO_UI_STATUS: Record<OrderStatusApi, string> = {
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  AWAITING_STOCK: 'stock',
  AWAITING_PARCEL: 'parcel',
  PACKING: 'packing',
  AT_FULFILLMENT: 'fulfillment',
  READY_TO_SHIP: 'ready',
  POSTPONED: 'rescheduled',
  SHIPPED: 'shipped',
  OUT_FOR_DELIVERY: 'delivering',
  DELIVERY_FAILED: 'deliveryFailed',
  DELIVERED: 'delivered',
  PAID: 'paid',
  CANCELLED: 'cancelled',
  RETURN_IN_TRANSIT: 'returnPending',
  RETURNED: 'returnReceived',
  UNREACHABLE: 'unreachable',
  ON_HOLD: 'onHold',
  PARTIALLY_DELIVERED: 'partiallyDelivered',
  LOST: 'lost',
  STORE_PICKUP: 'storePickup',
  RETURN_REQUESTED: 'returnRequested',
  EXCHANGE_REQUESTED: 'exchangeRequested',
  RETURN_QC: 'returnQc',
}

/** Cibles fulfillment — jamais dans le dropdown / drawer / bulk. */
export const FULFILLMENT_ONLY_TARGETS_API = [
  'PACKING',
  'AT_FULFILLMENT',
  'READY_TO_SHIP',
  'SHIPPED',
] as const satisfies readonly OrderStatusApi[]

/** Miroir du graphe backend — actions manuelles autorisées. */
export const ALLOWED_TRANSITIONS_API: Record<OrderStatusApi, OrderStatusApi[]> = {
  PENDING: ['CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'POSTPONED', 'CANCELLED', 'UNREACHABLE', 'ON_HOLD'],
  CONFIRMED: ['AWAITING_STOCK', 'AWAITING_PARCEL', 'POSTPONED', 'CANCELLED', 'ON_HOLD', 'STORE_PICKUP'],
  AWAITING_STOCK: ['PENDING', 'CONFIRMED', 'POSTPONED', 'CANCELLED', 'ON_HOLD'],
  AWAITING_PARCEL: ['PENDING', 'CONFIRMED', 'POSTPONED', 'CANCELLED', 'ON_HOLD'],
  AT_FULFILLMENT: ['CANCELLED', 'POSTPONED', 'ON_HOLD'],
  PACKING: ['AWAITING_STOCK', 'AWAITING_PARCEL', 'CONFIRMED', 'POSTPONED', 'CANCELLED', 'ON_HOLD'],
  READY_TO_SHIP: ['CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'POSTPONED', 'CANCELLED', 'ON_HOLD', 'STORE_PICKUP'],
  POSTPONED: ['PENDING', 'CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'CANCELLED', 'UNREACHABLE', 'ON_HOLD'],
  SHIPPED: ['OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'RETURN_IN_TRANSIT', 'CANCELLED', 'PARTIALLY_DELIVERED', 'LOST', 'ON_HOLD'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED', 'RETURN_IN_TRANSIT', 'POSTPONED', 'PARTIALLY_DELIVERED', 'LOST', 'ON_HOLD'],
  DELIVERY_FAILED: ['OUT_FOR_DELIVERY', 'RETURN_IN_TRANSIT', 'DELIVERED', 'CANCELLED', 'POSTPONED', 'LOST', 'ON_HOLD'],
  DELIVERED: ['PAID', 'RETURN_IN_TRANSIT', 'PARTIALLY_DELIVERED', 'ON_HOLD', 'RETURN_REQUESTED', 'EXCHANGE_REQUESTED'],
  PAID: ['RETURN_IN_TRANSIT', 'ON_HOLD', 'RETURN_REQUESTED', 'EXCHANGE_REQUESTED'],
  CANCELLED: ['PENDING', 'POSTPONED', 'CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL'],
  RETURN_IN_TRANSIT: ['RETURNED', 'DELIVERED', 'ON_HOLD', 'RETURN_QC'],
  RETURNED: [],
  UNREACHABLE: ['PENDING', 'CANCELLED', 'ON_HOLD'],
  ON_HOLD: [],
  PARTIALLY_DELIVERED: ['PAID', 'RETURN_IN_TRANSIT', 'ON_HOLD', 'RETURN_REQUESTED'],
  LOST: [],
  STORE_PICKUP: ['DELIVERED', 'CANCELLED', 'ON_HOLD'],
  RETURN_REQUESTED: ['RETURN_IN_TRANSIT', 'DELIVERED', 'ON_HOLD'],
  EXCHANGE_REQUESTED: ['RETURN_REQUESTED', 'DELIVERED', 'ON_HOLD'],
  RETURN_QC: ['RETURNED', 'ON_HOLD'],
}

export function allowedUiTransitions(fromUi: string): string[] {
  const api = UI_TO_API_STATUS[fromUi]
  if (!api) return []
  return (ALLOWED_TRANSITIONS_API[api] ?? [])
    .map((s) => API_TO_UI_STATUS[s])
    .filter(Boolean)
}

export function moneyLabel(amount: number, currency = 'TND') {
  return formatMoney(amount, currency)
}
