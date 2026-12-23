// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { matchPath, type RouteObject } from 'react-router-dom'

import { appRoutes } from '@/router'
import { translate } from '@/lib/i18n'
import {
  crumbLabel,
  displayCrumbs,
  findNavNode,
  resolveNav,
  SETTINGS_NAV,
} from '@/lib/nav-config'

type Collected = { pattern: string; search: string }

function joinPath(parent: string, path: string | undefined): string {
  if (!path) return parent
  if (path.startsWith('/')) return path
  if (!parent || parent === '/') return `/${path}`
  return `${parent.replace(/\/$/, '')}/${path}`
}

function collectAppRoutes(routes: RouteObject[], parent = ''): Collected[] {
  const out: Collected[] = []
  for (const route of routes) {
    const full = joinPath(parent, route.path)
    if (route.index && (parent === '/app' || parent.startsWith('/app/'))) {
      out.push({ pattern: parent || '/app', search: '' })
    } else if (route.path && (full === '/app' || full.startsWith('/app/'))) {
      out.push({ pattern: full, search: '' })
    }
    if (route.children?.length) collectAppRoutes(route.children, route.path ? full : parent).forEach((row) => out.push(row))
  }
  return out
}

function instantiate(pattern: string): { pathname: string; search: string } {
  let pathname = pattern
  if (pathname.includes('/integrations/p/:provider')) pathname = pathname.replace(':provider', 'shopify')
  else if (pathname.includes('/livraison/:provider') || pathname.includes('/apps/:provider')) {
    pathname = pathname.replace(':provider', 'intigo')
  } else {
    pathname = pathname
      .replace(':channelId', 'ch-1')
      .replace(':conversationId', 'conv-1')
      .replace(':warehouseId', 'wh-1')
      .replace(':reportPath', 'commandes')
      .replace(':section', 'encaissements')
      .replace(':lotId', 'lot-1')
      .replace(':waveId', 'wave-1')
      .replace(':taskId', 'task-1')
      .replace(':runId', 'run-1')
      .replace(':provider', 'shopify')
      .replace(':id', 'item-1')
      .replace('/*', '/missing-page')
      .replace('*', 'missing-page')
  }
  return { pathname, search: '' }
}

function routeExists(href: string, patterns: string[]): boolean {
  const pathname = href.split('?')[0] ?? href
  return patterns.some((pattern) => {
    if (pattern.endsWith('/*') || pattern.endsWith('*')) {
      return Boolean(matchPath({ path: pattern, end: false }, pathname))
    }
    return Boolean(matchPath({ path: pattern, end: true }, pathname))
  })
}

const collected = collectAppRoutes(appRoutes)
const patterns = [...new Set(collected.map((row) => row.pattern))]

describe('nav breadcrumbs mirror router.tsx', () => {
  it('collects every /app route from the live router tree', () => {
    expect(patterns.length).toBeGreaterThan(40)
    expect(patterns).toContain('/app/settings/integrations/p/:provider')
    expect(patterns).toContain('/app/settings/livraison/:provider')
    expect(patterns).toContain('/app/settings/canaux/canaux-vente/:channelId')
  })

  it.each(collected.map((row) => row.pattern))('%s has a breadcrumb whose links exist and whose parent menu matches', (pattern) => {
    const { pathname, search } = instantiate(pattern)
    const resolved = resolveNav(pathname, search)
    if (pattern === '/app') {
      expect(resolved.sectionLabelKey).toBe('nav.home')
      expect(resolved.crumbs).toEqual([])
      return
    }
    expect(resolved.crumbs.length, `${pattern} is missing a breadcrumb`).toBeGreaterThan(0)

    const last = resolved.crumbs[resolved.crumbs.length - 1]!
    expect(last.to, `${pattern} last crumb must be the current page`).toBeNull()

    for (const crumb of resolved.crumbs.slice(0, -1)) {
      expect(crumb.to, `${pattern} crumb ${crumb.id} must link`).toBeTruthy()
      expect(routeExists(crumb.to!, patterns), `${pattern} crumb ${crumb.id} → ${crumb.to} is not a route`).toBe(true)
    }

    const activeId = resolved.settingsMenuId ?? resolved.menuItemId
    if (!activeId) return
    const menu = findNavNode(activeId) ?? SETTINGS_NAV.find((item) => item.id === activeId)
    expect(menu, `${pattern} active menu ${activeId} is missing from nav config`).toBeTruthy()
    const inCrumbs = resolved.crumbs.some(
      (crumb) => crumb.id === activeId || (menu && 'labelKey' in menu && crumb.labelKey === menu.labelKey),
    )
    expect(inCrumbs, `${pattern} active menu ${activeId} is not the crumb parent`).toBe(true)
  })

  it('no live /app route resolves to Page not found', () => {
    for (const pattern of patterns) {
      if (pattern.endsWith('/*') || pattern.endsWith('*')) continue
      const { pathname, search } = instantiate(pattern)
      const resolved = resolveNav(pathname, search)
      expect(resolved.sectionLabelKey, `${pattern} → ${pathname}`).not.toBe('notFound.title')
      expect(
        resolved.crumbs.some((c) => c.labelKey === 'notFound.title'),
        `${pattern} breadcrumb is Page not found`,
      ).toBe(false)
    }
    const home = resolveNav('/app')
    expect(home.sectionLabelKey).toBe('nav.home')
    expect(home.crumbs).toEqual([])
    expect(home.menuItemId).toBe('home')
  })

  it('Shopify is Réglages › Marques & boutiques › Canaux de vente › Shopify', () => {
    const resolved = resolveNav('/app/settings/integrations/p/shopify')
    expect(resolved.sectionLabelKey).toBe('nav.settings')
    expect(resolved.settingsMenuId).toBe('settings.brands')
    expect(resolved.crumbs.map((c) => c.labelKey ?? c.label)).toEqual([
      'nav.settings',
      'settings.nav.brands',
      'settings.channelsGroup.tab.salesChannels',
      'nav.provider.shopify',
    ])
    expect(resolved.crumbs.map((c) => c.to)).toEqual([
      '/app/settings/compte',
      '/app/settings/marques',
      '/app/settings/marques?tab=canaux',
      null,
    ])
  })

  it('a sales-channel connection keeps Marques highlighted', () => {
    const resolved = resolveNav('/app/settings/canaux/canaux-vente/ch-1', '', 'Ma boutique')
    expect(resolved.settingsMenuId).toBe('settings.brands')
    expect(resolved.crumbs.map((c) => c.labelKey ?? c.label)).toEqual([
      'nav.settings',
      'settings.nav.brands',
      'settings.channelsGroup.tab.salesChannels',
      'Ma boutique',
    ])
  })

  it('Mes points sits under Commandes › Appels à confirmer', () => {
    const resolved = resolveNav('/app/orders/mes-points')
    expect(resolved.menuItemId).toBe('orders.confirmation')
    expect(resolved.crumbs.map((c) => c.labelKey ?? c.label)).toEqual([
      'nav.orders',
      'nav.orders.confirmation',
      'upsell.points.myPoints',
    ])
    expect(resolved.crumbs.map((c) => c.to)).toEqual([
      '/app/orders',
      '/app/orders/confirmation',
      null,
    ])
  })

  const trail = (href: string, locale: 'fr' | 'en' | 'ar' = 'en') => {
    const [pathname, query] = href.split('?')
    const t = (key: Parameters<typeof translate>[1]) => translate(locale, key)
    const crumbs = displayCrumbs(resolveNav(pathname!, query ? `?${query}` : ''), t)
    return { labels: crumbs.map((c) => crumbLabel(c, t)), last: crumbs[crumbs.length - 1]! }
  }

  it('a tab named like its section is not repeated', () => {
    expect(trail('/app/settings/compte').labels).toEqual(['Settings', 'My account'])
    expect(trail('/app/settings/compte?tab=apparence').labels).toEqual(['Settings', 'My account', 'Appearance'])
    expect(trail('/app/settings/entreprise').labels).toEqual(['Settings', 'Company'])
    expect(trail('/app/settings/marques').labels).toHaveLength(2)
    expect(trail('/app/settings/equipe').labels).toHaveLength(3)
    expect(trail('/app/settings/compte').last.to).toBeNull()
  })

  it.each(['fr', 'en', 'ar'] as const)('no settings tab repeats its section (%s)', (locale) => {
    for (const item of SETTINGS_NAV) {
      for (const tab of item.tabs ?? []) {
        const href = tab.to ?? (tab.query ? `${item.to}?tab=${tab.query}` : item.to)
        const { labels, last } = trail(href, locale)
        expect(new Set(labels).size, `${href} → ${labels.join(' › ')}`).toBe(labels.length)
        expect(last.to, href).toBeNull()
      }
    }
  })

  it('Intigo and Shipper sit under Réglages › Livraison', () => {
    for (const provider of ['intigo', 'shipper'] as const) {
      const resolved = resolveNav(`/app/settings/livraison/${provider}`)
      expect(resolved.sectionLabelKey).toBe('nav.settings')
      expect(resolved.settingsMenuId).toBe('settings.shipping')
      expect(resolved.crumbs.map((c) => c.labelKey ?? c.label)).toEqual([
        'nav.settings',
        'settings.nav.shipping',
        `nav.provider.${provider}`,
      ])
      expect(resolved.crumbs.some((c) => c.labelKey === 'settings.nav.integrations')).toBe(false)
    }
    const fromOldUrl = resolveNav('/app/settings/integrations/p/intigo')
    expect(fromOldUrl.settingsMenuId).toBe('settings.shipping')
    expect(fromOldUrl.crumbs.map((c) => c.labelKey ?? c.label)).toEqual([
      'nav.settings',
      'settings.nav.shipping',
      'nav.provider.intigo',
    ])
  })
})
