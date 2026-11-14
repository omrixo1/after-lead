import type { AuthUser } from '@/auth/types'
import { isPlatformUser } from '@/auth/access'
import type { MyAccess } from '@/lib/team-api'

/**
 * Where Accueil / post-login should send this member (daily job, not the full dashboard).
 * Permissions refine finance-only landing once access is loaded.
 */
export function appLandingPath(
  user: Pick<AuthUser, 'platformRole' | 'membershipRole'> | null | undefined,
  access?: MyAccess | null,
): string {
  if (isPlatformUser(user)) return '/use-admin-portal'
  const role = user?.membershipRole
  if (role === 'PREPARATEUR') return '/app/wms/preparation'
  if (role === 'AGENT') return '/app/orders/confirmation'
  if (role === 'OWNER' || role === 'TENANT_ADMIN') return '/app'
  if (access && !access.isAdmin) {
    const perms = access.permissions
    const hasFinance = perms.includes('finance.view')
    const hasOps =
      perms.includes('orders.view') ||
      perms.includes('confirmation.view') ||
      perms.includes('confirmation.view_assigned') ||
      perms.some((p) => p.startsWith('wms.')) ||
      perms.includes('inventory.view')
    if (hasFinance && !hasOps) return '/app/finance'
  }
  return '/app'
}

export function shouldRedirectAwayFromHome(
  user: Pick<AuthUser, 'membershipRole'> | null | undefined,
  access?: MyAccess | null,
): string | null {
  const path = appLandingPath(user, access)
  return path === '/app' ? null : path
}
