import type { AuthUser, PlatformPermission } from '@/auth/types'
import { clearStoredAuthUser, clearStoredToken } from '@/auth/token-storage'

export function isPlatformUser(
  user: Pick<AuthUser, 'platformRole'> | null | undefined,
): boolean {
  return user?.platformRole === 'SUPER_ADMIN' || user?.platformRole === 'ADMIN'
}

export function isSuperPlatformAdmin(
  user: Pick<AuthUser, 'platformRole'> | null | undefined,
): boolean {
  return user?.platformRole === 'SUPER_ADMIN'
}

export function hasPlatformPermission(
  user: Pick<AuthUser, 'platformRole' | 'permissions'> | null | undefined,
  permission: PlatformPermission,
): boolean {
  if (!user) return false
  if (user.platformRole === 'SUPER_ADMIN') return true
  return (user.permissions ?? []).includes(permission)
}

/** Après connexion : l’équipe plateforme et les marchands ne partagent pas le même espace. */
export function homePathForUser(
  user: Pick<AuthUser, 'platformRole'> | null | undefined,
): '/platform' | '/app' {
  return isPlatformUser(user) ? '/platform' : '/app'
}

/** Super-admin ou au moins un module ERP assigné. */
export function hasAppAccess(user: Pick<AuthUser, 'isSuperAdmin' | 'moduleAccess'> | null | undefined): boolean {
  if (!user) return false
  if (user.isSuperAdmin) return true
  return (user.moduleAccess?.length ?? 0) > 0
}

/** Compte sans organisation ERP — redirection vers /no-workspace. */
export function isNoWorkspaceUser(
  user: Pick<AuthUser, 'isSuperAdmin' | 'tenantId' | 'platformRole'> | null | undefined,
): boolean {
  if (!user || user.isSuperAdmin || isPlatformUser(user)) return false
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
