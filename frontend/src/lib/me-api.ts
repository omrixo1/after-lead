import type { AuthUser } from '@/auth/types'
import { apiFetch } from '@/lib/api'

export const USER_PREFERENCES_STALE_MS = 5 * 60 * 1000

export const userPreferencesQueryKey = ['users', 'me', 'preferences'] as const

export type UserPreferences = {
  weeklyDigest: boolean
  securityAlerts: boolean
  locale: string
  timezone: string
  fontScale: 'small' | 'normal' | 'large'
  cardDensity: 'compact' | 'comfortable'
  sidebarSize: 'small' | 'normal' | 'wide'
  contentWidth: 'compact' | 'wide' | 'full'
  /** Apparence personnelle (objet partiel assaini, clés absentes = héritées). */
  appearance: Record<string, unknown>
}

export type SessionRow = {
  id: string
  createdAt: string
  userAgent: string | null
  ip: string | null
  current: boolean
}

export function getPreferences(token: string) {
  return apiFetch<UserPreferences>('/users/me/preferences', { token })
}

export function patchPreferences(token: string, patch: Partial<UserPreferences>) {
  return apiFetch<UserPreferences>('/users/me/preferences', {
    method: 'PATCH',
    body: JSON.stringify(patch),
    token,
  })
}

export function getWorkspaceAppearance(token: string) {
  return apiFetch<{ appearance: Record<string, unknown> }>('/users/me/workspace-appearance', {
    token,
  })
}

export function patchWorkspaceAppearance(
  token: string,
  appearance: Record<string, unknown>,
) {
  return apiFetch<{ appearance: Record<string, unknown> }>('/users/me/workspace-appearance', {
    method: 'PATCH',
    body: JSON.stringify({ appearance }),
    token,
  })
}

export function patchEmail(token: string, email: string, currentPassword: string) {
  return apiFetch<AuthUser>('/users/me/email', {
    method: 'PATCH',
    body: JSON.stringify({ email, currentPassword }),
    token,
  })
}

export function patchProfile(
  token: string,
  body: Partial<{ email: string; fullName: string }> & { currentPassword: string },
) {
  return apiFetch<AuthUser>('/users/me/profile', {
    method: 'PATCH',
    body: JSON.stringify(body),
    token,
  })
}

export function patchPassword(token: string, currentPassword: string, newPassword: string) {
  return apiFetch<{ ok: true }>('/users/me/password', {
    method: 'PATCH',
    body: JSON.stringify({ currentPassword, newPassword }),
    token,
  })
}

export function getSessions(token: string) {
  return apiFetch<SessionRow[]>('/users/me/sessions', { token })
}

export function revokeSession(token: string, sessionId: string) {
  return apiFetch<void>(`/users/me/sessions/${sessionId}`, {
    method: 'DELETE',
    token,
  })
}

export function revokeOtherSessions(token: string) {
  return apiFetch<void>('/users/me/sessions/others', {
    method: 'DELETE',
    token,
  })
}
