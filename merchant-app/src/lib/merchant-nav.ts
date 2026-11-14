import { WMS_VISUAL_DESIGNER } from '@/lib/wms-features'

/**
 * Config canonique de la sidebar marchande (docs/NAVIGATION.md).
 * Toute entrée visible doit passer ici — tests d’unicité + couverture routes.
 */

export type MerchantNavItem = {
  /** Clé stable unique (≠ i18n). */
  id: string
  to: string
  /** Clé i18n MessageKey. */
  labelKey: string
  end?: boolean
  badge?: 'unmapped'
  /** Une seule des permissions suffit. */
  viewPermission?: string | readonly string[]
  /** OWNER / TENANT_ADMIN only (ex. Supervision). */
  managersOnly?: boolean
  /**
   * true  → visible seulement si wmsEnabled
   * false → visible seulement si !wmsEnabled
   * undefined → toujours (sous réserve de permission / lots)
   */
  requireWms?: boolean
  /** true → visible seulement si lotsEnabled */
  requireLots?: boolean
  /** Rarely used: listed under the section's « Plus ». */
  more?: boolean
  /** Extra module switch (Réglages → Modules) for pages hosted in another section. */
  module?: 'analytics' | 'procurement' | 'finance'
  /** Small sub-heading (i18n key) the item is grouped under; consecutive items share it. */
  heading?: string
}

export type MerchantNavGroup = {
  id: string
  items: readonly MerchantNavItem[]
}

/** Commandes — appels de confirmation, liste, suivi. Statistiques dans « Analytique ». */
export const ORDERS_NAV: MerchantNavItem[] = [
  {
    id: 'orders.confirmation',
    to: '/app/orders/confirmation',
    labelKey: 'nav.orders.confirmation',
    viewPermission: 'confirmation.view',
  },
  {
    id: 'orders.list',
    to: '/app/orders',
    labelKey: 'nav.orders.list',
    end: true,
    viewPermission: 'orders.view',
  },
  {
    id: 'orders.supervision',
    to: '/app/orders/supervision',
    labelKey: 'nav.orders.supervision',
    managersOnly: true,
    viewPermission: 'supervision.view',
  },
]

/** Entrepôt — préparer, emballer, ranger, réceptionner (wmsEnabled ou shell PREPARATEUR). */
export const WAREHOUSE_NAV: MerchantNavItem[] = [
  {
    id: 'warehouse.pick',
    to: '/app/wms/pick',
    labelKey: 'nav.wms.pick',
    viewPermission: 'wms.pick',
    requireWms: true,
  },
  {
    id: 'warehouse.pack',
    to: '/app/wms/pack',
    labelKey: 'nav.wms.pack',
    viewPermission: 'wms.pack',
    requireWms: true,
  },
  {
    id: 'warehouse.handouts',
    to: '/app/wms/dotations',
    labelKey: 'nav.wms.handouts',
    viewPermission: 'wms.handouts.manage',
    requireWms: true,
  },
  {
    id: 'warehouse.putaway',
    to: '/app/wms/putaway',
    labelKey: 'nav.wms.putaway',
    viewPermission: 'wms.putaway',
    requireWms: true,
  },
  {
    id: 'procurement.receipts',
    to: '/app/products/approvisionnement/receptions',
    labelKey: 'nav.procurement.receipts',
    module: 'procurement',
    viewPermission: 'procurement.view',
  },
  {
    id: 'warehouse.counts',
    to: '/app/wms/counts',
    labelKey: 'nav.warehouse.counts',
    more: true,
    viewPermission: 'wms.counts',
    requireWms: true,
  },
  {
    id: 'warehouse.locations',
    to: '/app/wms/locations',
    labelKey: 'nav.warehouse.locations',
    more: true,
    viewPermission: 'inventory.view',
    requireWms: true,
  },
  {
    id: 'warehouse.structure',
    to: '/app/wms/structure',
    labelKey: 'nav.warehouse.structure',
    more: true,
    viewPermission: 'wms.view',
    requireWms: true,
  },
  ...(WMS_VISUAL_DESIGNER
    ? ([
        {
          id: 'warehouse.map',
          to: '/app/wms/map',
          labelKey: 'nav.warehouse.map',
          more: true,
          viewPermission: 'wms.view',
          requireWms: true,
        },
        {
          id: 'warehouse.layout',
          to: '/app/wms/layout',
          labelKey: 'nav.warehouse.layout',
          more: true,
          viewPermission: 'wms.layout',
          managersOnly: true,
          requireWms: true,
        },
      ] satisfies MerchantNavItem[])
    : []),
  {
    id: 'warehouse.labels',
    to: '/app/wms/labels',
    labelKey: 'nav.wms.labels',
    more: true,
    viewPermission: ['wms.labels', 'inventory.view'],
    requireWms: true,
  },
]

/** Expédition — remise au livreur, retours. */
export const SHIPPING_NAV: MerchantNavItem[] = [
  {
    id: 'shipping.manifests',
    to: '/app/orders/manifests',
    labelKey: 'nav.orders.manifests',
    viewPermission: 'manifests.view',
  },
  {
    id: 'shipping.returns',
    to: '/app/orders/returns',
    labelKey: 'nav.orders.returns',
    viewPermission: 'returns.view',
  },
]

/** Produits — catalogue & stock ; réglages produit, achats et synchronisations dans « Plus ». */
export const PRODUCTS_NAV: MerchantNavItem[] = [
  {
    id: 'products.catalog',
    to: '/app/products',
    labelKey: 'nav.products.catalog',
    end: true,
    viewPermission: 'products.view',
  },
  {
    id: 'products.inventory',
    to: '/app/products/inventory',
    labelKey: 'nav.products.inventory',
    viewPermission: 'inventory.view',
  },
  {
    id: 'products.movements',
    to: '/app/products/movements',
    labelKey: 'nav.products.movements',
    viewPermission: 'inventory.view',
  },
  {
    id: 'products.categories',
    to: '/app/products/categories',
    labelKey: 'nav.products.categories',
    more: true,
    viewPermission: 'products.view',
  },
  {
    id: 'products.warehouses',
    to: '/app/products/locations',
    labelKey: 'nav.products.warehouses',
    more: true,
    viewPermission: 'inventory.view',
    ...(WMS_VISUAL_DESIGNER ? { requireWms: false } : {}),
  },
  {
    id: 'products.stockSync',
    to: '/app/products/stock-sync',
    labelKey: 'nav.products.stockSync',
    more: true,
    viewPermission: 'inventory.view',
  },
  {
    id: 'products.catalogSync',
    to: '/app/products/catalog-sync',
    labelKey: 'nav.products.catalogSync',
    more: true,
    badge: 'unmapped',
    viewPermission: 'products.view',
  },
  {
    id: 'procurement.suppliers',
    to: '/app/products/approvisionnement/fournisseurs',
    labelKey: 'nav.procurement.suppliers',
    more: true,
    module: 'procurement',
    viewPermission: 'procurement.view',
  },
  {
    id: 'procurement.purchaseOrders',
    to: '/app/products/approvisionnement/bons-de-commande',
    labelKey: 'nav.procurement.purchaseOrders',
    more: true,
    module: 'procurement',
    viewPermission: 'procurement.view',
  },
]

/** Finance — argent collecté et dépenses ; paie et fournisseurs à payer dans « Plus » (rapports : Analytique). */
export const FINANCE_NAV: MerchantNavItem[] = [
  { id: 'finance.overview', to: '/app/finance/vue-ensemble', labelKey: 'nav.finance.overview' },
  {
    id: 'finance.remittances',
    to: '/app/finance/encaissements',
    labelKey: 'nav.finance.remittances',
  },
  { id: 'finance.expenses', to: '/app/finance/depenses', labelKey: 'nav.finance.expenses' },
  { id: 'finance.payroll', to: '/app/finance/salaires', labelKey: 'nav.finance.payroll', more: true },
  {
    id: 'finance.payables',
    to: '/app/finance/fournisseurs-a-payer',
    labelKey: 'nav.finance.payables',
    more: true,
  },
]

const ANALYTICS_VIEW = { module: 'analytics', viewPermission: 'analytics.view' } as const
export const WMS_TEAM_VIEW = ['wms.team.view', 'wms.all_warehouses'] as const

/** Analytique — every statistics page, grouped by subject; the overview lists them as cards. */
export const ANALYTICS_NAV: MerchantNavItem[] = [
  { id: 'analytics.overview', to: '/app/analytics', labelKey: 'nav.analytics.all', end: true },
  {
    id: 'analytics.orders',
    to: '/app/analytics/commandes',
    labelKey: 'nav.stats.orders',
    heading: 'nav.analytics.group.orders',
    ...ANALYTICS_VIEW,
  },
  {
    id: 'analytics.confirmations',
    to: '/app/analytics/confirmations',
    labelKey: 'nav.stats.confirmations',
    heading: 'nav.analytics.group.orders',
    ...ANALYTICS_VIEW,
  },
  {
    id: 'analytics.agents',
    to: '/app/analytics/agents',
    labelKey: 'nav.stats.agents',
    heading: 'nav.analytics.group.team',
    ...ANALYTICS_VIEW,
  },
  {
    id: 'analytics.teams',
    to: '/app/analytics/equipes',
    labelKey: 'nav.stats.teams',
    heading: 'nav.analytics.group.team',
    ...ANALYTICS_VIEW,
  },
  {
    id: 'analytics.presence',
    to: '/app/analytics/presence',
    labelKey: 'nav.stats.presence',
    heading: 'nav.analytics.group.team',
    ...ANALYTICS_VIEW,
  },
  {
    id: 'analytics.warehouseTeam',
    to: '/app/analytics/entrepot',
    labelKey: 'nav.warehouse.team',
    heading: 'nav.analytics.group.team',
    viewPermission: WMS_TEAM_VIEW,
    requireWms: true,
  },
  {
    id: 'analytics.delivery',
    to: '/app/analytics/livraison',
    labelKey: 'nav.stats.delivery',
    heading: 'nav.analytics.group.shipping',
    ...ANALYTICS_VIEW,
  },
  {
    id: 'analytics.products',
    to: '/app/analytics/produits',
    labelKey: 'nav.stats.products',
    heading: 'nav.analytics.group.products',
    ...ANALYTICS_VIEW,
  },
  {
    id: 'analytics.finance',
    to: '/app/analytics/finance',
    labelKey: 'nav.finance.reports',
    heading: 'nav.analytics.group.finance',
    module: 'finance',
    viewPermission: 'finance.view',
  },
]

/** Sections in the order of the daily flow: confirm → prepare/pack → hand to the courier → stock → cash, then reports. */
export const ALL_MERCHANT_NAV_GROUPS: readonly MerchantNavGroup[] = [
  { id: 'orders', items: ORDERS_NAV },
  { id: 'warehouse', items: WAREHOUSE_NAV },
  { id: 'shipping', items: SHIPPING_NAV },
  { id: 'products', items: PRODUCTS_NAV },
  { id: 'finance', items: FINANCE_NAV },
  { id: 'analytics', items: ANALYTICS_NAV },
] as const

/** Routes top-level hors groupes (Accueil, POS, Réglages). */
export const MERCHANT_TOP_NAV: MerchantNavItem[] = [
  { id: 'home', to: '/app', labelKey: 'nav.home', end: true },
  { id: 'pos', to: '/app/pos', labelKey: 'nav.pos' },
  { id: 'settings', to: '/app/settings', labelKey: 'nav.settings' },
]

export type NavFlagFilter = {
  wmsEnabled: boolean
  lotsEnabled: boolean
}

export function filterNavByFlags(
  items: readonly MerchantNavItem[],
  flags: NavFlagFilter,
): MerchantNavItem[] {
  return items.filter((item) => {
    if (item.requireWms !== undefined && item.requireWms !== flags.wmsEnabled) return false
    if (item.requireLots === true && !flags.lotsEnabled) return false
    return true
  })
}

/** Consecutive items sharing a `heading`, in order (items without a heading form their own runs). */
export function groupNavByHeading<T extends { heading?: string }>(
  items: readonly T[],
): Array<{ heading?: string; items: T[] }> {
  const groups: Array<{ heading?: string; items: T[] }> = []
  for (const item of items) {
    const last = groups[groups.length - 1]
    if (last && last.heading === item.heading) last.items.push(item)
    else groups.push({ heading: item.heading, items: [item] })
  }
  return groups
}

/** @deprecated use filterNavByFlags */
export function filterNavByWms(
  items: MerchantNavItem[],
  wmsEnabled: boolean,
): MerchantNavItem[] {
  return filterNavByFlags(items, { wmsEnabled, lotsEnabled: true })
}

/** Lève si ids / labelKeys (par groupe) / routes+flags en doublon. */
export function assertMerchantNavUnique(
  groups: ReadonlyArray<MerchantNavGroup> = ALL_MERCHANT_NAV_GROUPS,
): void {
  const ids = new Set<string>()
  const routes = new Set<string>()
  for (const group of groups) {
    const labelsInGroup = new Set<string>()
    for (const item of group.items) {
      if (ids.has(item.id)) {
        throw new Error(`Nav duplicate id: ${item.id}`)
      }
      ids.add(item.id)

      if (labelsInGroup.has(item.labelKey)) {
        throw new Error(`Nav duplicate labelKey in group ${group.id}: ${item.labelKey}`)
      }
      labelsInGroup.add(item.labelKey)

      const routeKey = `${item.to}::wms=${String(item.requireWms)}::lots=${String(item.requireLots)}`
      if (routes.has(routeKey)) {
        throw new Error(`Nav duplicate route+flags: ${routeKey}`)
      }
      routes.add(routeKey)
    }
  }
}

/** Toutes les routes sidebar (groupes + top), pour tests de couverture. */
export function allMerchantNavRoutes(
  groups: ReadonlyArray<MerchantNavGroup> = ALL_MERCHANT_NAV_GROUPS,
): string[] {
  const routes = new Set<string>()
  for (const g of groups) {
    for (const item of g.items) routes.add(item.to)
  }
  for (const item of MERCHANT_TOP_NAV) routes.add(item.to)
  return [...routes]
}
