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
  authUserFromCache,
  clearStoredAuthUser,
  clearStoredToken,
  getStoredAuthUser,
  getStoredToken,
  hasLegacyWebRefreshInStorage,
  setStoredAuthUser,
  setStoredAuthUserForCurrentSession,
  setStoredToken,
} from '@/auth/token-storage'
import { apiFetch } from '@/lib/api'
import { REFRESH_UNAVAILABLE, refreshAccessToken } from '@/lib/auth-refresh'
import { tryMigrateLegacyWebRefresh } from '@/lib/legacy-refresh-migrate'
import { hasWebRefreshCookies } from '@/lib/csrf-cookie'
import { appNavigate } from '@/lib/app-navigate'
import { ensureCacheScope, onLogoutWipe, wipeClientCaches } from '@/lib/cache-lifecycle'
import {
  applyOfflineDrainChoice,
  promptOfflineDrainIfNeeded,
} from '@/lib/offline-drain'
import { getOfflineQueueScope } from '@/lib/offline-queues'
import { setStorageIdentity } from '@/lib/storage'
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
  const initialUser = authUserFromCache(getStoredAuthUser())
  const legacyWebRefresh =
    !initialToken && !hasWebRefreshCookies() && hasLegacyWebRefreshInStorage()
  /** Access is memory-only: every cold load without a token must try cookie refresh once. */
  const needsColdRefresh = !initialToken
  const [token, setToken] = useState<string | null>(initialToken)
  const [user, setUser] = useState<AuthUser | null>(initialUser)
  const [coldRefreshDone, setColdRefreshDone] = useState(!needsColdRefresh)
  const [status, setStatus] = useState<AuthStatus>(() => {
    if (initialToken) return 'authenticated'
    // Never flash /login before the cookie refresh returns 401.
    return 'loading'
  })

  // Cold load: access token is memory-only; revive session from httpOnly refresh cookie.
  useEffect(() => {
    if (!needsColdRefresh) return
    let cancelled = false
    void (async () => {
      if (legacyWebRefresh) {
        const migrated = await tryMigrateLegacyWebRefresh()
        if (cancelled) return
        if (migrated !== 'skipped') {
          if (migrated && migrated !== REFRESH_UNAVAILABLE) {
            setToken(migrated)
            setStatus('authenticated')
            setColdRefreshDone(true)
            return
          }
          if (migrated === null) {
            clearStoredToken()
            clearStoredAuthUser()
            setUser(null)
            setStatus('unauthenticated')
            setColdRefreshDone(true)
            return
          }
          // REFRESH_UNAVAILABLE: fall through to cookie refresh / keep loading
        }
      }
      const next = await refreshAccessToken()
      if (cancelled) return
      if (next && next !== REFRESH_UNAVAILABLE) {
        setToken(next)
        setStatus('authenticated')
      } else if (next === null) {
        clearStoredToken()
        clearStoredAuthUser()
        setUser(null)
        setStatus('unauthenticated')
      } else {
        // Server unreachable: keep boot shell, do not send to /login.
        setStatus('loading')
      }
      setColdRefreshDone(true)
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const meQ = useAuthMeQuery(token)
  const bootstrapping =
    Boolean(needsColdRefresh && !coldRefreshDone) ||
    Boolean(needsColdRefresh && !token && status === 'loading') ||
    Boolean(token && (meQ.isPending || meQ.isFetching) && !meQ.data)

  // The shell renders from the cached session before /auth/me answers: scope the cache now
  // so restored and fresh queries persist for this workspace from the first frame.
  useLayoutEffect(() => {
    if (initialUser?.id && initialUser.tenantId) {
      setStorageIdentity({ userId: initialUser.id, tenantId: initialUser.tenantId })
      ensureCacheScope(queryClient, { userId: initialUser.id, tenantId: initialUser.tenantId })
    } else if (initialUser?.id) {
      setStorageIdentity({ userId: initialUser.id, tenantId: initialUser.tenantId ?? null })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const applySession = useCallback(
    (res: LoginResponse, rememberMe = true) => {
      setStoredToken(res.access_token, rememberMe)
      setStoredAuthUser(res.user, rememberMe)
      queryClient.setQueryData(authMeQueryKey(res.access_token), res.user)
      setToken(res.access_token)
      setUser(res.user)
      setStorageIdentity({ userId: res.user.id, tenantId: res.user.tenantId ?? null })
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
        const nextUser = authUserFromCache(getStoredAuthUser())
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
      // Cold refresh still in flight — do not flip to unauthenticated (would flash /login).
      if (!coldRefreshDone) return
      setUser(null)
      setStatus((cur) => (cur === 'loading' ? cur : 'unauthenticated'))
      return
    }
    setStatus('authenticated')
    if (meQ.data) {
      setUser(meQ.data)
      setStoredAuthUserForCurrentSession(meQ.data)
      setStorageIdentity({ userId: meQ.data.id, tenantId: meQ.data.tenantId ?? null })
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
  }, [token, meQ.data, queryClient, coldRefreshDone])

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
          body: JSON.stringify({ email, password, cfTurnstileToken, rememberMe }),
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
        body: JSON.stringify({ challengeToken, code, rememberMe }),
      })
      applySession(res, rememberMe)
      return res.user
    },
    [applySession],
  )

  const register = useCallback(
    async (input: RegisterInput, cfTurnstileToken: string, rememberMe = true) => {
      const body: Record<string, string | boolean | undefined> = {
        email: input.email.trim().toLowerCase(),
        password: input.password,
        tenantName: input.tenantName.trim(),
        cfTurnstileToken,
        rememberMe,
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

  const logout = useCallback(async () => {
    const scope = getOfflineQueueScope()
    const choice = await promptOfflineDrainIfNeeded(scope)
    if (choice === 'cancel') return
    if (choice === 'sync' || choice === 'abandon') {
      await applyOfflineDrainChoice(choice, token ?? getStoredToken(), scope)
    }
    const tkn = token ?? getStoredToken()
    if (tkn) {
      void apiFetch('/auth/logout', { method: 'POST', token: tkn }).catch(() => undefined)
    }
    onLogoutWipe(queryClient, user ? { userId: user.id, tenantId: user.tenantId ?? null } : undefined)
    setStorageIdentity({ userId: null, tenantId: null })
    clearStoredToken()
    clearStoredAuthUser()
    setToken(null)
    setUser(null)
    setStatus('unauthenticated')
  }, [token, queryClient, user])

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
