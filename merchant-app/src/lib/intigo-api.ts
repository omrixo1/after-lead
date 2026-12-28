import { apiFetch } from '@/lib/api'

export type IntigoPickupAddress = {
  id: number
  index: number | null
  street_address: string | null
  city_name: string | null
  district_name: string | null
  has_gps: boolean
}

export type IntigoSettings = {
  /** Always `intigo` — After Lead labels are not offered. */
  labelMode: 'intigo'
  /** Production or staging Intigo environment. */
  environment: 'production' | 'staging'
  packageSize: number
  allowHighCod: boolean
  pickupByWarehouse: Record<string, number>
  pickupIdByWarehouse?: Record<string, number>
  pickupLabelByWarehouse?: Record<string, string>
  pickupCityOverrideByWarehouse?: Record<string, number>
  pollingMinutes: number
  lastPolledAt?: string | null
  shopUrl?: string | null
  apiKeyLast4?: string | null
  regionsSyncedAt?: string | null
}

export type IntigoPickupSyncRow = {
  warehouseId: string
  warehouseName: string
  isDefault: boolean
  source: 'warehouse' | 'company' | 'none'
  street: string | null
  city: string | null
  governorate: string | null
  summary: string | null
  status: 'synced' | 'needs_city' | 'needs_address' | 'error'
  intigoPickupIndex: number | null
  intigoPickupId: number | null
  intigoCityId: number | null
  intigoLabel?: string | null
  error?: string
}

export type IntigoWebhookInfo = {
  /** Null when PUBLIC_API_URL is unreachable and no tunnel is configured. */
  url: string | null
  hasSecret: boolean
  lastWebhookAt: string | null
  /** Set when the primary public URL does not reach this API. */
  warning?: 'public_unreachable' | 'public_unreachable_using_tunnel' | null
  activeParcels?: number
  /** True when active parcels exist and no webhook arrived in 24 h. */
  stale?: boolean
}

export type IntigoAccountState =
  | { connected: false; forcedApiBase?: string | null }
  | {
      connected: true
      accountId: string
      name: string
      active: boolean
      isDefault: boolean
      hasCredentials: boolean
      /** Set when the server env `INTIGO_API_BASE` overrides Production/Staging. */
      forcedApiBase?: string | null
      settings: IntigoSettings
      pickupSync?: IntigoPickupSyncRow[]
      webhook?: IntigoWebhookInfo
    }

export type IntigoRegion = {
  id: string
  level: string
  externalId: number
  parentExternalId: number | null
  name: string
  nameAr: string | null
  matchedGov: string | null
  matchedDelegation: string | null
  matchKind: string
}

export type IntigoRelanceResult = {
  ok: boolean
  needsFee?: boolean
  fee?: number | null
  message?: string
  exchangeNid?: string | null
}

export function fetchIntigoAccount(token: string) {
  return apiFetch<IntigoAccountState>('/shipping/intigo/account', { token })
}

export function testIntigoKey(
  token: string,
  apiKey: string,
  environment: 'production' | 'staging' = 'production',
) {
  return apiFetch<{ ok: true; pickups: IntigoPickupAddress[] }>('/shipping/intigo/test', {
    token,
    method: 'POST',
    body: JSON.stringify({ apiKey, environment }),
  })
}

export function connectIntigo(
  token: string,
  apiKey: string,
  opts?: { name?: string; environment?: 'production' | 'staging' },
) {
  return apiFetch<{
    accountId: string
    name: string
    pickups: IntigoPickupAddress[]
    settings: IntigoSettings
  }>('/shipping/intigo/connect', {
    token,
    method: 'POST',
    body: JSON.stringify({
      apiKey,
      name: opts?.name,
      environment: opts?.environment ?? 'production',
    }),
  })
}

export function disconnectIntigo(token: string, accountId: string) {
  return apiFetch<{ ok: true }>(`/shipping/intigo/accounts/${accountId}/disconnect`, {
    token,
    method: 'POST',
    body: '{}',
  })
}

export function patchIntigoSettings(token: string, accountId: string, patch: Partial<IntigoSettings>) {
  return apiFetch<{ settings: IntigoSettings }>(`/shipping/intigo/accounts/${accountId}/settings`, {
    token,
    method: 'PATCH',
    body: JSON.stringify(patch),
  })
}

export function generateIntigoWebhookSecret(token: string, accountId: string) {
  return apiFetch<{ secret: string; url: string | null; warning: string | null }>(
    `/shipping/intigo/accounts/${accountId}/webhook-secret`,
    { token, method: 'POST', body: '{}' },
  )
}

export function testIntigoWebhook(token: string, accountId: string) {
  return apiFetch<{ ok: boolean; reason?: string }>(
    `/shipping/intigo/accounts/${accountId}/webhook-test`,
    { token, method: 'POST', body: '{}' },
  )
}

export function fetchIntigoPickups(token: string, accountId: string) {
  return apiFetch<{ items: IntigoPickupAddress[] }>(
    `/shipping/intigo/accounts/${accountId}/pickup-addresses`,
    { token },
  )
}

export function syncIntigoPickups(
  token: string,
  accountId: string,
  body?: { warehouseId?: string; cityId?: number; cityOverrides?: Record<string, number> },
) {
  return apiFetch<{ items: IntigoPickupSyncRow[]; settings: IntigoSettings }>(
    `/shipping/intigo/accounts/${accountId}/pickup-addresses/sync`,
    {
      token,
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    },
  )
}

export function createIntigoPickup(
  token: string,
  accountId: string,
  body: {
    street_address: string
    city_id: number
    district_id?: number
    neighborhood_id?: number
    is_primary?: boolean
  },
) {
  return apiFetch<IntigoPickupAddress>(`/shipping/intigo/accounts/${accountId}/pickup-addresses`, {
    token,
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function syncIntigoRegions(token: string, accountId: string, neighborhoods = false) {
  return apiFetch<{ cities: number; districts: number; neighborhoods: number; unmatched: number }>(
    `/shipping/intigo/accounts/${accountId}/regions/sync`,
    { token, method: 'POST', body: JSON.stringify({ neighborhoods }) },
  )
}

export function fetchIntigoRegions(token: string, level: 'city' | 'district') {
  return apiFetch<{ items: IntigoRegion[] }>(`/shipping/intigo/regions?level=${level}`, { token })
}

export function fetchIntigoPaymentRequests(token: string, accountId: string) {
  return apiFetch<{ items: Array<Record<string, unknown>> }>(
    `/shipping/intigo/accounts/${accountId}/finance/payment-requests`,
    { token },
  )
}

export function createIntigoPaymentRequest(
  token: string,
  accountId: string,
  body: { payment_type: number; warehouse_id?: number },
) {
  return apiFetch<Record<string, unknown>>(
    `/shipping/intigo/accounts/${accountId}/finance/payment-request`,
    { token, method: 'POST', body: JSON.stringify(body) },
  )
}

function orderAction<T = { ok: true; message: string }>(
  token: string,
  orderId: string,
  action: string,
  body: Record<string, unknown> = {},
  method: 'POST' | 'PATCH' = 'POST',
) {
  return apiFetch<T>(`/shipping/intigo/orders/${orderId}/${action}`, {
    token,
    method,
    body: JSON.stringify(body),
  })
}

export function intigoCancel(token: string, orderId: string) {
  return orderAction(token, orderId, 'cancel')
}

export function intigoChangeAddress(
  token: string,
  orderId: string,
  body: { address: string; city_id?: number; district_id?: number; neighborhood_id?: number },
) {
  return orderAction(token, orderId, 'change-address', body)
}

export function intigoChangePhone(token: string, orderId: string, phone: string) {
  return orderAction(token, orderId, 'change-phone', { phone })
}

export function intigoChangePrice(token: string, orderId: string, price: number) {
  return orderAction(token, orderId, 'change-price', { price })
}

export function intigoPatchParcel(token: string, orderId: string, patch: Record<string, unknown>) {
  return orderAction(token, orderId, '', patch, 'PATCH')
}

export function intigoRelance(
  token: string,
  orderId: string,
  acceptFee: boolean,
  fee?: number | null,
) {
  return orderAction<IntigoRelanceResult>(token, orderId, 'relance', {
    accept_fee: acceptFee,
    ...(fee != null && Number.isFinite(fee) ? { fee } : {}),
  })
}

export function intigoReportDelay(token: string, orderId: string, reason?: string) {
  return orderAction(token, orderId, 'report-delay', reason ? { reason } : {})
}

export function intigoReroute(
  token: string,
  orderId: string,
  body: {
    client_name: string
    client_phone: string
    address: string
    city_id: number
    price: number
  },
) {
  return orderAction(token, orderId, 'reroute', body)
}

export function intigoExchange(
  token: string,
  orderId: string,
  body: { exchange_price: number; description: string; pickup_index?: number },
) {
  return orderAction<IntigoRelanceResult>(token, orderId, 'exchange', body)
}
