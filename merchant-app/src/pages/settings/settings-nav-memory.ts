import { canManageApps } from '@/auth/access'
import type { AuthUser } from '@/auth/types'
import { storageGet, storageSet } from '@/lib/storage'
import { visibleSettingsNav } from '@/pages/settings/settings-nav-access'

/** What the settings nav last showed on this device, so its loading state has the right shape. */
export type SettingsNavShape = {
  userId: string
  tenantId: string
  rows: number
  companyName: string
  domain: string
  logo: string | null
}

export function readSettingsNavShape(): SettingsNavShape | null {
  return storageGet<SettingsNavShape>('settingsNavShape')
}

export function rememberSettingsNavShape(shape: SettingsNavShape): void {
  // A data-URL logo would eat the storage quota; the avatar initials stand in.
  storageSet('settingsNavShape', { ...shape, logo: shape.logo && shape.logo.length < 2000 ? shape.logo : null })
}

/**
 * Rows to draw while permissions load: what this user saw last time. A first visit counts every
 * entry, which is exact for admins (their access cannot be narrower).
 */
export function expectedSettingsNavRows(user: AuthUser | null): number {
  const last = readSettingsNavShape()
  if (last && (!user || (last.userId === user.id && last.tenantId === user.tenantId))) return last.rows
  return visibleSettingsNav({ isAdmin: canManageApps(user), can: () => true, user }).length
}
