import { ApiError, apiFetch } from '@/lib/api'
import { notifyAccessTokenChange } from '@/auth/token-events'
import {
  getStoredRefreshToken,
  getStoredToken,
  isRememberedSession,
  setStoredAuthUser,
  setStoredToken,
} from '@/auth/token-storage'
import type { AuthUser } from '@/auth/types'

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
  const refreshToken = getStoredRefreshToken()
  if (!refreshToken) return null

  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        // Send current access JWT (may be expired) so the API can backfill
        // AuthSession.tenantId from the token — never from User.tenantId.
        const accessToken = getStoredToken() ?? undefined
        const res = await apiFetch<RefreshResponse>('/auth/refresh', {
          method: 'POST',
          body: JSON.stringify({ refreshToken, ...(accessToken ? { accessToken } : {}) }),
        })
        const remember = isRememberedSession()
        setStoredToken(res.access_token, remember)
        setStoredAuthUser(res.user, remember)
        // Push into AuthProvider + SSE so query closures and streams stop using the stale JWT.
        notifyAccessTokenChange(res.access_token)
        return res.access_token
      } catch (e) {
        // Only the server saying « this refresh token is no good » ends the session.
        if (e instanceof ApiError && (e.status === 400 || e.status === 401 || e.status === 403)) return null
        return REFRESH_UNAVAILABLE
      } finally {
        refreshInFlight = null
      }
    })()
  }
  return refreshInFlight
}
