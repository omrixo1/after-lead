import { canManageApps } from '@/auth/access'
import type { AuthUser } from '@/auth/types'
import { SETTINGS_NAV, type SettingsNavItem } from '@/lib/nav-config'

export type SettingsAccess = {
  isAdmin: boolean
  can: (permission: string) => boolean
  user: AuthUser | null
}

export function canSeeSettingsItem(item: SettingsNavItem, access: SettingsAccess): boolean {
  const isAdmin = access.isAdmin || canManageApps(access.user)
  if (item.id === 'settings.account') return true
  if (item.id === 'settings.company' || item.id === 'settings.brands') {
    return isAdmin || access.can('settings.manage')
  }
  if (item.id === 'settings.team' || item.id === 'settings.ai') {
    return isAdmin || access.can('users.manage')
  }
  if (item.id === 'settings.workflow') return isAdmin || access.can('orders.settings')
  if (item.id === 'settings.confirmation') return isAdmin || access.can('confirmation.settings')
  if (item.id === 'settings.inventory') {
    return isAdmin || access.can('inventory.view') || access.can('products.settings')
  }
  if (item.id === 'settings.shipping') return isAdmin || access.can('delivery.view')
  if (item.id === 'settings.activity') return isAdmin || access.can('activity.view') || Boolean(access.user)
  return true
}

export function visibleSettingsNav(access: SettingsAccess): SettingsNavItem[] {
  return SETTINGS_NAV.filter((item) => canSeeSettingsItem(item, access))
}

export function isSettingsItemReadOnly(itemId: string, access: SettingsAccess): boolean {
  const isAdmin = access.isAdmin || canManageApps(access.user)
  if (itemId === 'settings.shipping') return !(isAdmin || access.can('delivery.manage'))
  if (itemId === 'settings.activity') return !isAdmin
  return false
}

export function canSeeSettingsPoints(access: SettingsAccess): boolean {
  const role = access.user?.membershipRole ?? ''
  return role === 'OWNER' || role === 'TENANT_ADMIN'
}

export function canSeeKitsSearch(access: SettingsAccess): boolean {
  const isAdmin = access.isAdmin || canManageApps(access.user)
  return isAdmin || access.can('products.view') || access.can('inventory.view')
}
