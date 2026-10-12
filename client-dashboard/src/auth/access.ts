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

export function homePathForUser(
  _user: Pick<AuthUser, 'platformRole'> | null | undefined,
): '/' {
  return '/'
}

export function hasAppAccess(user: Pick<AuthUser, 'isSuperAdmin' | 'moduleAccess'> | null | undefined): boolean {
  if (!user) return false
  if (user.isSuperAdmin) return true
  return (user.moduleAccess?.length ?? 0) > 0
}

export function isNoWorkspaceUser(): boolean {
  return false
}

export function redirectToNoWorkspace() {
  /* no-op in admin app */
}

export function clearSessionAndRedirectToLogin(error: string) {
  clearStoredToken()
  clearStoredAuthUser()
  window.location.replace(`/login?error=${encodeURIComponent(error)}`)
}
