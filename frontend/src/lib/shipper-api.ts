import { apiFetch } from '@/lib/api'

export type ShipperAccount = {
  connected: boolean
  accountId?: string
  status?: string
  orgName?: string | null
  warehouse?: { id: string; name: string } | null
  autoSend?: boolean
  preferWhenStock?: boolean
}

export function fetchShipperAccount(token: string) {
  return apiFetch<ShipperAccount>('/fulfillment/shipper/account', { token })
}

export function connectShipper(token: string, apiKey: string) {
  return apiFetch<{ accountId: string; warehouseId: string; orgName: string }>('/fulfillment/shipper/connect', {
    token,
    method: 'POST',
    body: JSON.stringify({ apiKey }),
  })
}

export function disconnectShipper(token: string) {
  return apiFetch<{ ok: true }>('/fulfillment/shipper/disconnect', { token, method: 'POST' })
}

export function syncShipper(token: string) {
  return apiFetch<{ ok: true }>('/fulfillment/shipper/sync', { token, method: 'POST' })
}

export function patchShipperSettings(token: string, body: { autoSend?: boolean; preferWhenStock?: boolean }) {
  return apiFetch<{ autoSend: boolean; preferWhenStock: boolean }>('/fulfillment/shipper/settings', {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export function sendOrdersToShipper(token: string, orderIds: string[]) {
  return apiFetch<{ results: Array<{ orderId: string; ok: boolean; error?: string }> }>(
    '/fulfillment/shipper/orders/send',
    { token, method: 'POST', body: JSON.stringify({ orderIds }) },
  )
}

export function cancelShipperOrder(token: string, orderId: string) {
  return apiFetch<{ ok: true }>(`/fulfillment/shipper/orders/${orderId}/cancel`, { token, method: 'POST' })
}

export function fetchShipperDivisions(token: string) {
  return apiFetch<{
    level1: Array<{ id: number; name: string }>
    level2: Array<{ id: number; name: string; parent_id: number | null }>
  }>('/fulfillment/shipper/divisions', { token })
}

export function fetchShipperUnmapped(token: string) {
  return apiFetch<{
    items: Array<{ id: string; name: string | null; externalSku: string | null; externalVariantId: string }>
  }>('/fulfillment/shipper/unmapped', { token })
}

export function linkShipperProduct(token: string, id: string, variantId: string) {
  return apiFetch<{ ok: boolean }>(`/fulfillment/shipper/unmapped/${id}/link`, {
    token,
    method: 'POST',
    body: JSON.stringify({ variantId }),
  })
}
