import { apiFetch } from '@/lib/api'

export type PlatformInviteStatus = 'invited' | 'active' | 'expired'

export type PlatformTenantListItem = {
  id: string
  name: string
  slug: string
  createdAt: string
  membersCount: number
  connectionsCount: number
  ordersCount: number
  status: PlatformInviteStatus | string
  owner: { id: string; email: string; fullName: string | null } | null
  invitation: {
    id: string
    email: string
    expiresAt: string
    acceptedAt: string | null
    revokedAt: string | null
  } | null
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
  missedByWebhook?: number
  webhookDeliveryFailed?: boolean
  lastError: string | null
  settings?: unknown
  authFailureCount?: number
  grantedScopes?: string[]
  requiredScopes?: string[]
  missingScopes?: string[]
  scopesNeedUpdate?: boolean
  shopifyOfflineToken?: 'expiring' | 'legacy' | null
  shopifyReconnectRequired?: boolean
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

export type PlatformTenantCredentials = {
  loginUrl: string
  email: string
  temporaryPassword: string
  ownerFullName: string | null
  ownerPhone?: string | null
}

export function createPlatformTenant(
  token: string,
  body: {
    name: string
    slug?: string
    ownerEmail: string
    ownerFullName: string
    ownerPhone?: string
    ownerPassword?: string
    warehouseGovernorate: string
    warehouseCity: string
    warehouseAddress: string
  },
) {
  return apiFetch<{
    tenant: { id: string; name: string; slug: string }
    invitation: {
      id: string
      inviteLink: string
      whatsappLink: string | null
      email: string
      expiresAt: string
      emailSent: boolean
      status: PlatformInviteStatus
    } | null
    credentials: PlatformTenantCredentials | null
    whatsappLink: string | null
  }>('/platform/tenants', { method: 'POST', token, body: JSON.stringify(body) })
}

export function resetPlatformOwnerPassword(token: string, tenantId: string, password: string) {
  return apiFetch<{
    loginUrl: string
    email: string
    temporaryPassword: string
    ownerFullName: string | null
    whatsappLink: string | null
  }>(`/platform/tenants/${tenantId}/owner/reset-password`, {
    method: 'POST',
    token,
    body: JSON.stringify({ password }),
  })
}

export type PlatformTenantInvitation = {
  id: string
  email: string
  role: string
  expiresAt: string
  acceptedAt: string | null
  revokedAt: string | null
  createdAt: string
  status: PlatformInviteStatus
  inviteLink: string | null
}

export function fetchPlatformTenantInvitations(token: string, tenantId: string) {
  return apiFetch<PlatformTenantInvitation[]>(`/platform/tenants/${tenantId}/invitations`, {
    token,
  })
}

export function resendPlatformTenantInvitation(
  token: string,
  tenantId: string,
  invitationId: string,
) {
  return apiFetch<{
    id: string
    email: string
    expiresAt: string
    inviteLink: string
    whatsappLink: string | null
    emailSent: boolean
    status: PlatformInviteStatus
  }>(`/platform/tenants/${tenantId}/invitations/${invitationId}/resend`, {
    method: 'POST',
    token,
  })
}

export function revokePlatformTenantInvitation(
  token: string,
  tenantId: string,
  invitationId: string,
) {
  return apiFetch<{ ok: true }>(
    `/platform/tenants/${tenantId}/invitations/${invitationId}/revoke`,
    { method: 'POST', token },
  )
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
