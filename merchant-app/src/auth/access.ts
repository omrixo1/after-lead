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
  if (user?.membershipRole === 'PREPARATEUR') return '/app/wms/preparation'
  if (user?.membershipRole === 'AGENT') return '/app/orders/confirmation'
  return '/app'
}


export function isNoWorkspaceUser(
  user: Pick<AuthUser, 'isSuperAdmin' | 'tenantId' | 'platformRole' | 'membershipRole'> | null | undefined,
): boolean {
  if (!user || user.isSuperAdmin || isPlatformUser(user)) return false
  return !user.tenantId?.trim() || !user.membershipRole
}

export function canManageApps(
  user: Pick<AuthUser, 'membershipRole'> | null | undefined,
): boolean {
  return user?.membershipRole === 'OWNER' || user?.membershipRole === 'TENANT_ADMIN'
}

export function canManageTeam(
  user: Pick<AuthUser, 'membershipRole'> | null | undefined,
): boolean {
  return user?.membershipRole === 'OWNER' || user?.membershipRole === 'TENANT_ADMIN'
}

/**
 * Employee payroll (Équipe & RH › Paie): Owner always; TENANT_ADMIN stands in for
 * RH/Paie until dedicated roles ship. Agents / couriers / preparateurs never see it.
 */
export function canViewHrPayroll(
  user: Pick<AuthUser, 'membershipRole'> | null | undefined,
): boolean {
  return user?.membershipRole === 'OWNER' || user?.membershipRole === 'TENANT_ADMIN'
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
