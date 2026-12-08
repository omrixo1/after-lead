import { createContext, useContext } from 'react'

import type { AuthUser } from '@/auth/types'

/**
 * Keep this module free of runtime imports besides React (AuthProvider lives in auth-provider.tsx):
 * a Vite hot update of api/i18n/auth helpers must never re-create the context object while a
 * mounted AuthProvider still provides the old one.
 */

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

export type RegisterInput = {
  email: string
  password: string
  tenantName: string
  tenantSlug?: string
  fullName?: string
}

export type AuthContextValue = {
  token: string | null
  user: AuthUser | null
  status: AuthStatus
  /** True until /auth/me has resolved for the current token (cold boot / soft remount). */
  bootstrapping: boolean
  login: (email: string, password: string, cfTurnstileToken: string, rememberMe?: boolean) => Promise<AuthUser>
  loginTotp: (challengeToken: string, code: string, rememberMe?: boolean) => Promise<AuthUser>
  register: (input: RegisterInput, cfTurnstileToken: string, rememberMe?: boolean) => Promise<AuthUser>
  logout: () => void | Promise<void>
  refreshUser: () => Promise<void>
  /** Apply a LoginResponse (workspace switch / create) without hard reload. */
  applySession: (res: import('@/auth/types').LoginResponse, rememberMe?: boolean) => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
