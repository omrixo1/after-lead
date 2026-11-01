/**
 * Config canonique de la sidebar marchande (Produits / Approvisionnement / Entrepôt).
 * Toute entrée visible doit passer ici — test d’unicité des libellés et routes.
 */

export type MerchantNavItem = {
  /** Clé stable unique (≠ i18n). */
  id: string
  to: string
  /** Clé i18n MessageKey. */
  labelKey: string
  end?: boolean
  badge?: 'unmapped'
  viewPermission?: string
  /**
   * true  → visible seulement si wmsEnabled
   * false → visible seulement si !wmsEnabled
   * undefined → toujours (sous réserve de permission)
   */
  requireWms?: boolean
}

/** Produits — ordre figé (NAVIGATION.md). */
export const PRODUCTS_NAV: MerchantNavItem[] = [
  { id: 'products.catalog', to: '/app/products', labelKey: 'nav.products.catalog', end: true, viewPermission: 'products.view' },
  { id: 'products.inventory', to: '/app/products/inventory', labelKey: 'nav.products.inventory', viewPermission: 'inventory.view' },
  { id: 'products.movements', to: '/app/products/movements', labelKey: 'nav.products.movements', viewPermission: 'inventory.view' },
  { id: 'products.categories', to: '/app/products/categories', labelKey: 'nav.products.categories', viewPermission: 'products.view' },
  { id: 'products.stockSync', to: '/app/products/stock-sync', labelKey: 'nav.products.stockSync', viewPermission: 'inventory.view' },
  { id: 'products.catalogSync', to: '/app/products/catalog-sync', labelKey: 'nav.products.catalogSync', badge: 'unmapped', viewPermission: 'products.view' },
  /** Liste simple — uniquement hors WMS. */
  {
    id: 'products.warehouses',
    to: '/app/products/locations',
    labelKey: 'nav.products.warehouses',
    viewPermission: 'inventory.view',
    requireWms: false,
  },
]

/** Approvisionnement (groupe dédié). */
export const PROCUREMENT_NAV: MerchantNavItem[] = [
  {
    id: 'procurement.suppliers',
    to: '/app/products/approvisionnement/fournisseurs',
    labelKey: 'nav.procurement.suppliers',
    viewPermission: 'finance.view',
  },
  {
    id: 'procurement.purchaseOrders',
    to: '/app/products/approvisionnement/bons-de-commande',
    labelKey: 'nav.procurement.purchaseOrders',
    viewPermission: 'finance.view',
  },
  {
    id: 'procurement.receipts',
    to: '/app/products/approvisionnement/receptions',
    labelKey: 'nav.procurement.receipts',
    viewPermission: 'finance.view',
  },
]

/** Entrepôt — visible seulement si wmsEnabled (ou shell PREPARATEUR). */
export const WAREHOUSE_NAV: MerchantNavItem[] = [
  {
    id: 'warehouse.locations',
    to: '/app/products/locations',
    labelKey: 'nav.warehouse.locations',
    viewPermission: 'inventory.view',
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
    id: 'warehouse.labels',
    to: '/app/wms/labels',
    labelKey: 'nav.wms.labels',
    viewPermission: 'wms.view',
    requireWms: true,
  },
]

export const ALL_MERCHANT_NAV_GROUPS = [
  { id: 'products', items: PRODUCTS_NAV },
  { id: 'procurement', items: PROCUREMENT_NAV },
  { id: 'warehouse', items: WAREHOUSE_NAV },
] as const

export function filterNavByWms(
  items: MerchantNavItem[],
  wmsEnabled: boolean,
): MerchantNavItem[] {
  return items.filter((item) => {
    if (item.requireWms === undefined) return true
    return item.requireWms === wmsEnabled
  })
}

/** Lève si deux entrées partagent le même `id`, la même route+groupe visible, ou le même labelKey dans un même groupe. */
export function assertMerchantNavUnique(
  groups: ReadonlyArray<{ id: string; items: readonly MerchantNavItem[] }> = ALL_MERCHANT_NAV_GROUPS,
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

      // Même route autorisée entre groupes mutuellement exclusifs (requireWms true vs false)
      // mais pas deux fois dans le même « monde » wms.
      const routeKey = `${item.to}::wms=${String(item.requireWms)}`
      if (routes.has(routeKey)) {
        throw new Error(`Nav duplicate route+wms: ${routeKey}`)
      }
      routes.add(routeKey)
    }
  }

  // Libellés i18n : deux clés différentes ne doivent pas afficher le même FR
  // pour des entrées simultanément visibles (wms on ou off).
  // Vérifié côté test avec le dictionnaire i18n.
}
