import { apiFetch } from '@/lib/api'

export type ReturnOrderRow = {
  id: string
  universalOrderId: string | null
  sourceOrderId: string
  sourceOrderNumber: string | null
  customerName: string | null
  customerPhone: string | null
  totalPriceTnd: number
  currency: string
  erpStatus: string | null
  isCod: boolean
  returnedAt: string
  returnReason: string | null
  markedByName: string | null
  driverName: string | null
  channel: {
    type: string
    shopDomain: string | null
    name: string
  }
  cod: {
    status: string
    internalDeliveryStatus: string | null
  } | null
  packPick: {
    id: string
    status: string
    fulfillmentType: string
  } | null
  returnReceivedAt: string | null
  returnReceiptCondition: 'SELLABLE' | 'DAMAGED' | null
  stockReintegrated: boolean
  fulfillmentCenter: boolean
}

export type ReturnReceiptCondition = 'SELLABLE' | 'DAMAGED'

export type ReturnsSummary = {
  returnedCount: number
  returnedValueTnd: number
  pendingReceiptCount: number
  receivedAtWarehouseCount: number
}

export type ConfirmReturnReceivedResult = {
  orderId: string
  returnReceivedAt: string
  returnReceiptCondition: ReturnReceiptCondition
  stockApplied: boolean
  stockWarning: boolean
}

export type ReturnsOrdersResponse = {
  items: ReturnOrderRow[]
  total: number
  page: number
  limit: number
}

export function getReturnsSummary(token: string, shopDomain?: string, warehouseId?: string) {
  const q = new URLSearchParams()
  if (shopDomain?.trim()) q.set('shopDomain', shopDomain.trim())
  if (warehouseId?.trim()) q.set('warehouseId', warehouseId.trim())
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<ReturnsSummary>(`/returns/summary${suffix}`, { token })
}

export function listReturnsOrders(
  token: string,
  params?: {
    shopDomain?: string
    warehouseId?: string
    search?: string
    received?: 'pending' | 'received' | 'all'
    page?: number
    limit?: number
  },
) {
  const q = new URLSearchParams()
  if (params?.shopDomain) q.set('shopDomain', params.shopDomain)
  if (params?.warehouseId?.trim()) q.set('warehouseId', params.warehouseId.trim())
  if (params?.search?.trim()) q.set('search', params.search.trim())
  if (params?.received && params.received !== 'all') q.set('received', params.received)
  if (params?.page != null) q.set('page', String(params.page))
  if (params?.limit != null) q.set('limit', String(params.limit))
  const suffix = q.toString() ? `?${q}` : ''
  return apiFetch<ReturnsOrdersResponse>(`/returns/orders${suffix}`, { token })
}

export function confirmReturnReceived(
  token: string,
  orderId: string,
  condition: ReturnReceiptCondition = 'SELLABLE',
) {
  return apiFetch<ConfirmReturnReceivedResult>(
    `/returns/orders/${encodeURIComponent(orderId)}/confirm-received`,
    { token, method: 'POST', body: JSON.stringify({ condition }) },
  )
}

export type ConfirmReturnReceivedBulkResult = {
  results: Array<
    | ({ orderId: string; ok: true } & ConfirmReturnReceivedResult)
    | { orderId: string; ok: false; error: string }
  >
}

export function confirmReturnReceivedBulk(
  token: string,
  orderIds: string[],
  condition: ReturnReceiptCondition = 'SELLABLE',
) {
  return apiFetch<ConfirmReturnReceivedBulkResult>('/returns/orders/confirm-received-bulk', {
    token,
    method: 'POST',
    body: JSON.stringify({ orderIds, condition }),
  })
}

export type MarkReturnableOrder = {
  id: string
  sourceOrderId: string
  sourceOrderNumber: string | null
  status: string
  customerName: string | null
  customerPhone: string | null
  totalPriceTnd: number
  currency: string
  fulfillmentType: string | null
  packPickStatus: string | null
  carrierName: string | null
  isExternalCarrier: boolean
}

export function findMarkReturnableOrders(
  token: string,
  shopDomain: string,
  search: string,
) {
  const q = new URLSearchParams({ shopDomain, search: search.trim() })
  return apiFetch<MarkReturnableOrder[]>(`/returns/mark-returnable?${q}`, { token })
}

export function markOrderReturned(token: string, orderId: string, reason: string) {
  return apiFetch<{ orderId: string; status: string }>(
    `/returns/orders/${encodeURIComponent(orderId)}/mark-returned`,
    { token, method: 'POST', body: JSON.stringify({ reason }) },
  )
}

export function getReturnsHasActive(token: string, tenantId?: string | null) {
  const q = tenantId?.trim() ? `?tenantId=${encodeURIComponent(tenantId.trim())}` : ''
  return apiFetch<{ hasActive: boolean }>(`/returns/has-active${q}`, { token })
}
