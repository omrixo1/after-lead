import type { AuthUser } from '@/auth/types'
import { clearStoredAuthUser, clearStoredToken } from '@/auth/token-storage'

/** Super-admin ou au moins un module ERP assigné. */
export function hasAppAccess(user: Pick<AuthUser, 'isSuperAdmin' | 'moduleAccess'> | null | undefined): boolean {
  if (!user) return false
  if (user.isSuperAdmin) return true
  return (user.moduleAccess?.length ?? 0) > 0
}

/** Compte sans organisation ERP — redirection vers /no-workspace. */
export function isNoWorkspaceUser(
  user: Pick<AuthUser, 'isSuperAdmin' | 'tenantId'> | null | undefined,
): boolean {
  if (!user || user.isSuperAdmin) return false
  return !user.tenantId?.trim()
}

/** @deprecated Utiliser isNoWorkspaceUser */
export const isPendingWorkspaceUser = isNoWorkspaceUser

export function redirectToNoWorkspace() {
  window.location.replace('/no-workspace')
}

export function clearSessionAndRedirectToLogin(error: string) {
  clearStoredToken()
  clearStoredAuthUser()
  window.location.replace(`/login?error=${encodeURIComponent(error)}`)
}
