import type { AuthUser } from '@/auth/types'
import { isPlatformUser } from '@/auth/access'
import type { MyAccess } from '@/lib/team-api'

function canOrders(access: MyAccess): boolean {
  return access.permissions.includes('orders.view') || access.viewAssignedOnly
}

function canConfirmation(access: MyAccess): boolean {
  return (
    access.permissions.includes('confirmation.view') ||
    access.permissions.includes('confirmation.view_assigned')
  )
}

function canWms(access: MyAccess): boolean {
  return access.permissions.some((p) => p.startsWith('wms.')) || access.permissions.includes('inventory.view')
}

/**
 * Where Accueil / post-login should send this member.
 * Team permissions decide: Commandes, then File d'appels, then Préparation.
 */
export function appLandingPath(
  user: Pick<AuthUser, 'platformRole' | 'membershipRole'> | null | undefined,
  access?: MyAccess | null,
): string {
  if (isPlatformUser(user)) return '/use-admin-portal'
  const role = user?.membershipRole
  if (role === 'OWNER' || role === 'TENANT_ADMIN') return '/app'
  if (!access || access.isAdmin) return '/app'
  if (canOrders(access)) return '/app/orders'
  if (canConfirmation(access)) return '/app/orders/confirmation'
  if (canWms(access)) return '/app/wms/preparation'
  const hasFinance = access.permissions.includes('finance.view')
  if (hasFinance) return '/app/finance'
  return '/app'
}

export function shouldRedirectAwayFromHome(
  user: Pick<AuthUser, 'membershipRole'> | null | undefined,
  access?: MyAccess | null,
): string | null {
  const path = appLandingPath(user, access)
  return path === '/app' ? null : path
}
