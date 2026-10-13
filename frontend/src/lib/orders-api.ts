import { apiFetch } from '@/lib/api'

export type ApiOrder = {
  id: string
  tenantId: string
  connectionId: string | null
  source: string
  externalId: string | null
  externalNumber: string | null
  status: string
  currency: string
  total: number
  shippingFee: number
  isCod: boolean
  paymentMethod: string | null
  customerName: string
  customerPhone: string
  customerEmail: string | null
  shippingCity: string
  shippingAddress: string
  shippingGov: string | null
  shippingNotes: string | null
  lines: unknown
  externalStatus: string | null
  cancelled: boolean
  cancelFlagged: boolean
  externalChangedAt?: string | null
  externalChangeSummary?: Record<string, unknown> | null
  createdAtExternal: string | null
  createdAt: string
  updatedAt: string
  connection: { id: string; name: string; provider: string } | null
}

export type OrdersListResponse = {
  items: ApiOrder[]
  total: number
  take: number
  skip: number
}

export type OrdersSourcesResponse = {
  connections: Array<{ id: string; name: string; provider: string; status: string }>
  sources: string[]
}

export function fetchOrders(
  token: string,
  params?: {
    tenantId?: string
    status?: string
    connectionId?: string
    source?: string
    q?: string
    take?: number
    skip?: number
  },
) {
  const q = new URLSearchParams()
  if (params?.tenantId) q.set('tenantId', params.tenantId)
  if (params?.status) q.set('status', params.status)
  if (params?.connectionId) q.set('connectionId', params.connectionId)
  if (params?.source) q.set('source', params.source)
  if (params?.q) q.set('q', params.q)
  if (params?.take != null) q.set('take', String(params.take))
  if (params?.skip != null) q.set('skip', String(params.skip))
  const qs = q.toString()
  return apiFetch<OrdersListResponse>(`/orders${qs ? `?${qs}` : ''}`, { token })
}

export function fetchOrderSources(token: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<OrdersSourcesResponse>(`/orders/sources${q}`, { token })
}
