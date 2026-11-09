import { apiFetch } from '@/lib/api'

/**
 * Réglages → Intégrations : catalogue généré depuis le registre
 * providers/carriers (backend) et liste unifiée des comptes connectés.
 */

export type IntegrationUiCategory =
  | 'boutiques'
  | 'livraison'
  | 'fulfillment'
  | 'messagerie'
  | 'outils'

export type IntegrationStatus = 'connected' | 'action_required' | 'pending' | 'disconnected'

export type IntegrationCapabilities = {
  orders?: { webhooks?: boolean; reconcile?: boolean; cancel?: boolean }
  catalog?: { sync?: boolean; webhooks?: boolean }
  inventory?: { read?: boolean; webhooks?: boolean; write?: boolean }
  fulfillment?: { push?: boolean }
  webhooks?: boolean
  syncProducts?: boolean
  pushFulfillment?: boolean
}

export type IntegrationCatalogEntry = {
  key: string
  displayName: string
  logo: string
  category: string
  section?: string
  group?: string
  authType: string
  description: string
  comingSoon?: boolean
  capabilities?: IntegrationCapabilities
  setupSteps?: Array<{ title: string; body: string }>
  uiCategory: IntegrationUiCategory
  connectedCount: number
}

export type UnifiedConnectionRow = {
  id: string
  kind: 'app' | 'shipper' | 'carrier'
  name: string
  provider: string
  providerName: string
  logo: string
  uiCategory: IntegrationUiCategory
  account: string
  status: IntegrationStatus
  rawStatus: string
  lastError: string | null
  usedBy: Array<{ kind: string; label: string }>
  createdAt: string
}

export type ConnectionUsageResult = {
  salesChannels: Array<{ id: string; name: string }>
  ordersCount: number
  blockReason: string | null
}

export function fetchIntegrationsCatalog(token: string) {
  return apiFetch<IntegrationCatalogEntry[]>('/apps/integrations/catalog', { token })
}

export function fetchUnifiedConnections(token: string) {
  return apiFetch<UnifiedConnectionRow[]>('/apps/integrations/connections', { token })
}

export function fetchConnectionUsage(token: string, id: string) {
  return apiFetch<ConnectionUsageResult>(`/apps/connections/${id}/usage`, { token })
}

export function testAppConnection(token: string, id: string) {
  return apiFetch<{ ok: boolean; status: string; synced?: number; message: string }>(
    `/apps/connections/${id}/test`,
    { method: 'POST', token },
  )
}
