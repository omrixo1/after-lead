import { toast } from '@afterlead/ui'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'

import { AuthContext, type AuthStatus, type RegisterInput } from '@/auth/auth-context'
import { TotpRequiredError } from '@/auth/totp-error'
import type { AuthUser, LoginResponse } from '@/auth/types'
import { isNoWorkspaceUser, redirectToNoWorkspace } from '@/auth/access'
import { onAccessTokenChange } from '@/auth/token-events'
import { ApiError } from '@/lib/api'
import {
  authMeQueryKey,
  authMeQueryOptions,
  AUTH_ME_STALE_MS,
  useAuthMeQuery,
} from '@/lib/auth-queries'
import {
  clearStoredAuthUser,
  clearStoredToken,
  getStoredAuthUser,
  getStoredToken,
  setStoredAuthUser,
  setStoredAuthUserForCurrentSession,
  setStoredRefreshToken,
  setStoredToken,
} from '@/auth/token-storage'
import { apiFetch } from '@/lib/api'
import { ensureCacheScope, onLogoutWipe } from '@/lib/cache-lifecycle'
import { useI18n } from '@/lib/i18n'
import {
  consumeWorkspaceSwitchToast,
  installWorkspaceSwitchListener,
} from '@/lib/workspace-sync'

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const { t } = useI18n()
  const initialToken = getStoredToken()
  const initialUser = initialToken ? getStoredAuthUser() : null
  const [token, setToken] = useState<string | null>(initialToken)
  const [user, setUser] = useState<AuthUser | null>(initialUser)
  const [status, setStatus] = useState<AuthStatus>(
    initialToken ? 'authenticated' : 'unauthenticated',
  )

  const meQ = useAuthMeQuery(token)

  // Other tabs switched workspace → hard-reload (shared localStorage tokens).
  useEffect(() => {
    if (!token) return
    return installWorkspaceSwitchListener({})
  }, [token])

  // Toast after a cross-tab reload into the new workspace.
  useEffect(() => {
    const name = consumeWorkspaceSwitchToast()
    if (!name) return
    toast.success(t('workspace.changedToast', { name }))
  }, [t])

  // Silent refresh writes storage only — sync React state so queries/SSE stop replaying a dead JWT.
  useEffect(() => onAccessTokenChange((next) => {
    setToken((cur) => (cur === next ? cur : next))
    if (!next) {
      setUser(null)
      setStatus('unauthenticated')
    } else {
      setStatus('authenticated')
    }
  }), [])

  useEffect(() => {
    if (!token) {
      setUser(null)
      setStatus('unauthenticated')
      return
    }
    setStatus('authenticated')
    if (meQ.data) {
      setUser(meQ.data)
      setStoredAuthUserForCurrentSession(meQ.data)
      if (meQ.data.id && meQ.data.tenantId) {
        ensureCacheScope(queryClient, {
          userId: meQ.data.id,
          tenantId: meQ.data.tenantId,
        })
      }
      if (isNoWorkspaceUser(meQ.data)) {
        redirectToNoWorkspace()
      }
    }
  }, [token, meQ.data, queryClient])

  useEffect(() => {
    if (!meQ.error) return
    if (meQ.error instanceof ApiError && (meQ.error.status === 401 || meQ.error.status === 403)) {
      queryClient.removeQueries({ queryKey: ['auth', 'me'] })
      clearStoredToken()
      clearStoredAuthUser()
      setToken(null)
      setUser(null)
      setStatus('unauthenticated')
    }
  }, [meQ.error, queryClient])

  const applySessionFromLoginResponse = useCallback(
    (res: LoginResponse, rememberMe: boolean) => {
      setStoredToken(res.access_token, rememberMe)
      if (res.refresh_token) setStoredRefreshToken(res.refresh_token, rememberMe)
      setStoredAuthUser(res.user, rememberMe)
      queryClient.setQueryData(authMeQueryKey(res.access_token), res.user)
      setToken(res.access_token)
      setUser(res.user)
      setStatus('authenticated')
    },
    [queryClient],
  )

  const login = useCallback(
    async (email: string, password: string, cfTurnstileToken: string, rememberMe = true) => {
      const res = await apiFetch<LoginResponse | { requiresTotp: true; challengeToken: string }>(
        '/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password, cfTurnstileToken }),
        },
      )
      if ('requiresTotp' in res && res.requiresTotp) {
        throw new TotpRequiredError(res.challengeToken)
      }
      applySessionFromLoginResponse(res as LoginResponse, rememberMe)
      return (res as LoginResponse).user
    },
    [applySessionFromLoginResponse],
  )

  const loginTotp = useCallback(
    async (challengeToken: string, code: string, rememberMe = true) => {
      const res = await apiFetch<LoginResponse>('/auth/login/totp', {
        method: 'POST',
        body: JSON.stringify({ challengeToken, code }),
      })
      applySessionFromLoginResponse(res, rememberMe)
      return res.user
    },
    [applySessionFromLoginResponse],
  )

  const register = useCallback(
    async (input: RegisterInput, cfTurnstileToken: string, rememberMe = true) => {
      const body: Record<string, string | undefined> = {
        email: input.email.trim().toLowerCase(),
        password: input.password,
        tenantName: input.tenantName.trim(),
        cfTurnstileToken,
      }
      const slug = input.tenantSlug?.trim()
      if (slug && slug.length >= 2) body.tenantSlug = slug
      const name = input.fullName?.trim()
      if (name) body.fullName = name

      const res = await apiFetch<LoginResponse>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(body),
      })
      applySessionFromLoginResponse(res, rememberMe)
      return res.user
    },
    [applySessionFromLoginResponse],
  )

  const logout = useCallback(() => {
    const t = token ?? getStoredToken()
    if (t) {
      void apiFetch('/auth/logout', { method: 'POST', token: t }).catch(() => undefined)
    }
    onLogoutWipe(queryClient)
    clearStoredToken()
    clearStoredAuthUser()
    setToken(null)
    setUser(null)
    setStatus('unauthenticated')
  }, [token, queryClient])

  const refreshUser = useCallback(async () => {
    const t = token ?? getStoredToken()
    if (!t) return
    try {
      const me = await queryClient.fetchQuery({
        ...authMeQueryOptions(queryClient, t),
        staleTime: AUTH_ME_STALE_MS,
      })
      setUser(me)
      setStoredAuthUserForCurrentSession(me)
    } catch {
      /* Garde l’utilisateur affiché ; la prochaine navigation déclenchera /auth/me si besoin. */
    }
  }, [token, queryClient])

  const value = useMemo(
    () => ({ token, user, status, login, loginTotp, register, logout, refreshUser }),
    [token, user, status, login, loginTotp, register, logout, refreshUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
