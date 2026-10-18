import { apiFetch } from '@/lib/api'

export type PlatformTenantListItem = {
  id: string
  name: string
  slug: string
  createdAt: string
  membersCount: number
  connectionsCount: number
  ordersCount: number
  status: string
  owner: { id: string; email: string; fullName: string | null } | null
}

export type PlatformTenantDetail = {
  id: string
  name: string
  slug: string
  createdAt: string
  updatedAt: string
  _count: { memberships: number; appConnections: number; orders: number }
}

export type PlatformTenantMember = {
  id: string
  role: string
  disabledAt: string | null
  createdAt: string
  user: {
    id: string
    email: string
    fullName: string | null
    status: string
    lastLoginAt: string | null
  }
}

export function fetchPlatformTenants(token: string) {
  return apiFetch<PlatformTenantListItem[]>('/platform/tenants', { token })
}

export function fetchPlatformTenant(token: string, id: string) {
  return apiFetch<PlatformTenantDetail>(`/platform/tenants/${id}`, { token })
}

export function fetchPlatformTenantMembers(token: string, id: string) {
  return apiFetch<PlatformTenantMember[]>(`/platform/tenants/${id}/members`, { token })
}

export type PlatformTenantConnection = {
  id: string
  provider: string
  name: string
  status: string
  externalAccountId: string
  lastSyncAt: string | null
  lastWebhookAt?: string | null
  lastReconciledAt?: string | null
  lastError: string | null
  authFailureCount?: number
  grantedScopes?: string[]
  requiredScopes?: string[]
  missingScopes?: string[]
  scopesNeedUpdate?: boolean
  _count?: { orders: number }
}

export function fetchPlatformTenantConnections(token: string, id: string) {
  return apiFetch<PlatformTenantConnection[]>(`/platform/tenants/${id}/connections`, { token })
}

export function fetchPlatformTenantActivity(token: string, id: string) {
  return apiFetch<{
    total: number
    rows: Array<{
      id: string
      action: string
      description: string
      createdAt: string
      actorUserId: string | null
    }>
  }>(`/platform/tenants/${id}/activity`, { token })
}

export function createPlatformTenant(
  token: string,
  body: { name: string; slug?: string; ownerEmail: string; ownerFullName?: string },
) {
  return apiFetch<{
    tenant: { id: string; name: string; slug: string }
    invitation: { inviteLink: string; email: string; expiresAt: string }
  }>('/platform/tenants', { method: 'POST', token, body: JSON.stringify(body) })
}

export function disablePlatformTenantMember(token: string, tenantId: string, membershipId: string) {
  return apiFetch<{ ok: true }>(`/platform/tenants/${tenantId}/members/${membershipId}/disable`, {
    method: 'POST',
    token,
  })
}

export function enablePlatformTenantMember(token: string, tenantId: string, membershipId: string) {
  return apiFetch<{ ok: true }>(`/platform/tenants/${tenantId}/members/${membershipId}/enable`, {
    method: 'POST',
    token,
  })
}
