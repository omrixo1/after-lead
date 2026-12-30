/**
 * Canonical merchant sidebar (one link = one daily job; related views = ?tab=).
 * Docs: docs/plan-multi-brand-v1.md (nav consolidation map).
 */

export type MerchantNavItem = {
  /** Stable unique key (≠ i18n). */
  id: string
  to: string
  /** i18n MessageKey. */
  labelKey: string
  end?: boolean
  badge?: 'unmapped'
  /** Any of these permissions is enough. */
  viewPermission?: string | readonly string[]
  /** OWNER / TENANT_ADMIN only. */
  managersOnly?: boolean
  /** Paie: Owner + RH/Paie (canViewHrPayroll) — hidden from other managers. */
  hrPayrollOnly?: boolean
  /**
   * true  → only if wmsEnabled
   * false → only if !wmsEnabled
   * undefined → always (subject to permission / lots / module)
   */
  requireWms?: boolean
  /** With `requireWms: true`: also shown when WMS is off but « Colis prêts uniquement » is on. */
  showInParcelMode?: boolean
  /** true → only if lotsEnabled */
  requireLots?: boolean
  /** true → only in « Colis prêts » mode (reservationMode PARCEL_ONLY). */
  requireParcelOnly?: boolean
  /** true → hidden in « Colis prêts » mode (classic Préparation / vagues). */
  hideWhenParcelOnly?: boolean
  /** @deprecated Plus/Moins removed — kept optional for type compat during transition. */
  more?: boolean
  /** Extra module switch (Réglages → Modules). */
  module?: 'analytics' | 'procurement' | 'finance'
  /** Sub-heading i18n key for consecutive items. */
  heading?: string
}

export type MerchantNavGroup = {
  id: string
  items: readonly MerchantNavItem[]
}

/** Commandes — confirmation queue + order list (supervision = ?tab= on list). */
export const ORDERS_NAV: MerchantNavItem[] = [
  {
    id: 'orders.confirmation',
    to: '/app/orders/confirmation',
    labelKey: 'nav.orders.confirmation',
    viewPermission: ['confirmation.view', 'confirmation.view_assigned'],
  },
  {
    id: 'orders.list',
    to: '/app/orders',
    labelKey: 'nav.orders.list',
    end: true,
    viewPermission: ['orders.view', 'orders.view_assigned'],
  },
]

/** Entrepôt — daily stations only (setup moved to Réglages). */
export const WAREHOUSE_NAV: MerchantNavItem[] = [
  {
    id: 'warehouse.preparation',
    to: '/app/wms/preparation',
    labelKey: 'nav.wms.preparation',
    viewPermission: ['warehouse.prep.view', 'warehouse.prep.pick', 'warehouse.prep.pack', 'warehouse.ready.view'],
    hideWhenParcelOnly: true,
  },
  {
    id: 'warehouse.handouts',
    to: '/app/wms/dotations',
    labelKey: 'nav.wms.handouts',
    viewPermission: 'warehouse.ready.view',
  },
  {
    id: 'warehouse.readyBags',
    to: '/app/wms/colis-prets',
    labelKey: 'nav.wms.readyBags',
    viewPermission: ['warehouse.ready.view', 'warehouse.prep.pack', 'inventory.view'],
    requireParcelOnly: true,
  },
  {
    id: 'warehouse.toLabel',
    to: '/app/wms/preparation',
    labelKey: 'nav.wms.toLabel',
    viewPermission: ['warehouse.prep.view', 'warehouse.prep.pack', 'warehouse.prep.pick'],
    requireParcelOnly: true,
  },
  {
    id: 'warehouse.reception',
    to: '/app/wms/reception',
    labelKey: 'nav.wms.reception',
    viewPermission: ['warehouse.reception.view', 'warehouse.putaway.view', 'procurement.view'],
  },
]

/** Expédition — handoff + returns. */
export const SHIPPING_NAV: MerchantNavItem[] = [
  {
    // One page for the day: print, scan, send, and today's manifests (the old « Manifestes » entry is gone).
    id: 'shipping.ship',
    to: '/app/orders/expedition',
    labelKey: 'nav.orders.expedition',
    viewPermission: 'shipping.view',
  },
  {
    id: 'shipping.returns',
    to: '/app/orders/returns',
    labelKey: 'nav.orders.returns',
    viewPermission: 'returns.view',
  },
]

/** Produits — catalogue, stock, achats (module). */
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
    viewPermission: ['inventory.view', 'warehouse.counts.view'],
  },
  {
    id: 'products.purchasing',
    to: '/app/products/achats',
    labelKey: 'nav.procurement.purchasing',
    module: 'procurement',
    viewPermission: 'procurement.view',
  },
  {
    id: 'products.internalReleases',
    to: '/app/products/sorties-internes',
    labelKey: 'nav.products.internalReleases',
    viewPermission: 'internal_release.view',
  },
]

/** Finance — one page with tabs (path or ?tab=). */
export const FINANCE_NAV: MerchantNavItem[] = [
  {
    id: 'finance.home',
    to: '/app/finance',
    labelKey: 'nav.finance',
    end: true,
    viewPermission: ['finance.overview', 'finance.remittances', 'finance.expenses', 'finance.payroll', 'finance.payables', 'finance.reports'],
    module: 'finance',
  },
]

/** Équipe & RH — gated in AppShell by HR_MODULE_ENABLED (not a tenant module). */
export const HR_NAV: MerchantNavItem[] = [
  {
    id: 'hr.employees',
    to: '/app/hr/employees',
    labelKey: 'nav.hr.employees',
    end: true,
    viewPermission: 'hr.view',
  },
  {
    id: 'hr.leaves',
    to: '/app/hr/leaves',
    labelKey: 'nav.hr.leaves',
    viewPermission: 'hr.view',
  },
  {
    id: 'hr.payroll',
    to: '/app/hr/payroll',
    labelKey: 'nav.hr.payroll',
    viewPermission: 'hr.payroll',
  },
  {
    id: 'hr.settings',
    to: '/app/hr/parametres',
    labelKey: 'nav.hr.settings',
    viewPermission: 'hr.view',
  },
]

export const WMS_TEAM_VIEW = ['analytics.warehouse', 'warehouse.all_warehouses'] as const

/** Analytique — one hub; reports are ?tab=. */
export const ANALYTICS_NAV: MerchantNavItem[] = [
  {
    id: 'analytics.home',
    to: '/app/analytics',
    labelKey: 'nav.analytics',
    end: true,
    viewPermission: ['analytics.overview', 'analytics.orders', 'analytics.confirmations', 'analytics.agents', 'analytics.teams', 'analytics.presence', 'analytics.warehouse', 'analytics.preparation', 'analytics.delivery', 'analytics.products', 'analytics.leads'],
    module: 'analytics',
  },
]

/** Daily-flow section order. */
export const ALL_MERCHANT_NAV_GROUPS: readonly MerchantNavGroup[] = [
  { id: 'orders', items: ORDERS_NAV },
  { id: 'warehouse', items: WAREHOUSE_NAV },
  { id: 'shipping', items: SHIPPING_NAV },
  { id: 'products', items: PRODUCTS_NAV },
  { id: 'finance', items: FINANCE_NAV },
  { id: 'hr', items: HR_NAV },
  { id: 'analytics', items: ANALYTICS_NAV },
] as const

export const MERCHANT_TOP_NAV: MerchantNavItem[] = [
  { id: 'home', to: '/app', labelKey: 'nav.home', end: true, viewPermission: 'home.view' },
  { id: 'pos', to: '/app/pos', labelKey: 'nav.pos', viewPermission: 'pos.sell' },
  { id: 'settings', to: '/app/settings', labelKey: 'nav.settings' },
]

export type NavFlagFilter = {
  wmsEnabled: boolean
  lotsEnabled: boolean
  /** reservationMode === 'PARCEL_ONLY' (independent of wmsEnabled). */
  parcelOnly?: boolean
}

export function filterNavByFlags(
  items: readonly MerchantNavItem[],
  flags: NavFlagFilter,
): MerchantNavItem[] {
  return items.filter((item) => {
    if (item.requireWms !== undefined && item.requireWms !== flags.wmsEnabled) {
      const parcelVisible = item.requireWms === true && item.showInParcelMode === true && flags.parcelOnly === true
      if (!parcelVisible) return false
    }
    if (item.requireLots === true && !flags.lotsEnabled) return false
    if (item.requireParcelOnly === true && flags.parcelOnly !== true) return false
    if (item.hideWhenParcelOnly === true && flags.parcelOnly === true) return false
    return true
  })
}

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

export function allMerchantNavRoutes(): string[] {
  const routes = new Set<string>()
  for (const g of ALL_MERCHANT_NAV_GROUPS) {
    for (const item of g.items) routes.add(item.to)
  }
  for (const item of MERCHANT_TOP_NAV) routes.add(item.to)
  return [...routes]
}

export function assertMerchantNavUnique(): void {
  const seen = new Map<string, string>()
  for (const g of ALL_MERCHANT_NAV_GROUPS) {
    for (const item of g.items) {
      if (seen.has(item.id)) throw new Error(`Duplicate nav id: ${item.id}`)
      seen.set(item.id, item.to)
    }
  }
  for (const item of MERCHANT_TOP_NAV) {
    if (seen.has(item.id)) throw new Error(`Duplicate nav id: ${item.id}`)
    seen.set(item.id, item.to)
  }
}
