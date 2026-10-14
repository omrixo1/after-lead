import { apiFetch } from '@/lib/api'

export type ProductListItem = {
  id: string
  title: string
  imageUrl: string | null
  status: string
  variantsCount: number
  skus: string[]
  onHand: number
  reserved: number
  available: number
  lowStock: boolean
  channels: Array<{ id: string; name: string; provider: string }>
  updatedAt: string
}

export function fetchProducts(
  token: string,
  params?: {
    q?: string
    lowStock?: boolean
    outOfStock?: boolean
    unmapped?: boolean
    connectionId?: string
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

export function fetchProductDetail(token: string, id: string) {
  return apiFetch<Record<string, unknown>>(`/inventory/products/${id}`, { token })
}

export function fetchUnmapped(token: string) {
  return apiFetch<
    Array<{
      id: string
      externalVariantId: string
      externalSku: string | null
      externalProductId: string | null
      connection: { id: string; name: string; provider: string }
    }>
  >('/inventory/unmapped', { token })
}

export function syncCatalog(token: string, connectionId: string, importShopifyStock?: boolean) {
  return apiFetch<{ upserted: number }>(`/inventory/catalog/sync/${connectionId}`, {
    method: 'POST',
    token,
    body: JSON.stringify({ importShopifyStock: Boolean(importShopifyStock) }),
  })
}

export function receiveStock(
  token: string,
  body: { lines: Array<{ variantId: string; qty: number }>; reason?: string },
) {
  return apiFetch<{ ok: boolean }>('/inventory/receive', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function fetchStockLevels(token: string, variantIds: string[]) {
  if (!variantIds.length) return Promise.resolve({} as Record<string, { available: number; onHand: number; reserved: number }>)
  return apiFetch<Record<string, { available: number; onHand: number; reserved: number; reorderPoint: number }>>(
    `/inventory/stock/levels?variantIds=${encodeURIComponent(variantIds.join(','))}`,
    { token },
  )
}

export function linkMapping(token: string, mappingId: string, variantId: string) {
  return apiFetch(`/inventory/mappings/${mappingId}/link`, {
    method: 'POST',
    token,
    body: JSON.stringify({ variantId }),
  })
}

export function searchVariants(token: string, q: string) {
  return apiFetch<
    Array<{
      id: string
      sku: string | null
      title: string
      product: { id: string; title: string; imageUrl: string | null }
    }>
  >(`/inventory/variants/search?q=${encodeURIComponent(q)}`, { token })
}
