import type { AuthUser } from '@/auth/types'
import { isPlatformUser } from '@/auth/access'
import type { MyAccess } from '@/lib/team-api'

const LANDING: Array<{ path: string; keys: string[] }> = [
  { path: '/app', keys: ['home.view'] },
  { path: '/app/calendar', keys: ['calendar.view'] },
  { path: '/app/orders', keys: ['orders.view', 'orders.view_assigned'] },
  { path: '/app/orders/confirmation', keys: ['confirmation.view', 'confirmation.view_assigned'] },
  { path: '/app/wms/preparation', keys: ['warehouse.prep.view', 'warehouse.prep.pick', 'warehouse.prep.pack'] },
  { path: '/app/orders/expedition', keys: ['shipping.view'] },
  { path: '/app/products', keys: ['products.view'] },
  { path: '/app/finance', keys: ['finance.overview', 'finance.remittances', 'finance.expenses', 'finance.payroll', 'finance.payables', 'finance.reports'] },
  { path: '/app/hr/employees', keys: ['hr.view'] },
  { path: '/app/analytics', keys: ['analytics.overview', 'analytics.orders'] },
  { path: '/app/pos', keys: ['pos.sell'] },
  { path: '/app/settings', keys: ['settings.company', 'settings.brands', 'settings.users'] },
]

function hasAny(access: MyAccess, keys: string[]): boolean {
  if (access.isAdmin) return true
  return keys.some((key) => access.permissions.includes(key) || (key === 'orders.view' && access.viewAssignedOnly))
}

/**
 * First page this member can see, in sidebar order.
 */
export function appLandingPath(
  user: Pick<AuthUser, 'platformRole' | 'membershipRole'> | null | undefined,
  access?: MyAccess | null,
): string {
  if (isPlatformUser(user)) return '/use-admin-portal'
  if (!access) return '/app'
  for (const row of LANDING) {
    if (hasAny(access, row.keys)) return row.path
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
