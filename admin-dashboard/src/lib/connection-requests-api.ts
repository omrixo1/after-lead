import { apiFetch } from '@/lib/api'

export type ConnectionRequestConflict = {
  id: string
  tenantId: string
  status: string
  tenant?: { name: string; slug: string }
}

export type ConnectionRequestRow = {
  id: string
  tenantId: string
  provider: string
  externalAccountId: string
  status: string
  contactPhone: string | null
  installUrl: string | null
  rejectReason: string | null
  createdAt: string
  readyAt: string | null
  tenant?: { id: string; name: string; slug: string }
  requestedBy?: { id: string; email: string; fullName: string | null }
  setup?: {
    appUrl: string
    redirectUrl: string
    webhookUrl: string
    scopes: string
    checklist: string[]
    webhookTopics?: string[]
    complianceWebhookUrls?: {
      customersDataRequest: string
      customersRedact: string
      shopRedact: string
    }
  }
  whatsappMessage?: string
  conflicts?: ConnectionRequestConflict[]
  connection?: {
    id: string
    status: string
    lastError: string | null
    lastBootResyncError?: string | null
    shopifyOfflineToken?: 'expiring' | 'legacy' | null
    shopifyReconnectRequired?: boolean
  } | null
}

export function fetchConnectionRequests(token: string, status?: string) {
  const q = status ? `?status=${encodeURIComponent(status)}` : ''
  return apiFetch<ConnectionRequestRow[]>(`/platform/apps/requests${q}`, { token })
}

export function fetchConnectionRequestsCount(token: string) {
  return apiFetch<{ count: number }>('/platform/apps/requests/count', { token })
}

export function fetchConnectionRequest(token: string, id: string) {
  return apiFetch<ConnectionRequestRow>(`/platform/apps/requests/${id}`, { token })
}

export function markRequestInProgress(token: string, id: string) {
  return apiFetch(`/platform/apps/requests/${id}/in-progress`, { method: 'POST', token })
}

export function rejectConnectionRequest(token: string, id: string, reason?: string) {
  return apiFetch(`/platform/apps/requests/${id}/reject`, {
    method: 'POST',
    token,
    body: JSON.stringify({ reason }),
  })
}

export function registerFromConnectionRequest(
  token: string,
  id: string,
  body: {
    clientId: string
    clientSecret: string
    name?: string
    protectedCustomerDataRequested: boolean
  },
) {
  return apiFetch<{
    request: ConnectionRequestRow
    installUrl?: string
    whatsappMessage?: string
  }>(`/platform/apps/requests/${id}/register`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function regenerateInstallLink(token: string, id: string) {
  return apiFetch<{
    request: ConnectionRequestRow
    installUrl: string
    installTokenExpiresAt: string
    whatsappMessage?: string
  }>(`/platform/apps/requests/${id}/regenerate-install-link`, {
    method: 'POST',
    token,
  })
}
