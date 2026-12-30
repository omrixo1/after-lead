import type { AuthUser, PlatformPermission } from '@/auth/types'
import { clearStoredAuthUser, clearStoredToken } from '@/auth/token-storage'

export function isPlatformUser(
  user: Pick<AuthUser, 'platformRole'> | null | undefined,
): boolean {
  return user?.platformRole === 'SUPER_ADMIN' || user?.platformRole === 'PLATFORM_ADMIN'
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

/** Après connexion marchand — les comptes plateforme sont renvoyés vers la page admin. */
export function homePathForUser(
  user: Pick<AuthUser, 'platformRole' | 'membershipRole'> | null | undefined,
): string {
  if (isPlatformUser(user)) return '/use-admin-portal'
  return '/app'
}


export function isNoWorkspaceUser(
  user: Pick<AuthUser, 'isSuperAdmin' | 'tenantId' | 'platformRole' | 'membershipRole'> | null | undefined,
): boolean {
  if (!user || user.isSuperAdmin || isPlatformUser(user)) return false
  return !user.tenantId?.trim() || !user.membershipRole
}

type AccessSnap = { isAdmin: boolean; keys: Set<string> }
let accessSnap: AccessSnap | null = null

export function publishAccessSnapshot(
  access: { isAdmin: boolean; permissions: string[] } | null,
): void {
  accessSnap = access ? { isAdmin: access.isAdmin, keys: new Set(access.permissions) } : null
}

export function hasUiPermission(key: string): boolean {
  if (!accessSnap) return true
  if (accessSnap.isAdmin) return true
  return accessSnap.keys.has(key)
}

export function canManageApps(
  _user?: Pick<AuthUser, 'membershipRole'> | null,
): boolean {
  return hasUiPermission('settings.brands')
}

export function canManageTeam(
  _user?: Pick<AuthUser, 'membershipRole'> | null,
): boolean {
  return hasUiPermission('settings.users')
}

export function canViewHrPayroll(
  _user?: Pick<AuthUser, 'membershipRole'> | null,
): boolean {
  return hasUiPermission('hr.payroll')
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
