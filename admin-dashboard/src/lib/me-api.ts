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
