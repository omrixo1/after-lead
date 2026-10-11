import type { LucideIcon } from 'lucide-react'
import { Building2, CodeXml, History, Palette, Plug2, Shield, Truck, UserRound } from 'lucide-react'

import { SETTINGS_SECTION_ID_BY_SLUG, SETTINGS_SECTION_SLUG_BY_ID } from '@/pages/settings/settings-types'

/** Slug segment URL — aligné sur `SETTINGS_SECTION_SLUG_BY_ID`. */
export type SettingsSidebarSlug =
  | 'profil'
  | 'securite'
  | 'societe'
  | 'boutique'
  | 'fulfillment'
  | 'apparence-langue'
  | 'developpeurs'
  | 'hr-remuneration'

export type SettingsSidebarEntry = {
  title: string
  icon: LucideIcon
  /** Paramètres : `/settings/{slug}` (ex. profil, fulfillment). */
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

export const DEFAULT_SETTINGS_SLUG: SettingsSidebarSlug = 'profil'
export const DEFAULT_SETTINGS_PATH = '/settings/profil' as const

const SIDEBAR_SLUGS = new Set(
  settingsSidebarGroups.flatMap((g) => g.items.map((i) => i.slug).filter(Boolean)),
)

function isKnownSettingsSlug(raw: string | null | undefined): raw is SettingsSidebarSlug {
  if (!raw) return false
  return SIDEBAR_SLUGS.has(raw as SettingsSidebarSlug) || raw in SETTINGS_SECTION_ID_BY_SLUG
}

export function settingsPath(slug: SettingsSidebarSlug | string): string {
  return `/settings/${slug}`
}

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

/** @deprecated Préférer `settingsPath`. */
export function settingsSearchPath(slug: SettingsSidebarSlug): string {
  return settingsPath(slug)
}

export function settingsSidebarItemKey(item: SettingsSidebarEntry): string {
  return item.href ?? item.slug ?? item.title
}

export function settingsSidebarItemPath(item: SettingsSidebarEntry): string {
  if (item.href) return item.href
  if (item.slug) return settingsPath(item.slug)
  return DEFAULT_SETTINGS_PATH
}

export function currentSettingsSlug(pathname: string, search = ''): SettingsSidebarSlug {
  const q = new URLSearchParams(search)
  const fromQuery = q.get('section')
  if (fromQuery && isKnownSettingsSlug(fromQuery)) {
    return fromQuery as SettingsSidebarSlug
  }

  if (pathname.startsWith('/settings/')) {
    const segment = pathname.slice('/settings/'.length).split('/')[0]?.trim()
    if (segment && segment !== 'meta' && isKnownSettingsSlug(segment)) {
      return segment as SettingsSidebarSlug
    }
  }

  return DEFAULT_SETTINGS_SLUG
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
    return currentSettingsSlug(pathname, search) === item.slug
  }
  return false
}

/** Titre du `<h1>` (et onglet) : même libellé que la sidebar Paramètres. */
export function settingsPageTitleFromSearch(search: string): string {
  return settingsPageTitleFromLocation('/settings/profil', search)
}

export function settingsPageTitleFromLocation(pathname: string, search = ''): string {
  const slug = currentSettingsSlug(pathname, search)
  for (const g of settingsSidebarGroups) {
    const found = g.items.find((i) => i.slug === slug)
    if (found) return found.title
  }
  const sectionId = SETTINGS_SECTION_ID_BY_SLUG[slug]
  if (sectionId === 'hr_remuneration') return 'RH & Rémunération'
  if (sectionId === 'integrations') return 'Boutique'
  return 'Paramètres'
}

/** Titre page autonome liée au shell Paramètres. */
export function settingsShellPageTitle(pathname: string): string | null {
  if (isIntegrationsPath(pathname)) return 'Apps'
  if (isHistoryPath(pathname)) return 'History'
  return null
}

/** @deprecated Préférer `settingsPageTitleFromLocation`. */
export function settingsPageIconFromSearch(search: string): LucideIcon | undefined {
  return settingsPageIconFromLocation('/settings/profil', search)
}

export function settingsPageIconFromLocation(pathname: string, search = ''): LucideIcon | undefined {
  const slug = currentSettingsSlug(pathname, search)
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

/** Redirige un ancien slug `?section=` vers le slug canonique path. */
export function normalizeLegacySettingsSlug(raw: string): string {
  if (raw === 'notifications') return SETTINGS_SECTION_SLUG_BY_ID.profile
  if (raw === 'mot-de-passe' || raw === 'sessions') return SETTINGS_SECTION_SLUG_BY_ID.security
  return raw
}
