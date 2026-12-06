import { toast } from '@afterlead/ui'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'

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
import { appNavigate } from '@/lib/app-navigate'
import { ensureCacheScope, onLogoutWipe, wipeClientCaches } from '@/lib/cache-lifecycle'
import { useI18n } from '@/lib/i18n'
import {
  consumeWorkspaceSwitchToast,
  installWorkspaceSwitchListener,
  stashWorkspaceSwitchToast,
} from '@/lib/workspace-sync'
import {
  beginWorkspaceSwitchOverlay,
  isWorkspaceSwitchInFlight,
} from '@/lib/workspace-switch-state'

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
  const bootstrapping = Boolean(token && (meQ.isPending || meQ.isFetching) && !meQ.data)

  // The shell renders from the cached session before /auth/me answers: scope the cache now
  // so restored and fresh queries persist for this workspace from the first frame.
  useLayoutEffect(() => {
    if (initialUser?.id && initialUser.tenantId) {
      ensureCacheScope(queryClient, { userId: initialUser.id, tenantId: initialUser.tenantId })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const applySession = useCallback(
    (res: LoginResponse, rememberMe = true) => {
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

  // Other tabs switched workspace → soft remount (shared localStorage tokens).
  useEffect(() => {
    if (!token) return
    return installWorkspaceSwitchListener({
      onSwitch: (msg) => {
        beginWorkspaceSwitchOverlay({
          tenantId: msg.tenantId,
          name: msg.name,
          logo: null,
        })
        stashWorkspaceSwitchToast(msg.name)
        wipeClientCaches(queryClient)
        const nextToken = getStoredToken()
        const nextUser = getStoredAuthUser()
        if (!nextToken || !nextUser?.tenantId) {
          window.location.reload()
          return
        }
        queryClient.setQueryData(authMeQueryKey(nextToken), nextUser)
        setToken(nextToken)
        setUser(nextUser)
        setStatus('authenticated')
        appNavigate('/app')
      },
    })
  }, [token, queryClient])

  // Toast after legacy hard reload only — soft switch toasts from WorkspaceSwitchOverlayHost.
  useEffect(() => {
    if (isWorkspaceSwitchInFlight()) return
    const name = consumeWorkspaceSwitchToast()
    if (!name) return
    toast.success(t('workspace.changedToast', { name }), { durationMs: 2000 })
  }, [t, user?.tenantId])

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
      applySession(res as LoginResponse, rememberMe)
      return (res as LoginResponse).user
    },
    [applySession],
  )

  const loginTotp = useCallback(
    async (challengeToken: string, code: string, rememberMe = true) => {
      const res = await apiFetch<LoginResponse>('/auth/login/totp', {
        method: 'POST',
        body: JSON.stringify({ challengeToken, code }),
      })
      applySession(res, rememberMe)
      return res.user
    },
    [applySession],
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
      applySession(res, rememberMe)
      return res.user
    },
    [applySession],
  )

  const logout = useCallback(() => {
    const tkn = token ?? getStoredToken()
    if (tkn) {
      void apiFetch('/auth/logout', { method: 'POST', token: tkn }).catch(() => undefined)
    }
    onLogoutWipe(queryClient)
    clearStoredToken()
    clearStoredAuthUser()
    setToken(null)
    setUser(null)
    setStatus('unauthenticated')
  }, [token, queryClient])

  const refreshUser = useCallback(async () => {
    const tkn = token ?? getStoredToken()
    if (!tkn) return
    try {
      const me = await queryClient.fetchQuery({
        ...authMeQueryOptions(queryClient, tkn),
        staleTime: AUTH_ME_STALE_MS,
      })
      setUser(me)
      setStoredAuthUserForCurrentSession(me)
    } catch {
      /* Garde l’utilisateur affiché ; la prochaine navigation déclenchera /auth/me si besoin. */
    }
  }, [token, queryClient])

  const value = useMemo(
    () => ({
      token,
      user,
      status,
      bootstrapping,
      login,
      loginTotp,
      register,
      logout,
      refreshUser,
      applySession,
    }),
    [
      token,
      user,
      status,
      bootstrapping,
      login,
      loginTotp,
      register,
      logout,
      refreshUser,
      applySession,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
