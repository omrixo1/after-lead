import { apiFetch } from '@/lib/api'
import { getApiFetchBase } from '@/lib/api-base'

export type OrderStatusApi =
  | 'PENDING'
  | 'CONFIRMED'
  | 'AWAITING_STOCK'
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

export type OrderListItem = {
  id: string
  externalNumber: string | null
  source: string
  connection: { id: string; name: string; provider: string } | null
  customerName: string
  phone: string
  phoneE164: string
  governorate: string | null
  city: string
  address: string
  total: number
  currency: string
  shippingFee: number
  isCod: boolean
  warehouseId?: string | null
  warehouse?: { id: string; name: string; code: string | null } | null
  linesSummary: {
    title: string
    count: number
    qty: number
    imageUrl?: string | null
    variantId?: string | null
    mappingStatus?: string | null
  }
  status: OrderStatusApi
  confirmedAt?: string | null
  carrier?: string | null
  trackingNumber?: string | null
  carrierStatusRaw?: string | null
  carrierUpdatedAt?: string | null
  deliveryAttempts?: number
  shipmentSyncedAt?: string | null
  labelPrintedAt?: string | null
  printCount?: number
  pickupDate?: string | null
  createdAt: string
  updatedAt: string
  externalChangedAt: string | null
}

export type OrderDetail = OrderListItem & {
  customerEmail: string | null
  shippingNotes: string | null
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
  statusHistory: Array<{
    id: string
    fromStatus: OrderStatusApi | null
    toStatus: OrderStatusApi
    actorUserId: string | null
    reason: string | null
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
    imageUrl: string | null
    sku: string | null
    variantId?: string | null
    mappingStatus?: 'MAPPED' | 'UNMAPPED'
  }>
}

export type OrdersListResponse = {
  items: OrderListItem[]
  total: number
  page: number
  pageSize: number
  pageCount: number
}

export type OrdersCountsResponse = {
  all: number
  returns: number
  byStatus: Record<OrderStatusApi, number>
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
  stockKind?: 'confirmed' | 'uncalled' | 'all'
  connectionId?: string
  source?: string
  q?: string
  governorate?: string
  city?: string
  product?: string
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

export function fetchOrderCounts(token: string, params?: Omit<OrdersQuery, 'status' | 'page' | 'pageSize' | 'sort' | 'sortDir' | 'stockKind'>) {
  return apiFetch<OrdersCountsResponse>(`/orders/counts${qs(params)}`, { token })
}

export function fetchOrderSources(token: string) {
  return apiFetch<OrdersSourcesResponse>('/orders/sources', { token })
}

export function fetchOrderDetail(token: string, id: string) {
  return apiFetch<OrderDetail>(`/orders/${id}`, { token })
}

export function patchOrderStatus(
  token: string,
  id: string,
  status: OrderStatusApi,
  reason?: string,
  extra?: {
    source?: 'table' | 'drawer' | 'bulk'
    returnDecisions?: Array<{
      lineIndex?: number
      variantId?: string
      mode: 'RETURN_IN' | 'DAMAGED'
    }>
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
      returnDecisions: extra?.returnDecisions,
    }),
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
    customerEmail?: string
    shippingCity?: string
    shippingAddress?: string
    shippingGov?: string
    shippingNotes?: string
    currency?: string
    total: number
    shippingFee?: number
    isCod?: boolean
    lines: Array<{
      title: string
      quantity: number
      unitPrice: number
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

export function deleteOrder(token: string, id: string) {
  return apiFetch<{ ok: boolean }>(`/orders/${id}`, { method: 'DELETE', token })
}

/** SSE Commandes — events orders.created / orders.updated. */
export function openOrdersStream(
  token: string,
  handlers: {
    onChange: (payload: { type: string; orderId?: string }) => void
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
          (eventName === 'orders.created' || eventName === 'orders.updated')
        ) {
          try {
            const data = JSON.parse(line.slice(5).trim()) as { type?: string; orderId?: string }
            handlers.onChange({ type: eventName, orderId: data.orderId })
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
}

export const API_TO_UI_STATUS: Record<OrderStatusApi, string> = {
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  AWAITING_STOCK: 'stock',
  PACKING: 'packing',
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
}

export function moneyLabel(amount: number, currency = 'TND') {
  return `${amount.toFixed(3)} ${currency}`
}
