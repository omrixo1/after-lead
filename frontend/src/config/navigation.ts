import type { ComponentType } from 'react'
import {
  Briefcase,
  CircleHelp,
  LayoutDashboard,
  Landmark,
  Package,
  PackageCheck,
  Receipt,
  Repeat,
  Settings,
  ShoppingCart,
  Truck,
  Users,
  PhoneCall,
  Wallet,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { MetaLogo } from '@/components/icons/MetaLogo'

import {
  hasWorkspaceHubModuleAccess,
  WORKSPACE_HUB_ICON,
  WORKSPACE_HUB_LEGACY_PATH_PREFIX,
  WORKSPACE_HUB_NAV_HREF,
  WORKSPACE_HUB_PATH_PREFIX,
  WORKSPACE_HUB_TITLE,
} from '@/lib/workspace-hub-tabs'

export type NavIcon =
  | LucideIcon
  | ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>

export type NavItem = {
  title: string
  href: string
  icon: NavIcon
  /** Couleur de marque (ex. logo Meta) au lieu des couleurs nav Lucide. */
  brandIcon?: boolean
  /** Visible uniquement pour les super administrateurs. */
  superAdminOnly?: boolean
}

export type NavSection = {
  label: string
  items: NavItem[]
}

export const navSections: NavSection[] = [
  {
    label: 'Overview',
    items: [
      { title: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
      { title: WORKSPACE_HUB_TITLE, href: WORKSPACE_HUB_NAV_HREF, icon: WORKSPACE_HUB_ICON },
    ],
  },
  {
    label: 'Analytics',
    items: [{ title: 'Meta Ads', href: '/meta-ads', icon: MetaLogo, brandIcon: true }],
  },
  {
    label: 'Orders',
    items: [
      { title: 'All Orders', href: '/sales', icon: ShoppingCart },
      { title: 'Confirmation', href: '/cod-confirmations', icon: PhoneCall },
      { title: 'Pack & Pick', href: '/pack-pick', icon: PackageCheck },
      { title: 'Delivery', href: '/delivery', icon: Truck },
      { title: 'Returns', href: '/returns', icon: Repeat },
    ],
  },
  {
    label: 'Inventory',
    items: [{ title: 'Stock Levels', href: '/inventory', icon: Package }],
  },
  {
    label: 'Network',
    items: [{ title: 'CRM', href: '/clients', icon: Users }],
  },
  {
    label: 'Corporate',
    items: [
      { title: 'Finance', href: '/finance', icon: Landmark },
      { title: 'Procurement', href: '/purchases', icon: Receipt },
      { title: 'HR & Employés', href: '/hr', icon: Briefcase },
    ],
  },
  {
    label: 'System',
    items: [
      { title: 'Wallet', href: '/wallet', icon: Wallet, superAdminOnly: true },
      { title: 'Settings', href: '/settings', icon: Settings },
      { title: 'Help', href: '/help', icon: CircleHelp },
    ],
  },
]

export const allNavItems: NavItem[] = navSections.flatMap((s) => s.items)

/** Espace sans onglets : route réservée au layout (non affichée dans le menu). */
export const RECENT_WORKSPACE_HREF = '/recent' as const

const REPORTS_HREFS = new Set(['/analytics', '/reports', '/dashboard'])
const INVENTORY_HREFS = new Set(['/inventory', '/warehouses'])
const OVERVIEW_EXTRA_HREFS = new Set([WORKSPACE_HUB_PATH_PREFIX, '/drive'])

function hasReportsModuleAccess(
  moduleAccess: string[] | undefined,
  isSuperAdmin: boolean,
): boolean {
  if (isSuperAdmin) return true
  const access = moduleAccess ?? []
  return access.includes('/dashboard') || access.some((h) => REPORTS_HREFS.has(h))
}

function itemAllowed(href: string, allowed: Set<string>): boolean {
  if (allowed.has(href)) return true
  if (href === '/dashboard') {
    return allowed.has('/dashboard') || [...REPORTS_HREFS].some((h) => allowed.has(h))
  }
  if (href === WORKSPACE_HUB_PATH_PREFIX || href === WORKSPACE_HUB_NAV_HREF) {
    return hasWorkspaceHubModuleAccess([...allowed])
  }
  if (OVERVIEW_EXTRA_HREFS.has(href)) {
    return allowed.has(href) || allowed.has('/dashboard')
  }
  if (REPORTS_HREFS.has(href)) {
    return [...REPORTS_HREFS].some((h) => allowed.has(h))
  }
  if (INVENTORY_HREFS.has(href)) {
    return [...INVENTORY_HREFS].some((h) => allowed.has(h))
  }
  return false
}

function navItemVisible(item: NavItem, allowed: Set<string>, isSuperAdmin: boolean) {
  if (item.superAdminOnly && !isSuperAdmin) return false
  if (isSuperAdmin) return true
  return itemAllowed(item.href, allowed)
}

export function getAllowedNavSections(moduleAccess: string[] | undefined, isSuperAdmin: boolean) {
  const allowed = new Set(moduleAccess ?? [])
  return navSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => navItemVisible(item, allowed, isSuperAdmin)),
    }))
    .filter((section) => section.items.length > 0)
}

export function getFirstAllowedHref(moduleAccess: string[] | undefined, isSuperAdmin: boolean) {
  if (isSuperAdmin) return '/dashboard'
  const allowed = new Set(moduleAccess ?? [])
  return allNavItems.find((item) => allowed.has(item.href))?.href ?? '/dashboard'
}

/** Onglets workspace : `/integrations/*` n’est pas dans le menu principal mais suit l’accès Paramètres. */
export function isLayoutTabHrefAllowed(
  href: string,
  allowedMainNavHrefs: Set<string>,
  moduleAccess: string[] | undefined,
  isSuperAdmin: boolean,
): boolean {
  if (allowedMainNavHrefs.has(href)) return true
  if (href === '/integrations' || href.startsWith('/integrations/')) {
    return canAccessHref('/settings', moduleAccess, isSuperAdmin)
  }
  if (href === '/history' || href.startsWith('/history/')) {
    return canAccessHref('/history', moduleAccess, isSuperAdmin)
  }
  return false
}

export function canAccessHref(href: string, moduleAccess: string[] | undefined, isSuperAdmin: boolean) {
  if (href === '/wallet' || href.startsWith('/wallet/')) return isSuperAdmin
  if (href === RECENT_WORKSPACE_HREF) return true
  if (href === '/integrations' || href.startsWith('/integrations/')) {
    return canAccessHref('/settings', moduleAccess, isSuperAdmin)
  }
  if (href === '/meta-ads') {
    return hasReportsModuleAccess(moduleAccess, isSuperAdmin)
  }
  if (isSuperAdmin) return true
  const access = moduleAccess ?? []
  if (href === '/dashboard') {
    return access.includes('/dashboard') || access.some((h) => REPORTS_HREFS.has(h))
  }
  if (href === '/calendar' || href.startsWith('/calendar/')) {
    return hasWorkspaceHubModuleAccess(access) || access.includes('/calendar')
  }
  if (
    href === WORKSPACE_HUB_PATH_PREFIX ||
    href.startsWith(`${WORKSPACE_HUB_PATH_PREFIX}/`) ||
    href === WORKSPACE_HUB_LEGACY_PATH_PREFIX ||
    href.startsWith(`${WORKSPACE_HUB_LEGACY_PATH_PREFIX}/`)
  ) {
    return hasWorkspaceHubModuleAccess(access)
  }
  if (OVERVIEW_EXTRA_HREFS.has(href)) {
    return access.includes(href) || access.includes('/dashboard')
  }
  if (REPORTS_HREFS.has(href)) {
    return access.some((h) => REPORTS_HREFS.has(h))
  }
  if (INVENTORY_HREFS.has(href)) {
    return access.some((h) => INVENTORY_HREFS.has(h))
  }
  return access.includes(href)
}
