import { apiFetch } from '@/lib/api'

export type AppCatalogItem = {
  key: string
  displayName: string
  logo: string
  category: 'store' | 'marketplace' | 'sheet' | 'api'
  authType: 'oauth' | 'api_key' | 'webhook_secret'
  description: string
  comingSoon?: boolean
  capabilities: {
    webhooks: boolean
    reconcile: boolean
    pushFulfillment: boolean
    cancel: boolean
    syncProducts: boolean
  }
}

export type AppConnectionRow = {
  id: string
  tenantId: string
  provider: string
  name: string
  externalAccountId: string
  status: 'PENDING' | 'CONNECTED' | 'ERROR' | 'DISCONNECTED'
  lastSyncAt: string | null
  lastError: string | null
  authFailureCount?: number
  createdAt: string
  _count?: { orders: number }
}

export type WebhookReceiptRow = {
  id: string
  eventId: string
  topic: string
  status: string
  attempts: number
  lastError: string | null
  createdAt: string
  processedAt: string | null
}

export type ShopifyStatus = {
  registered: boolean
  connectionId?: string
  status?: string
  name?: string
  externalAccountId?: string
  lastError?: string | null
  installUrl?: string | null
}

let catalogCache: AppCatalogItem[] | null = null
let catalogInflight: Promise<AppCatalogItem[]> | null = null

export function peekAppsCatalog() {
  return catalogCache
}

/** Catalogue mis en cache (statique) — partagé entre pages Apps. */
export function getAppsCatalog(token: string) {
  if (catalogCache) return Promise.resolve(catalogCache)
  if (!catalogInflight) {
    catalogInflight = apiFetch<AppCatalogItem[]>('/apps/catalog', { token })
      .then((rows) => {
        catalogCache = rows
        return rows
      })
      .finally(() => {
        catalogInflight = null
      })
  }
  return catalogInflight
}

export function fetchAppsCatalog(token: string) {
  return getAppsCatalog(token)
}

export function fetchAppConnections(token: string, provider: string, tenantId?: string) {
  const q = new URLSearchParams({ provider })
  if (tenantId) q.set('tenantId', tenantId)
  return apiFetch<AppConnectionRow[]>(`/apps/connections?${q}`, { token })
}

export function fetchAppReceipts(token: string, connectionId: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<WebhookReceiptRow[]>(`/apps/connections/${connectionId}/receipts${q}`, { token })
}

export function retryAppReceipt(token: string, connectionId: string, receiptId: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<WebhookReceiptRow>(`/apps/connections/${connectionId}/receipts/${receiptId}/retry${q}`, {
    method: 'POST',
    token,
  })
}

export function connectApp(
  token: string,
  provider: string,
  body: {
    tenantId?: string
    name?: string
    externalAccountId?: string
    credentials?: Record<string, string>
  },
) {
  return apiFetch<{ connection: AppConnectionRow; redirectUrl?: string }>(`/apps/${provider}/connect`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function syncAppConnection(token: string, id: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<{ ok: true; synced: number }>(`/apps/connections/${id}/sync${q}`, {
    method: 'POST',
    token,
  })
}

export function disconnectAppConnection(token: string, id: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<AppConnectionRow>(`/apps/connections/${id}${q}`, {
    method: 'DELETE',
    token,
  })
}

export function fetchAppTenants(token: string) {
  return apiFetch<Array<{ id: string; name: string; slug: string }>>('/apps/tenants', { token })
}

export function fetchShopifyStatus(token: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<ShopifyStatus>(`/apps/shopify/status${q}`, { token })
}

export type ConnectionRequestView = {
  state:
    | 'NOT_REQUESTED'
    | 'REQUESTED'
    | 'IN_PROGRESS'
    | 'READY_TO_INSTALL'
    | 'CONNECTED'
    | 'ERROR'
    | 'DISCONNECTED'
  request: {
    id: string
    externalAccountId: string
    status: string
    createdAt: string
    installUrl: string | null
    rejectReason: string | null
  } | null
  connection: AppConnectionRow | null
  /** Toutes les boutiques du tenant pour ce provider (multi-store). */
  connections?: AppConnectionRow[]
  installUrl?: string | null
  stats: {
    ordersToday: number
    ordersTotal: number
    recentEvents: Array<{
      id: string
      topic: string
      status: string
      createdAt: string
      processedAt: string | null
    }>
  } | null
}

export function fetchProviderRequest(token: string, provider: string) {
  return apiFetch<ConnectionRequestView>(`/apps/${provider}/request`, { token })
}

export function createConnectionRequest(
  token: string,
  provider: string,
  body: { externalAccountId: string; contactPhone?: string },
) {
  return apiFetch(`/apps/${provider}/request`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function cancelConnectionRequest(token: string, provider: string) {
  return apiFetch(`/apps/${provider}/request`, { method: 'DELETE', token })
}

export function fetchConnectionStates(token: string) {
  return apiFetch<Record<string, string>>('/apps/connection-states', { token })
}

export type ShopifySetupMeta = {
  publicApiUrl: string
  appUrl: string
  redirectUrl: string
  webhookUrl: string
  scopes: string
  allowWebhookSecretMode: boolean
  webhookTopics: string[]
}

export function fetchShopifySetupMeta(token: string) {
  return apiFetch<ShopifySetupMeta>('/apps/shopify/setup-meta', { token })
}

export function fetchConnectionInstallUrl(token: string, connectionId: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<{ installUrl: string }>(`/apps/connections/${connectionId}/install-url${q}`, { token })
}

export type ShopifyWebhookSubscriptionRow = {
  id: string
  topic: string
  callbackUrl: string | null
  format: string | null
  apiVersion: string | null
  createdAt: string | null
}

export type ShopifyWebhooksCheck = {
  expectedCallbackUrl: string
  subscriptions: ShopifyWebhookSubscriptionRow[]
  matchExpected: boolean
}

export type ShopifyWebhooksReregister = {
  callbackUrl: string
  expectedCallbackUrl: string
  ok: boolean
  results: Array<{ topic: string; ok: boolean; errors: string[] }>
  subscriptions: ShopifyWebhookSubscriptionRow[]
}

export function fetchConnectionWebhooks(token: string, connectionId: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<ShopifyWebhooksCheck>(`/apps/connections/${connectionId}/webhooks${q}`, { token })
}

export function reregisterConnectionWebhooks(token: string, connectionId: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<ShopifyWebhooksReregister>(`/apps/connections/${connectionId}/webhooks/reregister${q}`, {
    method: 'POST',
    token,
  })
}

export function registerShopifyApp(
  token: string,
  body: {
    tenantId: string
    shop: string
    clientId: string
    clientSecret: string
    name?: string
    frontendPath?: string
  },
) {
  return apiFetch<{ connectionId: string; installUrl?: string; status: string }>('/apps/shopify/register', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}
