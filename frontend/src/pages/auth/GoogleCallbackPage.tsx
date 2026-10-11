import { Loader2 } from 'lucide-react'
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'

import type { AuthUser } from '@/auth/types'
import { homePathForUser, isNoWorkspaceUser, redirectToNoWorkspace } from '@/auth/access'
import {
  setStoredAuthUser,
  setStoredRefreshToken,
  setStoredToken,
} from '@/auth/token-storage'
import { apiFetch, ApiError } from '@/lib/api'

export default function GoogleCallbackPage() {
  const navigate = useNavigate()

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const access_token = params.get('at')
    const refresh_token = params.get('rt')

    window.history.replaceState({}, '', '/auth/google/callback')

    if (!access_token || !refresh_token) {
      navigate('/login?error=google_failed', { replace: true })
      return
    }

    setStoredToken(access_token, true)
    setStoredRefreshToken(refresh_token, true)

    apiFetch<AuthUser>('/auth/me', { token: access_token })
      .then((user) => {
        if (isNoWorkspaceUser(user)) {
          setStoredAuthUser(user, true)
          redirectToNoWorkspace()
          return
        }
        setStoredAuthUser(user, true)
        window.location.replace(homePathForUser(user))
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 403) {
          navigate('/login?error=google_no_tenant', { replace: true })
          return
        }
        navigate('/login?error=google_failed', { replace: true })
      })
  }, [navigate])

  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-2 bg-[#080808] text-sm text-white/60">
      <Loader2 className="size-6 animate-spin text-white/80" aria-hidden />
      Connexion Google…
    </div>
  )
}
