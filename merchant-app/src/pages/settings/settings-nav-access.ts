import type { AuthUser } from '@/auth/types'
import { SETTINGS_NAV, type SettingsNavItem } from '@/lib/nav-config'

export type SettingsAccess = {
  isAdmin: boolean
  can: (permission: string) => boolean
  user: AuthUser | null
}

const SETTINGS_KEYS: Record<string, string> = {
  'settings.company': 'settings.company',
  'settings.brands': 'settings.brands',
  'settings.team': 'settings.users',
  'settings.workflow': 'settings.workflow',
  'settings.confirmation': 'settings.confirmation',
  'settings.inventory': 'settings.inventory',
  'settings.shipping': 'settings.shipping',
  'settings.ai': 'settings.ai',
  'settings.activity': 'settings.activity',
}

export function canSeeSettingsItem(item: SettingsNavItem, access: SettingsAccess): boolean {
  if (item.id === 'settings.account') return true
  const key = SETTINGS_KEYS[item.id]
  if (!key) return access.isAdmin
  return access.isAdmin || access.can(key)
}

export function visibleSettingsNav(access: SettingsAccess): SettingsNavItem[] {
  return SETTINGS_NAV.filter((item) => canSeeSettingsItem(item, access))
}

export function isSettingsItemReadOnly(itemId: string, access: SettingsAccess): boolean {
  if (itemId === 'settings.shipping') return !(access.isAdmin || access.can('settings.shipping'))
  if (itemId === 'settings.activity') return !(access.isAdmin || access.can('settings.activity'))
  return false
}

export function canSeeSettingsPoints(access: SettingsAccess): boolean {
  return access.isAdmin || access.can('settings.confirmation')
}

export function canSeeKitsSearch(access: SettingsAccess): boolean {
  return access.isAdmin || access.can('products.view') || access.can('inventory.view')
}
