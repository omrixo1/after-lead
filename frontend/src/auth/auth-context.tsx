import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import type { AuthUser, LoginResponse } from '@/auth/types'
import { isNoWorkspaceUser, redirectToNoWorkspace } from '@/auth/access'
import { ApiError } from '@/lib/api'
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

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

export type RegisterInput = {
  email: string
  password: string
  tenantName: string
  tenantSlug?: string
  fullName?: string
}

type AuthContextValue = {
  token: string | null
  user: AuthUser | null
  status: AuthStatus
  login: (email: string, password: string, cfTurnstileToken: string, rememberMe?: boolean) => Promise<void>
  register: (input: RegisterInput, cfTurnstileToken: string, rememberMe?: boolean) => Promise<void>
  logout: () => void
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const initialToken = getStoredToken()
  const initialUser = initialToken ? getStoredAuthUser() : null
  const [token, setToken] = useState<string | null>(initialToken)
  const [user, setUser] = useState<AuthUser | null>(initialUser)
  const [status, setStatus] = useState<AuthStatus>(
    initialToken ? 'authenticated' : 'unauthenticated',
  )

  useEffect(() => {
    let cancelled = false

    async function bootstrap() {
      const t = getStoredToken()
      if (!t) {
        if (!cancelled) {
          setToken(null)
          setUser(null)
          setStatus('unauthenticated')
          clearStoredAuthUser()
        }
        return
      }
      if (!cancelled) {
        setToken(t)
        // Keep app visible during token re-validation; component loaders handle data fetches.
        setStatus('authenticated')
      }
      try {
        const me = await apiFetch<AuthUser>('/auth/me', { token: t })
        if (cancelled) return
        if (isNoWorkspaceUser(me)) {
          setUser(me)
          setStoredAuthUserForCurrentSession(me)
          redirectToNoWorkspace()
          return
        }
        setUser(me)
        setStoredAuthUserForCurrentSession(me)
        setStatus('authenticated')
      } catch (err) {
        // Strict Mode runs this effect twice; an aborted-in-spirit first request
        // must not wipe storage while the second request is still valid.
        if (cancelled) return
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          clearStoredToken()
          clearStoredAuthUser()
        }
        setToken(null)
        setUser(null)
        setStatus('unauthenticated')
      }
    }

    bootstrap()
    return () => {
      cancelled = true
    }
  }, [])

  const applySessionFromLoginResponse = useCallback((res: LoginResponse, rememberMe: boolean) => {
    setStoredToken(res.access_token, rememberMe)
    if (res.refresh_token) setStoredRefreshToken(res.refresh_token, rememberMe)
    setStoredAuthUser(res.user, rememberMe)
    setToken(res.access_token)
    setUser(res.user)
    setStatus('authenticated')
  }, [])

  const login = useCallback(
    async (email: string, password: string, cfTurnstileToken: string, rememberMe = true) => {
      const res = await apiFetch<LoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, cfTurnstileToken }),
      })
      applySessionFromLoginResponse(res, rememberMe)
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
    },
    [applySessionFromLoginResponse],
  )

  const logout = useCallback(() => {
    const t = token ?? getStoredToken()
    if (t) {
      void apiFetch('/auth/logout', { method: 'POST', token: t }).catch(() => undefined)
    }
    clearStoredToken()
    clearStoredAuthUser()
    setToken(null)
    setUser(null)
    setStatus('unauthenticated')
  }, [token])

  const refreshUser = useCallback(async () => {
    const t = token ?? getStoredToken()
    if (!t) return
    try {
      const me = await apiFetch<AuthUser>('/auth/me', { token: t })
      setUser(me)
      setStoredAuthUserForCurrentSession(me)
    } catch {
      /* Garde l’utilisateur affiché ; la prochaine navigation déclenchera /auth/me si besoin. */
    }
  }, [token])

  const value = useMemo(
    () => ({ token, user, status, login, register, logout, refreshUser }),
    [token, user, status, login, register, logout, refreshUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
