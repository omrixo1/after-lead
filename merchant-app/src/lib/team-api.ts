import { apiFetch } from '@/lib/api'
import type { MembershipRole } from '@/auth/types'

export type TeamMember = {
  id: string
  role: MembershipRole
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

export type TeamInvitation = {
  id: string
  email: string
  role: MembershipRole
  expiresAt: string
  createdAt: string
}

export function fetchTeam(token: string) {
  return apiFetch<{ members: TeamMember[]; invitations: TeamInvitation[] }>('/team', { token })
}

export function inviteTeamMember(
  token: string,
  body: { email: string; role: MembershipRole; teamIds?: string[] },
) {
  return apiFetch<{ id: string; email: string; role: MembershipRole; inviteLink: string }>(
    '/team/invitations',
    { method: 'POST', token, body: JSON.stringify(body) },
  )
}

export function revokeTeamInvitation(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/team/invitations/${id}`, { method: 'DELETE', token })
}

export function updateTeamRole(token: string, membershipId: string, role: MembershipRole) {
  return apiFetch<{ ok: true }>(`/team/${membershipId}/role`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ role }),
  })
}

export function disableTeamMember(token: string, membershipId: string) {
  return apiFetch<{ ok: true }>(`/team/${membershipId}/disable`, { method: 'POST', token })
}

export function enableTeamMember(token: string, membershipId: string) {
  return apiFetch<{ ok: true }>(`/team/${membershipId}/enable`, { method: 'POST', token })
}

export function previewTeamInvitation(token: string) {
  return apiFetch<{
    status: 'pending' | 'expired' | 'used' | 'invalid'
    email: string | null
    tenantName: string | null
    role: MembershipRole | null
  }>(`/team/invitations/preview?token=${encodeURIComponent(token)}`)
}

export function acceptTeamInvitation(body: {
  token: string
  fullName?: string
  password?: string
}) {
  return apiFetch<{ tenantId: string; tenantName: string; role: MembershipRole; email: string }>(
    '/team/invitations/accept',
    { method: 'POST', body: JSON.stringify(body) },
  )
}

// ---------- Utilisateurs & Équipes (Réglages) ----------

export type SettingsUserRow = {
  id: string
  role: MembershipRole
  disabledAt: string | null
  available: boolean
  createdAt: string
  user: {
    id: string
    /** null = technical address (phone-only employee / floor packer): never displayed. */
    email: string | null
    fullName: string | null
    phone: string | null
    status: string
    lastLoginAt: string | null
    /** false = floor packer without app access ("Sans accès app"). */
    hasAppAccess: boolean
    mustChangePassword?: boolean
  }
  teams: Array<{ id: string; name: string }>
  presence: 'ONLINE' | 'PAUSE' | 'OFFLINE'
  backupUserIds: string[]
  /** true = limited to `storeBoutiqueIds`. */
  restrictStores: boolean
  storeBoutiqueIds: string[]
}

export type SettingsInvitationRow = {
  id: string
  email: string
  role: MembershipRole
  teamIds: string[]
  expiresAt: string
  createdAt: string
  teams: Array<{ id: string; name: string }>
}

export function fetchSettingsUsers(token: string) {
  return apiFetch<{
    members: SettingsUserRow[]
    /** Always empty unless the legacy invitation flow is switched on (TEAM_INVITATIONS_ENABLED). */
    invitations: SettingsInvitationRow[]
    invitationsEnabled: boolean
    teams: Array<{ id: string; name: string }>
  }>('/team/users', { token })
}

export function resendInvitation(token: string, id: string) {
  return apiFetch<{ inviteLink: string }>(`/team/invitations/${id}/resend`, { method: 'POST', token })
}

export function deleteTeamMember(token: string, membershipId: string) {
  return apiFetch<{ ok: true }>(`/team/members/${membershipId}`, { method: 'DELETE', token })
}

/**
 * The one employee-creation endpoint (Réglages « Ajouter un employé » and Préparation « Ajouter un préparateur »).
 * With `password`: an active account (phone and/or e-mail + password). Without: a floor preparateur, no app access.
 */
export type EmployeeInput = {
  fullName: string
  phone?: string
  email?: string
  password?: string
  teamIds?: string[]
  role?: MembershipRole
  mustChangePassword?: boolean
}

export function createEmployee(token: string, body: EmployeeInput) {
  return apiFetch<{ ok: true; userId: string; membershipId: string; name: string; phone: string | null }>(
    '/team/employees',
    { method: 'POST', token, body: JSON.stringify(body) },
  )
}

/** « Modifier » : only the fields that changed. `email: ''` clears the e-mail. */
export type EmployeeUpdate = {
  fullName?: string
  phone?: string
  email?: string
  teamIds?: string[]
}

export function updateEmployeeMember(token: string, membershipId: string, body: EmployeeUpdate) {
  return apiFetch<{ ok: true; changed: string[] }>(`/team/members/${membershipId}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function grantMemberAccess(
  token: string,
  membershipId: string,
  body: { phone: string; email?: string; password: string; mustChangePassword?: boolean },
) {
  return apiFetch<{ ok: true }>(`/team/members/${membershipId}/grant-access`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

/** Without `password`, the server generates one and returns it once. */
export function resetMemberPassword(
  token: string,
  membershipId: string,
  body: { password?: string; mustChangePassword?: boolean } = {},
) {
  return apiFetch<{ ok: true; temporaryPassword?: string }>(`/team/members/${membershipId}/reset-password`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function setMemberAvailability(token: string, membershipId: string, available: boolean) {
  return apiFetch<{ ok: true }>(`/team/members/${membershipId}/availability`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ available }),
  })
}

export function setMemberStores(
  token: string,
  membershipId: string,
  body: { restrictStores: boolean; boutiqueIds: string[] },
) {
  return apiFetch<{ ok: true }>(`/team/members/${membershipId}/stores`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function setMemberBackups(token: string, membershipId: string, backupUserIds: string[]) {
  return apiFetch<{ ok: true }>(`/team/members/${membershipId}/backups`, {
    method: 'PATCH',
    token,
    body: JSON.stringify({ backupUserIds }),
  })
}

export type WorkTeamDetailed = {
  id: string
  name: string
  permissions: string[]
  restrictStages: boolean
  members: Array<{ id: string; email: string; fullName: string | null }>
  stageAccess: Array<{ stageId: string; canView: boolean; canManage: boolean }>
}

export function fetchWorkTeamsDetailed(token: string) {
  return apiFetch<{ teams: WorkTeamDetailed[] }>('/team/work-teams', { token })
}

export function saveWorkTeam(
  token: string,
  body: {
    id?: string
    name: string
    memberUserIds: string[]
    permissions: string[]
    restrictStages: boolean
    stageAccess: Array<{ stageId: string; canView: boolean; canManage: boolean }>
  },
) {
  return apiFetch<{ id: string }>(body.id ? `/team/work-teams/${body.id}` : '/team/work-teams', {
    method: body.id ? 'PATCH' : 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function deleteWorkTeam(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/team/work-teams/${id}`, { method: 'DELETE', token })
}

export function createWorkTeamQuick(token: string, name: string) {
  return saveWorkTeam(token, { name, memberUserIds: [], permissions: [], restrictStages: false, stageAccess: [] })
}

export function fetchPresenceSettings(token: string) {
  return apiFetch<{ autoAbsentEnabled: boolean; idleMinutes: number }>('/team/presence-settings', { token })
}

export function savePresenceSettings(token: string, body: { autoAbsentEnabled: boolean; idleMinutes: number }) {
  return apiFetch<{ ok: true }>('/team/presence-settings', {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export type MyAccess = {
  isAdmin: boolean
  permissions: string[]
  stagesUnrestricted: boolean
  stageView: string[] | null
  stageManage: string[] | null
  viewAssignedOnly: boolean
}

const heartbeatInflight = new Map<string, Promise<{ ok: boolean; available?: boolean }>>()

/** Dedupe StrictMode double-mount and visibility + mount firing together. */
export function sendHeartbeat(token: string) {
  const existing = heartbeatInflight.get(token)
  if (existing) return existing
  const pending = apiFetch<{ ok: boolean; available?: boolean }>('/team/heartbeat', {
    method: 'POST',
    token,
  }).finally(() => {
    window.setTimeout(() => heartbeatInflight.delete(token), 500)
  })
  heartbeatInflight.set(token, pending)
  return pending
}

export function fetchMyAccess(token: string) {
  return apiFetch<MyAccess>('/team/my-access', { token })
}

export function fetchMemberAccess(token: string, userId: string) {
  return apiFetch<MyAccess>(`/team/members/${encodeURIComponent(userId)}/access`, { token })
}
