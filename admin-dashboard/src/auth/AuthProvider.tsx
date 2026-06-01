import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import { apiFetch } from '@/lib/api'
import {
  clearStoredSession,
  getStoredToken,
  getStoredUser,
  setStoredSession,
  type AuthUser,
  type LoginResponse,
} from '@/lib/auth'

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

type MeResponse = {
  id: string
  email: string
  isSuperAdmin: boolean
  tenantId?: string
  fullName?: string
  roles: { id: string; slug: string; name: string }[]
}

type AuthContextValue = {
  token: string | null
  user: AuthUser | null
  status: AuthStatus
  login: (email: string, password: string, cfTurnstileToken: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getStoredToken())
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser())

  useEffect(() => {
    const activeToken = token
    if (!activeToken) return

    let cancelled = false
    void apiFetch<MeResponse>('/auth/me', { token: activeToken })
      .then((me) => {
        if (cancelled) return
        if (!me.isSuperAdmin) {
          clearStoredSession()
          setToken(null)
          setUser(null)
          return
        }
        const next: AuthUser = {
          id: me.id,
          email: me.email,
          isSuperAdmin: me.isSuperAdmin,
          tenantId: me.tenantId,
          fullName: me.fullName,
          roles: me.roles ?? [],
        }
        setStoredSession(activeToken, next)
        setUser(next)
      })
      .catch(() => {
        if (cancelled) return
        clearStoredSession()
        setToken(null)
        setUser(null)
      })

    return () => {
      cancelled = true
    }
  }, [token])

  const login = useCallback(async (email: string, password: string, cfTurnstileToken: string) => {
    const res = await apiFetch<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, cfTurnstileToken }),
    })

    if (!res.user.isSuperAdmin) {
      throw new Error('Accès réservé aux super administrateurs After Lead.')
    }

    setStoredSession(res.access_token, res.user)
    setToken(res.access_token)
    setUser(res.user)
  }, [])

  const logout = useCallback(() => {
    clearStoredSession()
    setToken(null)
    setUser(null)
  }, [])

  const value = useMemo(
    () => ({
      token,
      user,
      status: (token && user ? 'authenticated' : 'unauthenticated') as AuthStatus,
      login,
      logout,
    }),
    [token, user, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
