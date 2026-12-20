import { apiFetch } from '@/lib/api'
import type { ApiTextRef } from '@/lib/api-text'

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
  grantedScopes?: string[]
  requiredScopes?: string[]
  missingScopes?: string[]
  scopesNeedUpdate?: boolean
  shopifyOfflineToken?: 'expiring' | 'legacy' | null
  shopifyReconnectRequired?: boolean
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
  payload?: unknown
}

export type WebhookDiagnoseCheck = {
  name: string
  ok: boolean
  detail: string
  fix?: string | null
  nameText?: ApiTextRef
  detailText?: ApiTextRef
  fixText?: ApiTextRef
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

export function fetchAppsCatalog(token: string) {
  return apiFetch<AppCatalogItem[]>('/apps/catalog', { token })
}

export function fetchAppConnections(token: string, provider: string, tenantId?: string) {
  const q = new URLSearchParams({ provider })
  if (tenantId) q.set('tenantId', tenantId)
  return apiFetch<AppConnectionRow[]>(`/apps/connections?${q}`, { token })
}

export function fetchAppReceipts(token: string, connectionId: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<WebhookReceiptRow[]>(`/platform/apps/connections/${connectionId}/receipts${q}`, {
    token,
  })
}

export function retryAppReceipt(token: string, connectionId: string, receiptId: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<WebhookReceiptRow>(`/platform/apps/connections/${connectionId}/receipts/${receiptId}/retry${q}`, {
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

export function reauthorizeShopifyConnection(token: string, id: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<{ authorizeUrl: string }>(`/platform/apps/connections/${id}/reauthorize${q}`, {
    method: 'POST',
    token,
  })
}

export function diagnoseShopifyWebhooks(token: string, connectionId: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<{ checks: WebhookDiagnoseCheck[]; generatedAt: string }>(
    `/platform/apps/connections/${connectionId}/diagnose-webhooks${q}`,
    { method: 'POST', token },
  )
}

export function disconnectAppConnection(token: string, id: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<AppConnectionRow>(`/apps/connections/${id}${q}`, {
    method: 'DELETE',
    token,
  })
}

export function fetchAppTenants(token: string) {
  return apiFetch<Array<{ id: string; name: string; slug: string }>>('/platform/apps/tenants', { token })
}

export function fetchShopifyStatus(token: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<ShopifyStatus>(`/apps/shopify/status${q}`, { token })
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
  return apiFetch<ShopifyWebhooksCheck>(`/platform/apps/connections/${connectionId}/webhooks${q}`, { token })
}

export function reregisterConnectionWebhooks(token: string, connectionId: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<ShopifyWebhooksReregister>(
    `/platform/apps/connections/${connectionId}/webhooks/reregister${q}`,
    {
      method: 'POST',
      token,
    },
  )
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
  return apiFetch<{ connectionId: string; installUrl?: string; status: string }>(
    '/platform/apps/shopify/register',
    {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    },
  )
}
