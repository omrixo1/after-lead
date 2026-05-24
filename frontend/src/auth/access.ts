import type { AuthUser } from '@/auth/types'
import { clearStoredAuthUser, clearStoredToken } from '@/auth/token-storage'

/** Super-admin ou au moins un module ERP assigné. */
export function hasAppAccess(user: Pick<AuthUser, 'isSuperAdmin' | 'moduleAccess'> | null | undefined): boolean {
  if (!user) return false
  if (user.isSuperAdmin) return true
  return (user.moduleAccess?.length ?? 0) > 0
}

/** Compte Google (ou autre) créé sans organisation — en attente d’invitation admin. */
export function isPendingWorkspaceUser(
  user: Pick<AuthUser, 'isSuperAdmin' | 'moduleAccess' | 'tenantId'> | null | undefined,
): boolean {
  if (!user || user.isSuperAdmin) return false
  if ((user.moduleAccess?.length ?? 0) > 0) return false
  return !user.tenantId?.trim()
}

export function clearSessionAndRedirectToLogin(error: string) {
  clearStoredToken()
  clearStoredAuthUser()
  window.location.replace(`/login?error=${encodeURIComponent(error)}`)
}
