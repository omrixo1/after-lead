/**
 * Single navigation source: sidebar sections, Réglages left menu, page tabs,
 * and the top-bar location path.
 */
import { matchPath } from 'react-router-dom'

import type { MessageKey } from '@/lib/i18n'
import { SHIPPING_SETTINGS_KEYS } from '@/lib/integrations'
import {
  ANALYTICS_NAV,
  FINANCE_NAV,
  HR_NAV,
  ORDERS_NAV,
  PRODUCTS_NAV,
  SHIPPING_NAV,
  WAREHOUSE_NAV,
  type MerchantNavItem,
} from '@/lib/merchant-nav'
import {
  CONFIRMATION_HUB_TABS,
  INVENTORY_HUB_TABS,
  WORKFLOW_HUB_TABS,
} from '@/pages/settings/settings-hub-tabs'

export type NavTab = {
  id: string
  labelKey: MessageKey
  /** Query `?tab=` value. Omit for the default tab (no query). */
  query?: string
  /** Absolute path for path-based hub tabs. */
  to?: string
}

export type SettingsNavItem = {
  id: string
  to: string
  labelKey: MessageKey
  match?: readonly string[]
  tabs?: readonly NavTab[]
  children?: readonly NavNode[]
}

export type NavNode = {
  id: string
  labelKey: MessageKey
  to?: string
  end?: boolean
  /** Extra path patterns that belong to this node (`:param` allowed). */
  match?: readonly string[]
  tabs?: readonly NavTab[]
  children?: readonly NavNode[]
  /** Sidebar / settings menu item that should highlight for this node. */
  menuId?: string
  settingsMenuId?: string
}

export type ResolvedCrumb = {
  id: string
  labelKey?: MessageKey
  label?: string
  to: string | null
  kind?: 'tab' | 'detail'
}

export type TopBarTrail = {
  crumbs: ResolvedCrumb[]
  detail: boolean
  backTo: string | null
  sectionId: string
  sectionLabelKey: MessageKey
}

export type NavResolution = {
  crumbs: ResolvedCrumb[]
  sectionId: string
  sectionLabelKey: MessageKey
  menuItemId: string | null
  settingsMenuId: string | null
}

export const SETTINGS_ACCOUNT_TABS: readonly NavTab[] = [
  { id: 'profil', labelKey: 'settings.nav.account' },
  { id: 'apparence', labelKey: 'settings.nav.appearance', query: 'apparence' },
  { id: 'notifications', labelKey: 'settings.nav.notifications', query: 'notifications' },
  { id: 'securite', labelKey: 'settings.nav.security', query: 'securite' },
]

export const SETTINGS_COMPANY_TABS: readonly NavTab[] = [
  { id: 'entreprise', labelKey: 'settings.nav.company' },
  { id: 'modules', labelKey: 'settings.nav.modules', query: 'modules' },
]

export const SETTINGS_BRANDS_TABS: readonly NavTab[] = [
  { id: 'marques', labelKey: 'settings.nav.brands' },
  { id: 'canaux', labelKey: 'settings.channelsGroup.tab.salesChannels', query: 'canaux' },
  { id: 'sync-stock', labelKey: 'nav.products.stockSync', query: 'sync-stock' },
  { id: 'sync-catalogue', labelKey: 'nav.products.catalogSync', query: 'sync-catalogue' },
]

export const SETTINGS_TEAM_TABS: readonly NavTab[] = [
  { id: 'users', labelKey: 'settings.nav.users' },
  { id: 'teams', labelKey: 'settings.nav.teams', query: 'teams' },
  { id: 'presence', labelKey: 'settings.nav.presence', query: 'presence' },
]

export const SETTINGS_SHIPPING_TABS: readonly NavTab[] = [
  { id: 'options', labelKey: 'settings.shipping.tab.options' },
  { id: 'transporteurs', labelKey: 'settings.shipping.tab.carriers', query: 'transporteurs' },
]

export const CATALOG_TABS: readonly NavTab[] = [
  { id: 'produits', labelKey: 'nav.tab.produits' },
  { id: 'packs', labelKey: 'nav.tab.packs', query: 'packs' },
  { id: 'categories', labelKey: 'nav.tab.categories', query: 'categories' },
  { id: 'a-lier', labelKey: 'nav.tab.a-lier', query: 'a-lier' },
  { id: 'offres', labelKey: 'nav.tab.offres', query: 'offres' },
  { id: 'conflits', labelKey: 'nav.tab.conflits', query: 'conflits' },
]

export const STOCK_PAGE_TABS: readonly NavTab[] = [
  { id: 'disponible', labelKey: 'nav.tab.disponible' },
  { id: 'mouvements', labelKey: 'nav.tab.mouvements', query: 'mouvements' },
  { id: 'comptage', labelKey: 'nav.tab.comptage', query: 'comptage' },
  { id: 'endommage', labelKey: 'nav.tab.endommage', query: 'endommage' },
]

export const PURCHASING_TABS: readonly NavTab[] = [
  { id: 'fournisseurs', labelKey: 'nav.tab.fournisseurs' },
  { id: 'bons', labelKey: 'nav.tab.bons', query: 'bons' },
]

export const ORDERS_TABS: readonly NavTab[] = [
  { id: 'list', labelKey: 'nav.tab.list' },
  { id: 'supervision', labelKey: 'nav.tab.supervision', query: 'supervision' },
]

export const PREP_CLASSIC_TABS: readonly NavTab[] = [
  { id: 'vagues', labelKey: 'wmsWave.list' },
  { id: 'commande-seule', labelKey: 'wmsWave.fallback', query: 'commande-seule' },
  { id: 'colis-prets', labelKey: 'nav.tab.colis-prets', query: 'colis-prets' },
  { id: 'emballage', labelKey: 'nav.tab.emballage', query: 'emballage' },
]

/** PARCEL_ONLY: À étiqueter is a single page (no tabs). Kept empty so old tab ids stay hidden. */
export const PREP_PARCEL_TABS: readonly NavTab[] = []

export const RECEPTION_TABS: readonly NavTab[] = [
  { id: 'receptionner', labelKey: 'nav.tab.receptionner' },
  { id: 'ranger', labelKey: 'nav.tab.ranger', query: 'ranger' },
]

export const FINANCE_TABS: readonly NavTab[] = [
  { id: 'vue-ensemble', labelKey: 'finance.overview.title' },
  { id: 'encaissements', labelKey: 'finance.remittances.title', query: 'encaissements' },
  { id: 'depenses', labelKey: 'finance.expenses.title', query: 'depenses' },
  { id: 'salaires', labelKey: 'finance.payroll.title', query: 'salaires' },
  { id: 'fournisseurs-a-payer', labelKey: 'finance.payables.title', query: 'fournisseurs-a-payer' },
  { id: 'rapports', labelKey: 'finance.reports.title', query: 'rapports' },
]

export const ANALYTICS_TABS: readonly NavTab[] = [
  { id: 'overview', labelKey: 'nav.tab.overview' },
  { id: 'commandes', labelKey: 'nav.analytics.orders', query: 'commandes' },
  { id: 'confirmations', labelKey: 'nav.analytics.confirmations', query: 'confirmations' },
  { id: 'agents', labelKey: 'nav.analytics.agents', query: 'agents' },
  { id: 'equipes', labelKey: 'nav.analytics.teams', query: 'equipes' },
  { id: 'presence', labelKey: 'nav.analytics.presence', query: 'presence' },
  { id: 'entrepot', labelKey: 'nav.tab.entrepot', query: 'entrepot' },
  { id: 'preparation', labelKey: 'nav.analytics.preparation', query: 'preparation' },
  { id: 'livraison', labelKey: 'nav.analytics.delivery', query: 'livraison' },
  { id: 'produits', labelKey: 'nav.analytics.products', query: 'produits' },
  { id: 'leads', labelKey: 'nav.analytics.leads', query: 'leads' },
]

export const POS_NAV: readonly NavNode[] = [
  { id: 'pos.sell', to: '/app/pos', end: true, labelKey: 'pos.nav.sell', menuId: 'pos' },
  { id: 'pos.checkout', to: '/app/pos/encaisser', labelKey: 'pos.nav.sell', menuId: 'pos' },
  {
    id: 'pos.sales',
    to: '/app/pos/ventes',
    labelKey: 'pos.nav.sales',
    menuId: 'pos',
    match: ['/app/pos/ventes/:id'],
  },
  { id: 'pos.products', to: '/app/pos/produits', labelKey: 'pos.nav.products', menuId: 'pos' },
  { id: 'pos.settings', to: '/app/pos/reglages', labelKey: 'pos.nav.settings', menuId: 'pos' },
]

function hubTabs(tabs: readonly { id: string; to: string; label: MessageKey }[]): NavTab[] {
  return tabs.map((tab) => ({ id: tab.id, to: tab.to, labelKey: tab.label }))
}

function itemNode(item: MerchantNavItem, extra?: Partial<NavNode>): NavNode {
  return {
    id: item.id,
    to: item.to,
    end: item.end,
    labelKey: item.labelKey as MessageKey,
    menuId: item.id,
    ...extra,
  }
}

export const SETTINGS_NAV: readonly SettingsNavItem[] = [
  {
    id: 'settings.account',
    to: '/app/settings/compte',
    labelKey: 'settings.nav.accountHub',
    tabs: SETTINGS_ACCOUNT_TABS,
  },
  {
    id: 'settings.company',
    to: '/app/settings/entreprise',
    labelKey: 'settings.nav.company',
    tabs: SETTINGS_COMPANY_TABS,
  },
  {
    id: 'settings.brands',
    to: '/app/settings/marques',
    labelKey: 'settings.nav.brands',
    tabs: SETTINGS_BRANDS_TABS,
    children: [
      {
        id: 'settings.channel',
        labelKey: 'settings.channelsGroup.tab.salesChannels',
        match: ['/app/settings/canaux/canaux-vente/:channelId'],
        settingsMenuId: 'settings.brands',
      },
      {
        id: 'settings.salesChannelApp',
        labelKey: 'settings.channelsGroup.tab.salesChannels',
        match: ['/app/settings/integrations/p/:provider'],
        settingsMenuId: 'settings.brands',
      },
    ],
  },
  {
    id: 'settings.team',
    to: '/app/settings/equipe',
    labelKey: 'settings.nav.usersTeamsGroup',
    tabs: SETTINGS_TEAM_TABS,
    children: [
      {
        id: 'settings.team.editor',
        labelKey: 'settings.nav.teams',
        match: ['/app/settings/equipe/teams/:id'],
        settingsMenuId: 'settings.team',
      },
    ],
  },
  {
    id: 'settings.workflow',
    to: '/app/settings/workflow',
    labelKey: 'settings.nav.workflow',
    tabs: hubTabs(WORKFLOW_HUB_TABS),
  },
  {
    id: 'settings.confirmation',
    to: '/app/settings/confirmation',
    labelKey: 'settings.nav.confirmation',
    match: ['/app/settings/confirmation'],
    tabs: hubTabs(CONFIRMATION_HUB_TABS),
  },
  {
    id: 'settings.inventory',
    to: '/app/settings/inventaire/source',
    labelKey: 'settings.nav.stockHub',
    match: ['/app/settings/inventaire', '/app/settings/inventaire/source'],
    tabs: hubTabs(INVENTORY_HUB_TABS),
  },
  {
    id: 'settings.shipping',
    to: '/app/settings/livraison',
    labelKey: 'settings.nav.shipping',
    tabs: SETTINGS_SHIPPING_TABS,
    children: [
      {
        id: 'settings.carrier',
        labelKey: 'settings.nav.shipping',
        match: ['/app/settings/livraison/:provider'],
        settingsMenuId: 'settings.shipping',
      },
    ],
  },
  { id: 'settings.ai', to: '/app/settings/assistant-ia', labelKey: 'settings.nav.aiAccess' },
  { id: 'settings.activity', to: '/app/settings/activite', labelKey: 'settings.nav.activity' },
]

export const APP_NAV: readonly NavNode[] = [
  { id: 'home', to: '/app', end: true, labelKey: 'nav.home', menuId: 'home' },
  { id: 'calendar', to: '/app/calendar', labelKey: 'nav.calendar', menuId: 'calendar' },
  {
    id: 'orders',
    to: '/app/orders',
    labelKey: 'nav.orders',
    children: [
      itemNode(ORDERS_NAV[0]!, {
        children: [
          {
            id: 'orders.mesPoints',
            to: '/app/orders/mes-points',
            labelKey: 'upsell.points.myPoints',
            menuId: 'orders.confirmation',
          },
        ],
      }),
      itemNode(ORDERS_NAV[1]!, {
        tabs: ORDERS_TABS,
        match: ['/app/orders/:id'],
      }),
    ],
  },
  {
    id: 'warehouse',
    to: '/app/wms/preparation',
    labelKey: 'nav.warehouse',
    children: [
      itemNode(WAREHOUSE_NAV.find((i) => i.id === 'warehouse.preparation')!, {
        tabs: PREP_CLASSIC_TABS,
        match: [
          '/app/wms/pick',
          '/app/wms/pick/:taskId',
          '/app/wms/pick/wave/:waveId',
          '/app/wms/pick/wave/:waveId/sort',
          '/app/wms/pack',
        ],
      }),
      itemNode(WAREHOUSE_NAV.find((i) => i.id === 'warehouse.handouts')!),
      itemNode(WAREHOUSE_NAV.find((i) => i.id === 'warehouse.readyBags')!),
      itemNode(WAREHOUSE_NAV.find((i) => i.id === 'warehouse.toLabel')!),
      itemNode(WAREHOUSE_NAV.find((i) => i.id === 'warehouse.reception')!, {
        tabs: RECEPTION_TABS,
        match: ['/app/wms/putaway', '/app/wms/putaway/:taskId'],
      }),
      {
        id: 'warehouse.move',
        to: '/app/wms/move',
        labelKey: 'nav.wms.move',
        menuId: 'warehouse.preparation',
      },
      {
        id: 'warehouse.locations',
        to: '/app/wms/locations',
        labelKey: 'nav.warehouse.locations',
        menuId: 'warehouse.preparation',
        match: [
          '/app/wms/warehouses/:warehouseId/layout',
          '/app/wms/map',
          '/app/wms/layout',
        ],
      },
    ],
  },
  {
    id: 'shipping',
    to: '/app/orders/expedition',
    labelKey: 'nav.shipping',
    children: [
      itemNode(SHIPPING_NAV[0]!, {
        match: ['/app/orders/expedition/lots/:lotId', '/app/orders/expedition/parcels'],
      }),
      itemNode(SHIPPING_NAV[1]!),
    ],
  },
  {
    id: 'products',
    to: '/app/products',
    labelKey: 'nav.products',
    children: [
      itemNode(PRODUCTS_NAV[0]!, {
        tabs: CATALOG_TABS,
        match: ['/app/products/:id'],
      }),
      itemNode(PRODUCTS_NAV[1]!, { tabs: STOCK_PAGE_TABS }),
      itemNode(PRODUCTS_NAV[2]!, {
        tabs: PURCHASING_TABS,
        match: ['/app/products/achats/fournisseurs/:id'],
      }),
    ],
  },
  {
    id: 'finance',
    to: '/app/finance',
    labelKey: 'nav.finance',
    children: [itemNode(FINANCE_NAV[0]!, { tabs: FINANCE_TABS })],
  },
  {
    id: 'hr',
    to: '/app/hr/employees',
    labelKey: 'nav.hr',
    children: [
      itemNode(HR_NAV[0]!),
      itemNode(HR_NAV[1]!),
      itemNode(HR_NAV[2]!, { match: ['/app/hr/payroll/:runId'] }),
      itemNode(HR_NAV[3]!),
    ],
  },
  {
    id: 'analytics',
    to: '/app/analytics',
    labelKey: 'nav.analytics',
    children: [itemNode(ANALYTICS_NAV[0]!, { tabs: ANALYTICS_TABS })],
  },
  {
    id: 'pos',
    to: '/app/pos',
    labelKey: 'nav.pos',
    menuId: 'pos',
    children: [...POS_NAV],
  },
  {
    id: 'settings',
    to: '/app/settings/compte',
    labelKey: 'nav.settings',
    menuId: 'settings',
    children: SETTINGS_NAV.map((item) => ({
      id: item.id,
      to: item.to,
      labelKey: item.labelKey,
      tabs: item.tabs,
      children: item.children,
      settingsMenuId: item.id,
      match: item.match,
    })),
  },
  {
    id: 'ai',
    to: '/app/ai',
    labelKey: 'settings.nav.aiAccess',
    match: ['/app/ai/:conversationId'],
    menuId: 'home',
  },
  { id: 'ui', to: '/app/_ui', labelKey: 'nav.home', menuId: 'home' },
  { id: 'notFound', labelKey: 'notFound.title', match: ['/app/*'] },
]

const PATH_ALIASES: Record<string, string> = {
  '/app/settings': '/app/settings/compte',
  '/app/settings/profil': '/app/settings/compte',
  '/app/settings/apparence': '/app/settings/compte?tab=apparence',
  '/app/settings/notifications': '/app/settings/compte?tab=notifications',
  '/app/settings/securite': '/app/settings/compte?tab=securite',
  '/app/settings/modules': '/app/settings/entreprise?tab=modules',
  '/app/settings/canaux': '/app/settings/marques',
  '/app/settings/canaux/canaux-vente': '/app/settings/marques?tab=canaux',
  '/app/settings/integrations': '/app/settings/marques?tab=canaux',
  '/app/settings/integrations/connexions': '/app/settings/marques?tab=canaux',
  '/app/settings/users': '/app/settings/equipe',
  '/app/settings/teams': '/app/settings/equipe?tab=teams',
  '/app/settings/presence': '/app/settings/equipe?tab=presence',
  '/app/settings/workflow/regles-stock': '/app/settings/inventaire/regles-stock',
  '/app/settings/workflow/transmission': '/app/settings/workflow',
  '/app/products/stock-sync': '/app/settings/marques?tab=sync-stock',
  '/app/products/categories': '/app/products?tab=categories',
  '/app/products/movements': '/app/products/inventory?tab=mouvements',
  '/app/products/catalog-sync': '/app/products?tab=a-lier',
  '/app/products/unmapped': '/app/products?tab=a-lier',
  '/app/products/locations': '/app/settings/inventaire/entrepots',
  '/app/products/approvisionnement/fournisseurs': '/app/products/achats?tab=fournisseurs',
  '/app/products/approvisionnement/bons-de-commande': '/app/products/achats?tab=bons',
  '/app/products/approvisionnement/receptions': '/app/wms/reception?tab=receptionner',
  '/app/orders/supervision': '/app/orders?tab=supervision',
  '/app/orders/expedier': '/app/orders/expedition',
  '/app/orders/verification': '/app/orders/expedition',
  '/app/orders/manifests': '/app/orders/expedition',
  '/app/orders/lots': '/app/orders',
  '/app/wms': '/app/wms/preparation',
  '/app/wms/pick': '/app/wms/preparation',
  '/app/wms/pack': '/app/wms/preparation?tab=emballage',
  '/app/wms/putaway': '/app/wms/reception?tab=ranger',
  '/app/wms/structure': '/app/settings/inventaire/entrepot',
  '/app/wms/team': '/app/analytics?tab=entrepot',
  '/app/wms/labels': '/app/wms/preparation',
  '/app/wms/counts': '/app/products/inventory?tab=comptage',
  '/app/analytics/entrepot': '/app/analytics?tab=entrepot',
  '/app/analytics/finance': '/app/finance?tab=rapports',
  '/app/finance/rapports': '/app/finance?tab=rapports',
  '/app/hr': '/app/hr/employees',
  '/app/hr/presence': '/app/hr/employees',
  '/app/apps': '/app/settings/livraison?tab=transporteurs',
  '/app/apps/shopify': '/app/settings/marques',
  '/app/apps/woocommerce': '/app/settings/marques',
}

const PROVIDER_LABEL: Record<string, MessageKey> = {
  shopify: 'nav.provider.shopify',
  woocommerce: 'nav.provider.woocommerce',
  intigo: 'nav.provider.intigo',
  shipper: 'nav.provider.shipper',
}

function splitHref(href: string): { pathname: string; search: string } {
  const q = href.indexOf('?')
  if (q < 0) return { pathname: href, search: '' }
  return { pathname: href.slice(0, q), search: href.slice(q) }
}

function normalizePath(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith('/')) return pathname.slice(0, -1)
  return pathname || '/app'
}

export function canonicalizeLocation(pathname: string, search = ''): { pathname: string; search: string } {
  let path = normalizePath(pathname)
  let nextSearch = search.startsWith('?') || !search ? search : `?${search}`
  for (let hop = 0; hop < 6; hop++) {
    const alias = PATH_ALIASES[path]
    if (!alias) break
    const split = splitHref(alias)
    path = split.pathname
    if (split.search) nextSearch = split.search
  }
  const financeSection = matchPath({ path: '/app/finance/:section', end: true }, path)
  if (financeSection?.params.section) {
    return { pathname: '/app/finance', search: `?tab=${financeSection.params.section}` }
  }
  const analyticsReport = matchPath({ path: '/app/analytics/:reportPath', end: true }, path)
  if (analyticsReport?.params.reportPath) {
    return { pathname: '/app/analytics', search: `?tab=${analyticsReport.params.reportPath}` }
  }
  if (path.startsWith('/app/apps/') && path !== '/app/apps') {
    const provider = path.slice('/app/apps/'.length)
    if (provider && !provider.includes('/')) {
      return { pathname: `/app/settings/livraison/${provider}`, search: '' }
    }
  }
  if (path.startsWith('/app/settings/integrations/p/')) {
    const provider = path.slice('/app/settings/integrations/p/'.length)
    if (SHIPPING_SETTINGS_KEYS.has(provider)) {
      return { pathname: `/app/settings/livraison/${provider}`, search: '' }
    }
  }
  return { pathname: path, search: nextSearch }
}

function tabHref(parentTo: string, tab: NavTab): string {
  if (tab.to) return tab.to
  if (!tab.query) return parentTo
  return `${parentTo}?tab=${tab.query}`
}

function readTab(search: string): string | null {
  const raw = search.startsWith('?') ? search.slice(1) : search
  return new URLSearchParams(raw).get('tab')
}

type Hit = { chain: NavNode[]; tab?: NavTab; params: Record<string, string>; score: number }

function patternsOf(node: NavNode): string[] {
  const out: string[] = []
  if (node.to) out.push(node.to)
  if (node.match) out.push(...node.match)
  if (node.tabs) {
    for (const tab of node.tabs) {
      if (tab.to) out.push(tab.to)
    }
  }
  return out
}

function matchNode(node: NavNode, pathname: string): { params: Record<string, string>; score: number } | null {
  let best: { params: Record<string, string>; score: number } | null = null
  for (const pattern of patternsOf(node)) {
    const end = node.end === true && pattern === node.to
    const matched = matchPath({ path: pattern, end: pattern.includes(':') || pattern.endsWith('/*') ? true : end }, pathname)
    if (!matched) continue
    // `/app/*` matches `/app` with an empty splat in React Router; that is the index, not a missing page.
    if (pattern.endsWith('/*') && !String(matched.params['*'] ?? '').trim()) continue
    const score = pattern.includes('*')
      ? 0
      : pattern.split('/').filter(Boolean).length * 10 + (pattern.includes(':') ? 1 : 5)
    if (!best || score > best.score) {
      best = { params: matched.params as Record<string, string>, score }
    }
  }
  if (!best && node.to && !node.end && (pathname === node.to || pathname.startsWith(`${node.to}/`))) {
    best = { params: {}, score: node.to.split('/').filter(Boolean).length }
  }
  return best
}

function walk(nodes: readonly NavNode[], chain: NavNode[], pathname: string, search: string, hits: Hit[]) {
  for (const node of nodes) {
    const next = [...chain, node]
    const matched = matchNode(node, pathname)
    if (matched) {
      const tabQuery = readTab(search)
      let tab: NavTab | undefined
      if (node.tabs?.length) {
        tab =
          node.tabs.find((t) => (t.query ?? t.id) === tabQuery) ??
          (tabQuery ? undefined : node.tabs[0])
        if (tab?.to && pathname === tab.to) tab = tab
      }
      hits.push({ chain: next, tab, params: matched.params, score: matched.score + next.length })
    }
    if (node.tabs) {
      for (const tab of node.tabs) {
        if (tab.to && (pathname === tab.to || pathname.startsWith(`${tab.to}/`))) {
          hits.push({
            chain: next,
            tab,
            params: {},
            score: tab.to.split('/').filter(Boolean).length * 10 + next.length + 2,
          })
        }
      }
    }
    if (node.children) walk(node.children, next, pathname, search, hits)
  }
}

export function findNavNode(id: string, nodes: readonly NavNode[] = APP_NAV): NavNode | null {
  for (const node of nodes) {
    if (node.id === id) return node
    if (node.children) {
      const hit = findNavNode(id, node.children)
      if (hit) return hit
    }
  }
  return null
}

function pushCrumb(crumbs: ResolvedCrumb[], crumb: ResolvedCrumb) {
  if (crumbs.some((c) => c.id === crumb.id || (c.to && crumb.to && c.to === crumb.to && c.labelKey === crumb.labelKey))) {
    return
  }
  crumbs.push(crumb)
}

function providerCrumb(provider: string, detail?: string | null): ResolvedCrumb {
  const key = PROVIDER_LABEL[provider]
  if (detail) return { id: `detail:${provider}`, label: detail, to: null }
  if (key) return { id: `detail:${provider}`, labelKey: key, to: null }
  const pretty = provider ? provider.charAt(0).toUpperCase() + provider.slice(1) : provider
  return { id: `detail:${provider}`, label: pretty, to: null }
}

export function resolveNav(
  pathname: string,
  search = '',
  detail?: string | null,
): NavResolution {
  const loc = canonicalizeLocation(pathname, search)
  const hits: Hit[] = []
  walk(APP_NAV, [], loc.pathname, loc.search, hits)
  hits.sort((a, b) => b.score - a.score)
  const hit = hits[0]
  if (!hit) {
    return {
      crumbs: [{ id: 'home', labelKey: 'nav.home', to: null }],
      sectionId: 'home',
      sectionLabelKey: 'nav.home',
      menuItemId: 'home',
      settingsMenuId: null,
    }
  }

  // Index `/app`: page title « Home », no breadcrumb trail.
  if (hit.chain[0]?.id === 'home' && loc.pathname === '/app') {
    return {
      crumbs: [],
      sectionId: 'home',
      sectionLabelKey: 'nav.home',
      menuItemId: 'home',
      settingsMenuId: null,
    }
  }

  const crumbs: ResolvedCrumb[] = []
  for (const node of hit.chain) {
    if (node.menuId && node.menuId !== node.id) {
      const menu = findNavNode(node.menuId)
      if (menu?.to) pushCrumb(crumbs, { id: menu.id, labelKey: menu.labelKey, to: menu.to })
    }
    if (!node.to) continue
    pushCrumb(crumbs, { id: node.id, labelKey: node.labelKey, to: node.to })
  }

  const detailParams = Boolean(
    hit.params.provider ||
      hit.params.channelId ||
      hit.params.id ||
      hit.params.lotId ||
      hit.params.waveId ||
      hit.params.taskId ||
      hit.params.runId ||
      hit.params.warehouseId ||
      hit.params.conversationId,
  )
  if (hit.tab && !detailParams) {
    const parent = [...hit.chain].reverse().find((n) => n.to)
    crumbs.push({
      id: `${parent?.id ?? 'tab'}.${hit.tab.id}`,
      labelKey: hit.tab.labelKey,
      to: tabHref(parent?.to ?? loc.pathname, hit.tab),
      kind: 'tab',
    })
  }

  if (hit.params.channelId || (hit.params.provider && !SHIPPING_SETTINGS_KEYS.has(hit.params.provider))) {
    if (!crumbs.some((c) => c.labelKey === 'settings.channelsGroup.tab.salesChannels')) {
      crumbs.push({
        id: 'settings.brands.canaux',
        labelKey: 'settings.channelsGroup.tab.salesChannels',
        to: '/app/settings/marques?tab=canaux',
        kind: 'tab',
      })
    }
  }

  const params = hit.params
  if (params.provider) crumbs.push({ ...providerCrumb(params.provider, detail), kind: 'detail' })
  else if (params.channelId) {
    crumbs.push({
      id: 'detail:channel',
      label: detail || params.channelId,
      to: null,
      kind: 'detail',
    })
  } else if (
    params.id ||
    params.lotId ||
    params.waveId ||
    params.taskId ||
    params.runId ||
    params.warehouseId ||
    params.conversationId
  ) {
    const raw =
      params.id ??
      params.lotId ??
      params.waveId ??
      params.taskId ??
      params.runId ??
      params.warehouseId ??
      params.conversationId ??
      ''
    crumbs.push({ id: 'detail:item', label: detail || raw, to: null, kind: 'detail' })
  } else if (detail) {
    crumbs.push({ id: 'detail:name', label: detail, to: null, kind: 'detail' })
  }

  if (crumbs.length === 0) {
    crumbs.push({ id: hit.chain[0]!.id, labelKey: hit.chain[0]!.labelKey, to: null })
  }

  const last = crumbs[crumbs.length - 1]!
  crumbs[crumbs.length - 1] = { ...last, to: null }
  for (let i = 0; i < crumbs.length - 1; i++) {
    if (!crumbs[i]!.to) crumbs[i] = { ...crumbs[i]!, to: '/app' }
  }

  const section = hit.chain[0]!
  const menuItem =
    [...hit.chain].reverse().find((n) => n.menuId)?.menuId ??
    section.menuId ??
    null
  const settingsMenuId = [...hit.chain].reverse().find((n) => n.settingsMenuId)?.settingsMenuId ?? null

  return {
    crumbs,
    sectionId: section.id,
    sectionLabelKey: section.labelKey,
    menuItemId: menuItem,
    settingsMenuId,
  }
}

export function crumbLabel(
  crumb: ResolvedCrumb,
  t: (key: MessageKey) => string,
): string {
  if (crumb.label) return crumb.label
  if (crumb.labelKey) return t(crumb.labelKey)
  return crumb.id
}

function readSearchParam(search: string, key: string): string | null {
  const raw = search.startsWith('?') ? search.slice(1) : search
  const value = new URLSearchParams(raw).get(key)
  return value?.trim() ? value : null
}

function sectionHref(sectionId: string): string | null {
  return APP_NAV.find((node) => node.id === sectionId)?.to ?? null
}

function pageCrumbsOf(crumbs: readonly ResolvedCrumb[]): ResolvedCrumb[] {
  return crumbs.filter((crumb) => crumb.kind !== 'tab' && crumb.kind !== 'detail')
}

/**
 * Shopify-style top-bar path. Tabs never appear. Section landings show the
 * section name only. Other pages show section › page. Detail records show
 * section › item, with a back target to the parent list.
 */
export function topBarTrail(
  pathname: string,
  search = '',
  detail?: string | null,
): TopBarTrail {
  const loc = canonicalizeLocation(pathname, search)
  const nav = resolveNav(pathname, search, detail)
  const sectionTo = sectionHref(nav.sectionId)
  const sectionCrumb: ResolvedCrumb = {
    id: nav.sectionId,
    labelKey: nav.sectionLabelKey,
    to: sectionTo,
  }

  if (nav.sectionId === 'home' && loc.pathname === '/app') {
    return {
      crumbs: [{ ...sectionCrumb, to: null }],
      detail: false,
      backTo: null,
      sectionId: nav.sectionId,
      sectionLabelKey: nav.sectionLabelKey,
    }
  }

  const pages = pageCrumbsOf(nav.crumbs)
  const pathDetail = nav.crumbs.find((crumb) => crumb.kind === 'detail')
  const orderId = loc.pathname === '/app/orders' ? readSearchParam(loc.search, 'order') : null
  const handoutQuery =
    loc.pathname === '/app/wms/dotations' ? readSearchParam(loc.search, 'h') : null
  const queryDetail = orderId || handoutQuery
  const detailCrumb: ResolvedCrumb | null = pathDetail
    ? { ...pathDetail, label: detail?.trim() || pathDetail.label, to: null }
    : queryDetail
      ? { id: 'detail:query', label: detail?.trim() || queryDetail, to: null, kind: 'detail' }
      : detail?.trim()
        ? { id: 'detail:name', label: detail.trim(), to: null, kind: 'detail' }
        : null

  const parentPage = [...pages].reverse().find((crumb) => crumb.to) ?? pages[pages.length - 1]
  const backTo = parentPage?.to ?? sectionTo

  if (detailCrumb) {
    return {
      crumbs: [
        { ...sectionCrumb, to: sectionTo ?? '/app' },
        { ...detailCrumb, to: null },
      ],
      detail: true,
      backTo: backTo ?? sectionTo,
      sectionId: nav.sectionId,
      sectionLabelKey: nav.sectionLabelKey,
    }
  }

  const landing = Boolean(sectionTo && loc.pathname === sectionTo)
  const leaf = pages[pages.length - 1]
  if (landing || !leaf || leaf.id === nav.sectionId) {
    return {
      crumbs: [{ ...sectionCrumb, to: null }],
      detail: false,
      backTo: null,
      sectionId: nav.sectionId,
      sectionLabelKey: nav.sectionLabelKey,
    }
  }

  return {
    crumbs: [
      { ...sectionCrumb, to: sectionTo ?? '/app' },
      { ...leaf, to: null },
    ],
    detail: false,
    backTo: null,
    sectionId: nav.sectionId,
    sectionLabelKey: nav.sectionLabelKey,
  }
}

/** Drop a page crumb that repeats its section (« Commandes », not « Commandes › Commandes »). */
export function displayTopBarCrumbs(
  trail: TopBarTrail,
  t: (key: MessageKey) => string,
): ResolvedCrumb[] {
  if (trail.detail || trail.crumbs.length < 2) return trail.crumbs
  const [section, page] = trail.crumbs
  if (section && page && crumbLabel(section, t) === crumbLabel(page, t)) {
    return [{ ...section, to: null }]
  }
  return trail.crumbs
}

/** Displayed top-bar labels after dropping a page that repeats its section. */
export function topBarLabels(
  trail: TopBarTrail,
  t: (key: MessageKey) => string,
): string[] {
  return displayTopBarCrumbs(trail, t).map((crumb) => crumbLabel(crumb, t))
}

export {
  CONFIRMATION_HUB_TABS,
  INVENTORY_HUB_TABS,
  WORKFLOW_HUB_TABS,
} from '@/pages/settings/settings-hub-tabs'

/** Every in-app href the nav tree can link to (path only). */
export function allNavHrefs(): string[] {
  const hrefs = new Set<string>()
  const visit = (nodes: readonly NavNode[]) => {
    for (const node of nodes) {
      if (node.to) hrefs.add(node.to)
      if (node.tabs) {
        for (const tab of node.tabs) {
          if (tab.to) hrefs.add(tab.to)
          else if (node.to) hrefs.add(tabHref(node.to, tab).split('?')[0]!)
        }
      }
      if (node.children) visit(node.children)
    }
  }
  visit(APP_NAV)
  return [...hrefs]
}
