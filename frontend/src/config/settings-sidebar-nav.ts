import type { LucideIcon } from 'lucide-react'
import { Building2, CodeXml, History, Palette, Plug2, Shield, Truck, UserRound } from 'lucide-react'


/** Slug `?section=` — aligné sur `SettingsPage` (`SETTINGS_SECTION_SLUG_BY_ID`). */
export type SettingsSidebarSlug =
  | 'profil'
  | 'securite'
  | 'societe'
  | 'boutique'
  | 'fulfillment'
  | 'apparence-langue'
  | 'developpeurs'

export type SettingsSidebarEntry = {
  title: string
  icon: LucideIcon
  /** Paramètres : `?section=` (ex. profil, boutique). */
  slug?: SettingsSidebarSlug
  /** Page autonome hors `SettingsPage` (ex. `/integrations`). */
  href?: string
  /** Masqué pour les non super-admins (aligné page Paramètres). */
  superAdminOnly?: boolean
}

export type SettingsSidebarGroup = {
  id: string
  title: string
  items: SettingsSidebarEntry[]
}

export const settingsSidebarGroups: SettingsSidebarGroup[] = [
  {
    id: 'account',
    title: 'Mon compte',
    items: [
      { slug: 'profil', title: 'Profil', icon: UserRound },
      { slug: 'securite', title: 'Sécurité', icon: Shield },
    ],
  },
  {
    id: 'workspace',
    title: 'Espace de travail',
    items: [
      { slug: 'societe', title: 'Société', icon: Building2, superAdminOnly: true },
      { slug: 'fulfillment', title: 'Fulfillment', icon: Truck },
      { slug: 'apparence-langue', title: 'Apparence & langue', icon: Palette },
    ],
  },
  {
    id: 'system',
    title: 'Technique',
    items: [
      { href: '/integrations', title: 'Apps', icon: Plug2 },
      { href: '/history', title: 'History', icon: History },
      { slug: 'developpeurs', title: 'Développeurs', icon: CodeXml, superAdminOnly: true },
    ],
  },
]

export const INTEGRATIONS_PAGE_PATH = '/integrations' as const
export const HISTORY_PAGE_PATH = '/history' as const

export function isIntegrationsPath(pathname: string): boolean {
  return pathname === INTEGRATIONS_PAGE_PATH || pathname.startsWith(`${INTEGRATIONS_PAGE_PATH}/`)
}

export function isHistoryPath(pathname: string): boolean {
  return pathname === HISTORY_PAGE_PATH || pathname.startsWith(`${HISTORY_PAGE_PATH}/`)
}

/** Shell latéral Paramètres : réglages + hub intégrations + historique audit. */
export function isSettingsShellPath(pathname: string): boolean {
  return pathname.startsWith('/settings') || isIntegrationsPath(pathname) || isHistoryPath(pathname)
}

export function settingsSearchPath(slug: SettingsSidebarSlug): string {
  return `/settings?section=${slug}`
}

export function settingsSidebarItemKey(item: SettingsSidebarEntry): string {
  return item.href ?? item.slug ?? item.title
}

export function settingsSidebarItemPath(item: SettingsSidebarEntry): string {
  if (item.href) return item.href
  if (item.slug) return settingsSearchPath(item.slug)
  return '/settings'
}

export function isSettingsSidebarItemActive(
  item: SettingsSidebarEntry,
  pathname: string,
  search: string,
): boolean {
  if (item.href) {
    if (item.href === INTEGRATIONS_PAGE_PATH) {
      return isIntegrationsPath(pathname)
    }
    if (item.href === HISTORY_PAGE_PATH) {
      return isHistoryPath(pathname)
    }
    return pathname === item.href || pathname.startsWith(`${item.href}/`)
  }
  if (item.slug) {
    if (!pathname.startsWith('/settings')) return false
    return currentSettingsSlug(search) === item.slug
  }
  return false
}

export function currentSettingsSlug(search: string): SettingsSidebarSlug {
  const q = new URLSearchParams(search)
  const raw = q.get('section')
  const allowed = new Set(settingsSidebarGroups.flatMap((g) => g.items.map((i) => i.slug).filter(Boolean)))
  if (raw && allowed.has(raw as SettingsSidebarSlug)) return raw as SettingsSidebarSlug
  return 'profil'
}

/** Titre du `<h1>` (et onglet) : même libellé que la sidebar Paramètres. */
export function settingsPageTitleFromSearch(search: string): string {
  const slug = currentSettingsSlug(search)
  for (const g of settingsSidebarGroups) {
    const found = g.items.find((i) => i.slug === slug)
    if (found) return found.title
  }
  return 'Paramètres'
}

/** Titre page autonome liée au shell Paramètres. */
export function settingsShellPageTitle(pathname: string): string | null {
  if (isIntegrationsPath(pathname)) return 'Apps'
  if (isHistoryPath(pathname)) return 'History'
  return null
}

/** Icône alignée sur la sidebar Paramètres (`?section=`). */
export function settingsPageIconFromSearch(search: string): LucideIcon | undefined {
  const slug = currentSettingsSlug(search)
  for (const g of settingsSidebarGroups) {
    const found = g.items.find((i) => i.slug === slug)
    if (found) return found.icon
  }
  return undefined
}

export function settingsShellPageIcon(pathname: string): LucideIcon | undefined {
  if (isIntegrationsPath(pathname)) return Plug2
  if (isHistoryPath(pathname)) return History
  return undefined
}
