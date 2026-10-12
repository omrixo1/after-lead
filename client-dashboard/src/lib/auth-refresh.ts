import { apiFetch } from '@/lib/api'
import {
  getStoredRefreshToken,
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

let refreshInFlight: Promise<string | null> | null = null

export async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = getStoredRefreshToken()
  if (!refreshToken) return null

  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await apiFetch<RefreshResponse>('/auth/refresh', {
          method: 'POST',
          body: JSON.stringify({ refreshToken }),
        })
        const remember = isRememberedSession()
        setStoredToken(res.access_token, remember)
        setStoredAuthUser(res.user, remember)
        return res.access_token
      } catch {
        return null
      } finally {
        refreshInFlight = null
      }
    })()
  }
  return refreshInFlight
}
