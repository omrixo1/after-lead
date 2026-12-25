/**
 * Single admin navigation source: sidebar and top-bar location path.
 */
import { matchPath } from 'react-router-dom'
import {
  Activity,
  Bug,
  Building2,
  Inbox,
  LayoutDashboard,
  Link2,
  ScrollText,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react'

export type AdminNavItem = {
  id: string
  to: string
  labelKey: string
  icon: LucideIcon
  end?: boolean
  badge?: boolean
  match?: readonly string[]
}

export type AdminNavGroup = {
  id: string
  labelKey: string
  items: readonly AdminNavItem[]
}

export type AdminCrumb = {
  id: string
  labelKey?: string
  label?: string
  to: string | null
}

export type AdminTopBarTrail = {
  crumbs: AdminCrumb[]
  detail: boolean
  backTo: string | null
  sectionId: string
  sectionLabelKey: string
  icon: LucideIcon
}

export const ADMIN_HOME: AdminNavItem = {
  id: 'platform',
  to: '/',
  labelKey: 'nav.platform',
  icon: LayoutDashboard,
  end: true,
}

export const ADMIN_NAV_GROUPS: readonly AdminNavGroup[] = [
  {
    id: 'ops',
    labelKey: 'nav.group.operations',
    items: [
      {
        id: 'merchants',
        to: '/merchants',
        labelKey: 'nav.merchants',
        icon: Building2,
        match: ['/merchants/:tenantId'],
      },
      {
        id: 'requests',
        to: '/requests',
        labelKey: 'nav.requests',
        icon: Inbox,
        badge: true,
        match: ['/requests/:requestId'],
      },
      {
        id: 'bugReports',
        to: '/bug-reports',
        labelKey: 'nav.bugReports',
        icon: Bug,
        match: ['/bug-reports/:idOrRef'],
      },
    ],
  },
  {
    id: 'platform',
    labelKey: 'nav.group.platform',
    items: [
      {
        id: 'apps',
        to: '/integrations',
        labelKey: 'nav.apps',
        icon: Link2,
        match: ['/integrations/:provider'],
      },
      { id: 'ai', to: '/ai', labelKey: 'nav.ai', icon: Sparkles },
      { id: 'monitoring', to: '/monitoring', labelKey: 'nav.monitoring', icon: Activity },
    ],
  },
  {
    id: 'admin',
    labelKey: 'nav.group.administration',
    items: [
      { id: 'admins', to: '/admins', labelKey: 'nav.admins', icon: Users },
      { id: 'audit', to: '/audit', labelKey: 'nav.audit', icon: ScrollText },
      { id: 'company', to: '/settings/company', labelKey: 'nav.company', icon: Building2 },
    ],
  },
]

export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  ADMIN_HOME,
  ...ADMIN_NAV_GROUPS.flatMap((group) => group.items),
]

function normalizePath(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith('/')) return pathname.slice(0, -1)
  return pathname || '/'
}

function matchItem(item: AdminNavItem, pathname: string): Record<string, string> | null {
  const patterns = [item.to, ...(item.match ?? [])]
  for (const pattern of patterns) {
    const matched = matchPath({ path: pattern, end: true }, pathname)
    if (matched) return matched.params as Record<string, string>
  }
  if (item.to !== '/' && (pathname === item.to || pathname.startsWith(`${item.to}/`))) {
    return {}
  }
  return null
}

export function adminCrumbLabel(
  crumb: AdminCrumb,
  t: (key: string) => string,
): string {
  if (crumb.label) return crumb.label
  if (crumb.labelKey) return t(crumb.labelKey)
  return crumb.id
}

/** Tabs (`?tab=`) stay off the path. Detail records get a back target to the section list. */
export function adminTopBarTrail(
  pathname: string,
  _search = '',
  detail?: string | null,
): AdminTopBarTrail {
  const path = normalizePath(pathname)
  const item =
    ADMIN_NAV_ITEMS.find((entry) => matchItem(entry, path)) ?? ADMIN_HOME
  const params = matchItem(item, path) ?? {}
  const detailId =
    params.tenantId ?? params.requestId ?? params.idOrRef ?? params.provider ?? null
  const sectionCrumb: AdminCrumb = {
    id: item.id,
    labelKey: item.labelKey,
    to: item.to,
  }

  if (detailId) {
    return {
      crumbs: [
        { ...sectionCrumb, to: item.to },
        { id: `detail:${item.id}`, label: detail?.trim() || detailId, to: null },
      ],
      detail: true,
      backTo: item.to,
      sectionId: item.id,
      sectionLabelKey: item.labelKey,
      icon: item.icon,
    }
  }

  return {
    crumbs: [{ ...sectionCrumb, to: null }],
    detail: false,
    backTo: null,
    sectionId: item.id,
    sectionLabelKey: item.labelKey,
    icon: item.icon,
  }
}
