import { apiFetch } from '@/lib/api'
import type { MembershipRole } from '@/auth/types'

export type TeamMember = {
  id: string
  role: MembershipRole
  disabledAt: string | null
  dailyConfirmationGoal?: number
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

export function inviteTeamMember(token: string, body: { email: string; role: MembershipRole }) {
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
