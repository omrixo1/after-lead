import { apiFetch } from '@/lib/api'

export type AppCatalogItem = {
  key: string
  displayName: string
  logo: string
  category: 'store' | 'marketplace' | 'sheet' | 'api' | 'carrier' | 'fulfillment'
  section?: 'store' | 'fulfillment'
  group?: 'channel' | 'carrier' | 'internal' | 'center'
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

export type CatalogConnectionBadge = {
  state: string
  count: number
  label: string | null
  lastSyncAt: string | null
}

export type AppConnectionRow = {
  id: string
  tenantId: string
  provider: string
  name: string
  externalAccountId: string
  status: 'PENDING' | 'CONNECTED' | 'ERROR' | 'DISCONNECTED'
  lastSyncAt: string | null
  lastWebhookAt?: string | null
  lastReconciledAt?: string | null
  lastError: string | null
  authFailureCount?: number
  createdAt: string
  updatedAt?: string
  _count?: { orders: number }
  ordersToday?: number
  grantedScopes?: string[]
  requiredScopes?: string[]
  missingScopes?: string[]
  scopesNeedUpdate?: boolean
}

/** Carte santé marchand — pas de receipts / topics / diagnostics. */
export type MerchantConnectionCard = {
  id: string
  name: string
  externalAccountId: string
  status: AppConnectionRow['status']
  displayStatus: 'connected' | 'sync_late' | 'disconnected' | 'action_required'
  health: 'ok' | 'sync_slow' | 'action_required' | 'disconnected' | 'error'
  healthMessage: string
  lastUpdatedAt: string | null
  ordersToday: number
  ordersTotal: number
  productsSynced: number
  needsReconnect: boolean
  lastError?: string | null
  webhookWarning?: string | null
  missedByWebhook: number
}

export type ShopifyStatus = {
  registered: boolean
  connectionId?: string
  status?: string
  name?: string
  externalAccountId?: string
  health?: string | null
  installUrl?: string | null
}

let catalogCache: AppCatalogItem[] | null = null
let catalogInflight: Promise<AppCatalogItem[]> | null = null

export function peekAppsCatalog() {
  return catalogCache
}

/** Catalogue mis en cache (statique) — partagé entre pages Apps. */
export function getAppsCatalog(token: string) {
  if (catalogCache?.some((row) => !row.section)) catalogCache = null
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

/** Reconnecter (DISCONNECTED / token invalide) — lien stable ou préparation admin. */
export function reauthorizeShopifyConnection(token: string, id: string) {
  return apiFetch<{
    installUrl?: string
    authorizeUrl?: string
    needsAdminPrep?: boolean
    message?: string
  }>(`/apps/connections/${id}/reauthorize`, {
    method: 'POST',
    token,
  })
}

export function disconnectAppConnection(
  token: string,
  id: string,
  tenantId?: string,
  opts?: { force?: boolean },
) {
  const params = new URLSearchParams()
  if (tenantId) params.set('tenantId', tenantId)
  if (opts?.force) params.set('force', 'true')
  const q = params.toString() ? `?${params.toString()}` : ''
  return apiFetch<AppConnectionRow>(`/apps/connections/${id}${q}`, {
    method: 'DELETE',
    token,
  })
}

export function deleteAppConnection(token: string, id: string) {
  return apiFetch<{ ok: true; id: string; shop: string }>(
    `/apps/connections/${id}?purge=true`,
    { method: 'DELETE', token },
  )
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
  /** Boutique courante (santé marchand). */
  store: MerchantConnectionCard | null
  /** Toutes les boutiques (liste seulement si 2+). */
  stores: MerchantConnectionCard[]
  installUrl?: string | null
  /** @deprecated technique — toujours null côté API marchand. */
  connection: null
  connections: []
  stats: null
}

export function fetchProviderRequest(token: string, provider: string) {
  return apiFetch<ConnectionRequestView>(`/apps/${provider}/request`, { token })
}

export function createConnectionRequest(
  token: string,
  provider: string,
  body: { externalAccountId: string; contactPhone?: string; acknowledgeLookalike?: boolean },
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
  return apiFetch<Record<string, CatalogConnectionBadge>>('/apps/connection-states', { token })
}

export function fetchConnectionInstallUrl(token: string, connectionId: string, tenantId?: string) {
  const q = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : ''
  return apiFetch<{ installUrl: string }>(`/apps/connections/${connectionId}/install-url${q}`, { token })
}

export type ShopifyConnectionHealth = {
  connectionId: string
  shop: string
  status: string
  scopes: { granted: string[]; required: string[]; missing: string[]; writeInventory: boolean; ok: boolean }
  webhooks: {
    routing: 'connection' | 'shared'
    expectedCallbackUrl: string
    sharedCallbackUrl: string
    lastRegisteredCallbackUrl: string | null
    registeredOk: boolean
    live: boolean
    liveError: string | null
    topics: Array<{ topic: string; registered: boolean | null; callbackUrl: string | null }>
    lastWebhookAt: string | null
    lastBootResyncError: string | null
  }
  apiVersion: {
    version: string
    supportedUntil: string | null
    daysLeft: number | null
    state: 'ok' | 'soon' | 'expired' | 'unknown'
  }
  sync: {
    lastSyncAt: string | null
    lastReconciledAt: string | null
    lastError: string | null
    lastReconcileError: string | null
  }
}

export function fetchShopifyHealth(token: string, connectionId: string, live = false) {
  return apiFetch<ShopifyConnectionHealth>(
    `/apps/connections/${connectionId}/health${live ? '?live=true' : ''}`,
    { token },
  )
}

export function migrateShopifyWebhooks(token: string, connectionId: string) {
  return apiFetch<{ callbackUrl: string; ok: boolean }>(`/apps/connections/${connectionId}/webhooks/migrate`, {
    token,
    method: 'POST',
  })
}

export function reregisterShopifyWebhooks(token: string, connectionId: string) {
  return apiFetch<{ callbackUrl: string; ok: boolean }>(
    `/apps/connections/${connectionId}/webhooks/reregister`,
    { token, method: 'POST' },
  )
}
