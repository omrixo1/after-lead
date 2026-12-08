import type { AuthUser } from '@/auth/types'
import { notifyAccessTokenChange } from '@/auth/token-events'
import {
  clearLegacyWebAuthTokensFromStorage,
  clearStoredToken,
  getLegacyWebRefreshToken,
  getStoredToken,
  isRememberedSession,
  setStoredAuthUser,
  setStoredToken,
} from '@/auth/token-storage'
import { ApiError, apiFetch } from '@/lib/api'
import { REFRESH_UNAVAILABLE, type RefreshResult } from '@/lib/auth-refresh'
import { hasWebRefreshCookies } from '@/lib/csrf-cookie'

type RefreshResponse = {
  access_token: string
  expiresIn: number
  user: AuthUser
}

export type LegacyRefreshMigrateResult = RefreshResult | 'skipped'

/** One-time migration: Web Storage refresh → httpOnly cookie before cookie-only refresh. */
export async function tryMigrateLegacyWebRefresh(): Promise<LegacyRefreshMigrateResult> {
  const refreshToken = getLegacyWebRefreshToken()
  if (!refreshToken) return 'skipped'
  if (hasWebRefreshCookies()) return 'skipped'

  try {
    const accessToken = getStoredToken() ?? undefined
    const res = await apiFetch<RefreshResponse>('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({
        refreshToken,
        ...(accessToken ? { accessToken } : {}),
      }),
      credentials: 'include',
    })
    const remember = isRememberedSession()
    setStoredToken(res.access_token, remember)
    setStoredAuthUser(res.user, remember)
    clearLegacyWebAuthTokensFromStorage()
    notifyAccessTokenChange(res.access_token)
    return res.access_token
  } catch (e) {
    if (e instanceof ApiError && (e.status === 400 || e.status === 401 || e.status === 403)) {
      clearStoredToken()
      return null
    }
    return REFRESH_UNAVAILABLE
  }
}