import { apiFetch } from '@/lib/api'

export type ShipperServiceMode = 'FULFILLMENT' | 'DELIVERY_ONLY'
export type ShipperConfirmationBy = 'AFTER_LEAD' | 'PROVIDER'
export type ShipperSendTrigger = 'ON_CONFIRMATION' | 'MANUAL' | 'ON_STAGE'

export type ShipperSettings = {
  preferWhenStock: boolean
  serviceMode: ShipperServiceMode
  confirmationBy: ShipperConfirmationBy
  sendTrigger: ShipperSendTrigger
  sendStageId: string | null
  autoFulfill: boolean
  storeName: string | null
}

export type ShipperAccount = {
  connected: boolean
  accountId?: string
  status?: string
  orgName?: string | null
  warehouse?: { id: string; name: string } | null
  /** Tenant name, sent as store_name when storeName is empty. */
  defaultStoreName?: string
  lastProductSyncAt?: string | null
  lastStockSyncAt?: string | null
} & Partial<ShipperSettings>

/** A Shipper account exists on this workspace (connected or in error), as opposed to none / disconnected. */
export function hasShipperAccount(account: ShipperAccount | null | undefined): boolean {
  return Boolean(account?.accountId) && account?.status !== 'DISCONNECTED'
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

/** Checks the stored key against Shipper (server-side; the key is never sent back). */
export function testShipperAccount(token: string) {
  return apiFetch<{ ok: true; country: string }>('/fulfillment/shipper/account/test', { token, method: 'POST' })
}

export function patchShipperSettings(token: string, body: Partial<ShipperSettings>) {
  return apiFetch<ShipperSettings>('/fulfillment/shipper/settings', {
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
