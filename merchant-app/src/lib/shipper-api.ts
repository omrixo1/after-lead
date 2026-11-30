import { apiFetch } from '@/lib/api'
import type { ExpectedStatusMap, SkippedOrder } from '@/lib/skipped-orders'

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
  deliveryProductExternalId: string | null
  /** Delivery only: send ONE generic parcel (« Colis After Lead ») instead of the real products. */
  genericParcel: boolean
}

export type ShipperAccount = {
  connected: boolean
  accountId?: string
  status?: string
  orgName?: string | null
  warehouse?: { id: string; name: string } | null
  /** Tenant name, sent as store_name when storeName is empty. */
  defaultStoreName?: string
  /** FEATURE_SHIPPER_FULFILLMENT: the 3PL mode can only be chosen when this is true. */
  fulfillmentAvailable?: boolean
  /** The CarrierAccount that makes Shipper a carrier choice (default carrier, orders, label, Expédier). */
  carrierAccount?: { id: string; active: boolean; isDefault: boolean } | null
  /** « Colis After Lead » (AL-PARCEL) known in the Shipper catalog. */
  deliveryProductStatus?: 'ok' | 'missing'
} & Partial<ShipperSettings>

export function fetchShipperAccount(token: string) {
  return apiFetch<ShipperAccount>('/fulfillment/shipper/account', { token })
}

export function connectShipper(token: string, apiKey: string) {
  return apiFetch<{
    accountId: string
    warehouseId: string | null
    orgName: string
    serviceMode: ShipperServiceMode
    carrierAccountId: string | null
    deliveryProduct: { status: 'ok' | 'missing' | 'unchecked'; id: string | null }
  }>('/fulfillment/shipper/connect', {
    token,
    method: 'POST',
    body: JSON.stringify({ apiKey }),
  })
}

export function disconnectShipper(token: string) {
  return apiFetch<{ ok: true }>('/fulfillment/shipper/disconnect', { token, method: 'POST' })
}

export function syncShipper(token: string) {
  return apiFetch<{
    ok: true
    products?: { products: number; linked: number }
    deliveryProduct?: { status: 'ok' | 'missing'; id: string | null }
  }>(
    '/fulfillment/shipper/sync',
    { token, method: 'POST' },
  )
}

export function patchShipperSettings(token: string, body: Partial<ShipperSettings>) {
  return apiFetch<ShipperSettings>('/fulfillment/shipper/settings', {
    token,
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

/** LIVE resolve of « Colis After Lead » (SKU AL-PARCEL) in Shipper’s catalog. */
export function syncShipperDeliveryProduct(token: string) {
  return apiFetch<{ ok: true; deliveryProductExternalId: string }>(
    '/fulfillment/shipper/sync-delivery-product',
    { token, method: 'POST' },
  )
}

export function sendOrdersToShipper(token: string, orderIds: string[], expectedStatus?: ExpectedStatusMap) {
  return apiFetch<{
    results: Array<{ orderId: string; ok: boolean; error?: string }>
    skipped?: SkippedOrder[]
  }>('/fulfillment/shipper/orders/send', {
    token,
    method: 'POST',
    body: JSON.stringify({ orderIds, expectedStatus }),
  })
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

export type ShipperLinkStatus = 'linked' | 'not_created' | 'sku_missing' | 'duplicate'

export type ShipperLinkRow = {
  variantId: string
  productTitle: string
  /** Empty when the variant carries the product's own name (default variant). */
  variantTitle: string
  sku: string | null
  imageUrl: string | null
  status: ShipperLinkStatus
  shipper: { mappingId: string; name: string | null; sku: string | null; manual: boolean } | null
}

export type ShipperLinkTable = {
  rows: ShipperLinkRow[]
  page: number
  pageSize: number
  total: number
  counts: { all: number; linked: number; notCreated: number; skuMissing: number }
  lastProductSyncAt: string | null
}

export type ShipperLinkOption = {
  mappingId: string
  name: string | null
  sku: string | null
  linkedVariantId: string | null
}

/** Each After Lead variant and whether it is linked to a product created on Shipper. */
export function fetchShipperProductLinks(
  token: string,
  query: { search?: string; status?: string; page?: number },
) {
  const params = new URLSearchParams()
  if (query.search?.trim()) params.set('search', query.search.trim())
  if (query.status) params.set('status', query.status)
  if (query.page && query.page > 1) params.set('page', String(query.page))
  const qs = params.toString()
  return apiFetch<ShipperLinkTable>(`/fulfillment/shipper/product-links${qs ? `?${qs}` : ''}`, { token })
}

/** The Shipper catalog as of the last sync (manual-link dropdown). */
export function fetchShipperLinkOptions(token: string) {
  return apiFetch<{ options: ShipperLinkOption[] }>('/fulfillment/shipper/product-links/options', { token })
}

/** Manual link (exception to the SKU match); `mappingId` null removes the link. */
export function setShipperProductLink(token: string, variantId: string, mappingId: string | null) {
  return apiFetch<{ ok: true }>(`/fulfillment/shipper/product-links/${encodeURIComponent(variantId)}`, {
    token,
    method: 'POST',
    body: JSON.stringify({ mappingId }),
  })
}
