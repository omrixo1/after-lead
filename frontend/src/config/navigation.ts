import type { ComponentType } from 'react'
import {
  Briefcase,
  CircleHelp,
  Globe,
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

export type NavChildItem = {
  title: string
  href: string
}

/** Sous-vues métriques JustMetric sous le tableau de bord (implémentation à venir). */
export const dashboardJustMetricNavChildren: NavChildItem[] = [
  { title: 'KPIs Globaux', href: '/dashboard' },
  { title: 'KPIs Confirmation', href: '/dashboard/confirmation' },
  { title: 'KPIs Livraison', href: '/dashboard/livraison' },
]

/** Ancienne route — redirigée vers la vue interne de KPIs Confirmation. */
export const dashboardConfirmationInterneLegacyHref = '/dashboard/confirmation-interne' as const

export function isDashboardJustMetricHref(href: string): boolean {
  return href === '/dashboard' || href.startsWith('/dashboard/')
}

export type NavItem = {
  title: string
  href: string
  icon: NavIcon
  /** Sous-pages affichées sous l’entrée (ex. hub Tableau de bord). */
  children?: NavChildItem[]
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
      {
        title: 'Dashboard',
        href: '/dashboard',
        icon: LayoutDashboard,
        children: dashboardJustMetricNavChildren,
      },
      { title: WORKSPACE_HUB_TITLE, href: WORKSPACE_HUB_NAV_HREF, icon: WORKSPACE_HUB_ICON },
      { title: 'My Websites', href: '/websites', icon: Globe },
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
      { title: 'Settings', href: '/settings/profil', icon: Settings },
      { title: 'Help', href: '/help', icon: CircleHelp },
    ],
  },
]

function flattenNavItems(items: NavItem[]): NavItem[] {
  return items.flatMap((item) => {
    if (!item.children?.length) return [item]
    return item.children.map((child) => ({
      title: child.title,
      href: child.href,
      icon: item.icon,
      brandIcon: item.brandIcon,
      superAdminOnly: item.superAdminOnly,
    }))
  })
}

export const allNavItems: NavItem[] = navSections.flatMap((s) => flattenNavItems(s.items))

export function isNavChildHrefActive(href: string, pathname: string): boolean {
  if (href === '/dashboard') return pathname === '/dashboard' || pathname === '/'
  if (href === '/dashboard/confirmation') {
    return (
      pathname === '/dashboard/confirmation' ||
      pathname === dashboardConfirmationInterneLegacyHref
    )
  }
  if (pathname === href) return true
  return href !== '/' && pathname.startsWith(`${href}/`)
}

/** Espace sans onglets : route réservée au layout (non affichée dans le menu). */
export const RECENT_WORKSPACE_HREF = '/recent' as const

const REPORTS_HREFS = new Set(['/analytics', '/reports', '/dashboard'])
const INVENTORY_HREFS = new Set(['/inventory', '/warehouses'])
const OVERVIEW_EXTRA_HREFS = new Set([
  WORKSPACE_HUB_PATH_PREFIX,
  '/drive',
  '/websites',
  '/storefront',
])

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
  if (isDashboardJustMetricHref(href)) {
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

function visibleNavChildren(item: NavItem, allowed: Set<string>, isSuperAdmin: boolean): NavChildItem[] {
  if (!item.children?.length) return []
  if (isSuperAdmin) return item.children
  return item.children.filter((child) => itemAllowed(child.href, allowed))
}

function navItemVisible(item: NavItem, allowed: Set<string>, isSuperAdmin: boolean) {
  if (item.superAdminOnly && !isSuperAdmin) return false
  const children = visibleNavChildren(item, allowed, isSuperAdmin)
  if (children.length > 0) return true
  if (isSuperAdmin) return true
  return itemAllowed(item.href, allowed)
}

export function getAllowedNavSections(moduleAccess: string[] | undefined, isSuperAdmin: boolean) {
  const allowed = new Set(moduleAccess ?? [])
  return navSections
    .map((section) => ({
      ...section,
      items: section.items
        .filter((item) => navItemVisible(item, allowed, isSuperAdmin))
        .map((item) => {
          const children = visibleNavChildren(item, allowed, isSuperAdmin)
          if (children.length === 0) return item
          return { ...item, children }
        }),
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
  if (isDashboardJustMetricHref(href)) {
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
