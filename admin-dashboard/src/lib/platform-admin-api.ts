import type { PlatformPermission, PlatformRole } from '@/auth/types'
import { apiFetch } from '@/lib/api'

export type PlatformAdminRow = {
  id: string
  email: string
  fullName: string | null
  phone?: string | null
  platformRole: Exclude<PlatformRole, null>
  status: 'ACTIVE' | 'DISABLED' | 'INVITED'
  lastLoginAt: string | null
  createdAt: string
  permissions: PlatformPermission[]
}

export type PlatformInvitationRow = {
  id: string
  email: string
  fullName: string | null
  permissions: PlatformPermission[]
  expiresAt: string
  createdAt: string
  expired: boolean
  invitedBy: { email: string; fullName: string | null }
}

export type CreatedInvitation = {
  id: string
  email: string
  fullName: string | null
  permissions: PlatformPermission[]
  expiresAt: string
  inviteLink: string
  emailSent: boolean
}

export type AuditLogRow = {
  id: string
  actorUserId: string | null
  action: string
  targetType: string | null
  targetId: string | null
  metadata: unknown
  ip: string | null
  userAgent: string | null
  createdAt: string
  actor: { email: string; fullName: string | null } | null
}

export const PLATFORM_PERMISSIONS: { id: PlatformPermission; label: string }[] = [
  { id: 'TENANTS_READ', label: 'Lire les espaces' },
  { id: 'TENANTS_MANAGE', label: 'Gérer les espaces' },
  { id: 'USERS_READ', label: 'Lire les admins' },
  { id: 'USERS_MANAGE', label: 'Gérer les utilisateurs' },
  { id: 'BILLING_READ', label: 'Lire la facturation' },
  { id: 'BILLING_MANAGE', label: 'Gérer la facturation' },
  { id: 'AUDIT_READ', label: 'Lire le journal' },
]

export function listPlatformAdmins(token: string) {
  return apiFetch<PlatformAdminRow[]>('/platform/admins', { token })
}

export function createPlatformInvitation(
  token: string,
  body: { email: string; name: string; permissions: PlatformPermission[] },
) {
  return apiFetch<CreatedInvitation>('/platform/admins/invitations', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function createPlatformUser(
  token: string,
  body: { email: string; name: string; password: string; phone?: string; permissions: PlatformPermission[] },
) {
  return apiFetch<PlatformAdminRow>('/platform/admins', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function listPlatformInvitations(token: string) {
  return apiFetch<PlatformInvitationRow[]>('/platform/admins/invitations', { token })
}

export function revokePlatformInvitation(token: string, id: string) {
  return apiFetch<{ id: string; revoked: boolean }>(`/platform/admins/invitations/${id}`, {
    method: 'DELETE',
    token,
  })
}

export function replacePlatformPermissions(token: string, id: string, permissions: PlatformPermission[]) {
  return apiFetch<PlatformAdminRow>(`/platform/admins/${id}/permissions`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ permissions }),
  })
}

export function setPlatformAdminEnabled(token: string, id: string, enabled: boolean) {
  return apiFetch<PlatformAdminRow>(`/platform/admins/${id}/${enabled ? 'enable' : 'disable'}`, {
    method: 'POST',
    token,
  })
}

export function acceptPlatformInvitation(body: { token: string; name: string; password: string }) {
  return apiFetch<{ id: string; email: string }>('/platform/invitations/accept', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function listPlatformAuditLogs(
  token: string,
  query: { actorUserId?: string; action?: string; from?: string; to?: string; page?: number },
) {
  const params = new URLSearchParams()
  if (query.actorUserId) params.set('actorUserId', query.actorUserId)
  if (query.action) params.set('action', query.action)
  if (query.from) params.set('from', query.from)
  if (query.to) params.set('to', query.to)
  if (query.page) params.set('page', String(query.page))
  const suffix = params.size ? `?${params.toString()}` : ''
  return apiFetch<{ items: AuditLogRow[]; page: number; pageSize: number; total: number }>(
    `/platform/audit-logs${suffix}`,
    { token },
  )
}
