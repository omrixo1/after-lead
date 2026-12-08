import { ApiError, apiFetch } from '@/lib/api'
import { notifyAccessTokenChange } from '@/auth/token-events'
import {
  getStoredToken,
  isRememberedSession,
  setStoredAuthUser,
  setStoredToken,
} from '@/auth/token-storage'
import type { AuthUser } from '@/auth/types'
import { CSRF_HEADER_NAME, hasWebRefreshCookies, readCsrfCookie } from '@/lib/csrf-cookie'

type RefreshResponse = {
  access_token: string
  expiresIn: number
  user: AuthUser
}

/** The refresh could not be checked (server / database unreachable): the session is NOT over. */
export const REFRESH_UNAVAILABLE = 'unavailable' as const
/** New access token, `null` = session really over (log out), or {@link REFRESH_UNAVAILABLE}. */
export type RefreshResult = string | null | typeof REFRESH_UNAVAILABLE

let refreshInFlight: Promise<RefreshResult> | null = null

export async function refreshAccessToken(): Promise<RefreshResult> {
  const cookieRefresh = hasWebRefreshCookies()
  if (!cookieRefresh) return null

  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const accessToken = getStoredToken() ?? undefined
        const csrf = readCsrfCookie()
        const headers = new Headers()
        if (csrf) headers.set(CSRF_HEADER_NAME, csrf)
        const res = await apiFetch<RefreshResponse>('/auth/refresh', {
          method: 'POST',
          headers,
          body: JSON.stringify({ ...(accessToken ? { accessToken } : {}) }),
          credentials: 'include',
        })
        const remember = isRememberedSession()
        setStoredToken(res.access_token, remember)
        setStoredAuthUser(res.user, remember)
        notifyAccessTokenChange(res.access_token)
        return res.access_token
      } catch (e) {
        if (e instanceof ApiError && (e.status === 400 || e.status === 401 || e.status === 403)) {
          return null
        }
        return REFRESH_UNAVAILABLE
      } finally {
        refreshInFlight = null
      }
    })()
  }
  return refreshInFlight
}