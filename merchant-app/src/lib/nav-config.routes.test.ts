// @vitest-environment happy-dom
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { matchPath, type RouteObject } from 'react-router-dom'

import { appRoutes } from '@/router'
import { translate } from '@/lib/i18n'
import {
  findNavNode,
  resolveNav,
  SETTINGS_NAV,
  topBarLabels,
  topBarTrail,
} from '@/lib/nav-config'
import {
  ADMIN_NAV_ITEMS,
  adminCrumbLabel,
  adminTopBarTrail,
} from '../../../admin-dashboard/src/lib/nav-config'

type Collected = { pattern: string; search: string }

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..')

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

function collectAdminRoutes(): string[] {
  const src = readFileSync(join(ROOT, 'admin-dashboard/src/router.tsx'), 'utf8')
  const paths = [...src.matchAll(/path: '([^']+)'/g)].map((match) => match[1]!)
  const out = new Set<string>(['/'])
  for (const path of paths) {
    if (path.includes('*') || path.startsWith('/login') || path.startsWith('/invite') || path.startsWith('/auth')) {
      continue
    }
    out.add(path.startsWith('/') ? path : `/${path}`)
  }
  return [...out]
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

function instantiateAdmin(pattern: string): string {
  return pattern
    .replace(':tenantId', 'ten-1')
    .replace(':requestId', 'req-1')
    .replace(':provider', 'shopify')
    .replace(':idOrRef', 'bug-1')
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

function walkFiles(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walkFiles(full, acc)
    else if (/\.(tsx|ts)$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name)) acc.push(full)
  }
  return acc
}

const collected = collectAppRoutes(appRoutes)
const patterns = [...new Set(collected.map((row) => row.pattern))]
const adminPatterns = collectAdminRoutes()

const TAB_LABELS = [
  'Liste',
  'List',
  'Suivi des agents',
  'Horaires d’appel',
  'Horaires d\'appel',
  'Appearance',
  'Apparence',
]

describe('top bar location mirrors nav config', () => {
  it('collects every /app route from the live router tree', () => {
    expect(patterns.length).toBeGreaterThan(40)
    expect(patterns).toContain('/app/settings/integrations/p/:provider')
    expect(patterns).toContain('/app/settings/livraison/:provider')
    expect(patterns).toContain('/app/settings/canaux/canaux-vente/:channelId')
  })

  it.each(collected.map((row) => row.pattern))('%s top-bar labels match the nav config', (pattern) => {
    const { pathname, search } = instantiate(pattern)
    const resolved = resolveNav(pathname, search)
    const trail = topBarTrail(pathname, search)
    const t = (key: Parameters<typeof translate>[1]) => translate('fr', key)
    const labels = topBarLabels(trail, t)

    expect(trail.sectionLabelKey).toBe(resolved.sectionLabelKey)
    expect(labels.length).toBeGreaterThan(0)
    expect(labels.length).toBeLessThanOrEqual(2)
    expect(labels.some((label) => TAB_LABELS.includes(label))).toBe(false)

    const last = trail.crumbs[trail.crumbs.length - 1]!
    expect(last.to, `${pattern} last crumb must be the current page`).toBeNull()

    for (const crumb of trail.crumbs.slice(0, -1)) {
      expect(crumb.to, `${pattern} crumb ${crumb.id} must link`).toBeTruthy()
      expect(routeExists(crumb.to!, patterns), `${pattern} crumb ${crumb.id} → ${crumb.to} is not a route`).toBe(true)
    }

    if (pattern === '/app') {
      expect(labels).toEqual(['Accueil'])
      expect(trail.detail).toBe(false)
      return
    }

    if (trail.detail) {
      expect(trail.backTo).toBeTruthy()
      expect(labels[0]).toBe(t(resolved.sectionLabelKey))
      return
    }

    if (labels.length === 1) {
      expect(labels[0]).toBe(t(resolved.sectionLabelKey))
      return
    }

    expect(labels[0]).toBe(t(resolved.sectionLabelKey))
    const leaf = trail.crumbs[1]!
    if (leaf.labelKey) expect(labels[1]).toBe(t(leaf.labelKey))
  })

  it('no live /app route resolves to Page not found', () => {
    for (const pattern of patterns) {
      if (pattern.endsWith('/*') || pattern.endsWith('*')) continue
      const { pathname, search } = instantiate(pattern)
      const resolved = resolveNav(pathname, search)
      expect(resolved.sectionLabelKey, `${pattern} → ${pathname}`).not.toBe('notFound.title')
    }
    const home = resolveNav('/app')
    expect(home.sectionLabelKey).toBe('nav.home')
    expect(home.menuItemId).toBe('home')
  })

  it('section pages show the section name only', () => {
    const t = (key: Parameters<typeof translate>[1]) => translate('fr', key)
    expect(topBarLabels(topBarTrail('/app/orders'), t)).toEqual(['Commandes'])
    expect(topBarLabels(topBarTrail('/app/orders', '?tab=supervision'), t)).toEqual(['Commandes'])
    expect(topBarLabels(topBarTrail('/app/wms/preparation'), t)).toEqual(['Entrepôt'])
    expect(topBarLabels(topBarTrail('/app/products', '?tab=packs'), t)).toEqual(['Produits'])
    expect(topBarLabels(topBarTrail('/app/settings/compte', '?tab=apparence'), t)).toEqual(['Réglages'])
  })

  it('sub-pages show section › page, with a clickable parent', () => {
    const t = (key: Parameters<typeof translate>[1]) => translate('fr', key)
    const handouts = topBarTrail('/app/wms/dotations')
    expect(topBarLabels(handouts, t)).toEqual(['Entrepôt', 'Dotations'])
    expect(handouts.crumbs[0]?.to).toBe('/app/wms/preparation')
    const confirmation = topBarTrail('/app/settings/confirmation/horaires')
    expect(topBarLabels(confirmation, t)).toEqual(['Réglages', 'Confirmation'])
    expect(confirmation.crumbs[0]?.to).toBe('/app/settings/compte')
    expect(topBarLabels(topBarTrail('/app/orders/confirmation'), t)).toEqual(['Commandes', 'Appels à confirmer'])
  })

  it('detail pages show section › item and a back target', () => {
    const t = (key: Parameters<typeof translate>[1]) => translate('fr', key)
    const order = topBarTrail('/app/orders', '?order=ord-1', '#1004')
    expect(order.detail).toBe(true)
    expect(topBarLabels(order, t)).toEqual(['Commandes', '#1004'])
    expect(order.backTo).toBe('/app/orders')
    const product = topBarTrail('/app/products/item-1', '', 'Sneakers')
    expect(product.detail).toBe(true)
    expect(topBarLabels(product, t)).toEqual(['Produits', 'Sneakers'])
    const supplier = topBarTrail('/app/products/achats/fournisseurs/item-1', '', 'Atlas')
    expect(topBarLabels(supplier, t)).toEqual(['Produits', 'Atlas'])
    const handout = topBarTrail('/app/wms/dotations/item-1', '', 'D-12')
    expect(topBarLabels(handout, t)).toEqual(['Entrepôt', 'D-12'])
  })

  it('Shopify sits under Réglages as a detail item', () => {
    const resolved = resolveNav('/app/settings/integrations/p/shopify')
    expect(resolved.sectionLabelKey).toBe('nav.settings')
    expect(resolved.settingsMenuId).toBe('settings.brands')
    const trail = topBarTrail('/app/settings/integrations/p/shopify')
    expect(trail.detail).toBe(true)
    expect(trail.crumbs.map((c) => c.labelKey ?? c.label)).toEqual(['nav.settings', 'nav.provider.shopify'])
    expect(trail.crumbs[0]?.to).toBe('/app/settings/compte')
  })

  it('a sales-channel connection keeps Marques highlighted', () => {
    const resolved = resolveNav('/app/settings/canaux/canaux-vente/ch-1', '', 'Ma boutique')
    expect(resolved.settingsMenuId).toBe('settings.brands')
    const trail = topBarTrail('/app/settings/canaux/canaux-vente/ch-1', '', 'Ma boutique')
    expect(trail.crumbs.map((c) => c.labelKey ?? c.label)).toEqual(['nav.settings', 'Ma boutique'])
  })

  it('Mes points sits under Commandes', () => {
    const resolved = resolveNav('/app/orders/mes-points')
    expect(resolved.menuItemId).toBe('orders.confirmation')
    const t = (key: Parameters<typeof translate>[1]) => translate('fr', key)
    expect(topBarLabels(topBarTrail('/app/orders/mes-points'), t)).toEqual(['Commandes', 'Mes points'])
  })

  it.each(['fr', 'en', 'ar'] as const)('no settings tab is added to the top-bar path (%s)', (locale) => {
    const t = (key: Parameters<typeof translate>[1]) => translate(locale, key)
    for (const item of SETTINGS_NAV) {
      for (const tab of item.tabs ?? []) {
        const href = tab.to ?? (tab.query ? `${item.to}?tab=${tab.query}` : item.to)
        const [pathname, query] = href.split('?')
        const trail = topBarTrail(pathname!, query ? `?${query}` : '')
        const labels = topBarLabels(trail, t)
        expect(labels.length, `${href} → ${labels.join(' › ')}`).toBeLessThanOrEqual(2)
        expect(trail.crumbs.every((crumb) => crumb.kind !== 'tab'), href).toBe(true)
        if (t(tab.labelKey) !== labels[0] && t(tab.labelKey) !== labels[1]) {
          expect(labels.includes(t(tab.labelKey)), `${href} leaked tab ${tab.labelKey}`).toBe(false)
        }
        expect(trail.crumbs[trail.crumbs.length - 1]!.to, href).toBeNull()
      }
    }
  })

  it('Intigo and Shipper sit under Réglages', () => {
    for (const provider of ['intigo', 'shipper'] as const) {
      const resolved = resolveNav(`/app/settings/livraison/${provider}`)
      expect(resolved.sectionLabelKey).toBe('nav.settings')
      expect(resolved.settingsMenuId).toBe('settings.shipping')
      const trail = topBarTrail(`/app/settings/livraison/${provider}`)
      expect(trail.detail).toBe(true)
      expect(trail.crumbs.map((c) => c.labelKey ?? c.label)).toEqual([
        'nav.settings',
        `nav.provider.${provider}`,
      ])
    }
  })

  it('active menu still matches the nav tree', () => {
    for (const pattern of patterns) {
      if (pattern.endsWith('/*') || pattern.endsWith('*')) continue
      const { pathname, search } = instantiate(pattern)
      const resolved = resolveNav(pathname, search)
      const activeId = resolved.settingsMenuId ?? resolved.menuItemId
      if (!activeId) continue
      const menu = findNavNode(activeId) ?? SETTINGS_NAV.find((item) => item.id === activeId)
      expect(menu, `${pattern} active menu ${activeId} is missing from nav config`).toBeTruthy()
    }
  })
})

describe('admin top bar location mirrors nav config', () => {
  it.each(adminPatterns)('%s top-bar labels match the admin nav config', (pattern) => {
    if (pattern === '/login' || pattern.startsWith('/invite') || pattern.startsWith('/auth')) return
    const pathname = instantiateAdmin(pattern)
    const trail = adminTopBarTrail(pathname)
    const item = ADMIN_NAV_ITEMS.find((entry) => entry.id === trail.sectionId)
    expect(item, `${pattern} missing nav item`).toBeTruthy()
    expect(trail.sectionLabelKey).toBe(item!.labelKey)
    const t = (key: string) => key
    const labels = trail.crumbs.map((crumb) => adminCrumbLabel(crumb, t))
    expect(labels[0]).toBe(item!.labelKey)
    if (trail.detail) {
      expect(labels).toHaveLength(2)
      expect(trail.backTo).toBe(item!.to)
      expect(trail.crumbs[0]?.to).toBe(item!.to)
    } else {
      expect(labels).toEqual([item!.labelKey])
    }
  })

  it('merchant detail tabs stay off the path', () => {
    const trail = adminTopBarTrail('/merchants/ten-1', '?tab=billing', 'Atlas Shop')
    expect(trail.crumbs.map((c) => c.label ?? c.labelKey)).toEqual(['nav.merchants', 'Atlas Shop'])
  })
})

describe('old in-page breadcrumb is gone', () => {
  it('no merchant or admin page renders PageBreadcrumb', () => {
    const files = [
      ...walkFiles(join(ROOT, 'merchant-app/src')),
      ...walkFiles(join(ROOT, 'admin-dashboard/src')),
    ]
    for (const file of files) {
      const src = readFileSync(file, 'utf8')
      expect(src.includes('PageBreadcrumb'), file).toBe(false)
      expect(src.includes('page-breadcrumb'), file).toBe(false)
    }
    const merchantBar = readFileSync(join(ROOT, 'merchant-app/src/components/layout/shell-topbar.tsx'), 'utf8')
    const adminBar = readFileSync(join(ROOT, 'admin-dashboard/src/components/layout/shell-topbar.tsx'), 'utf8')
    expect(merchantBar).toContain('ShellLocation')
    expect(adminBar).toContain('ShellLocation')
  })
})
