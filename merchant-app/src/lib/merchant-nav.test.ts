import { describe, expect, it } from 'vitest'

import { translate, type MessageKey } from '@/lib/i18n'
import { PREP_CLASSIC_TABS } from '@/lib/nav-config'
import {
  ALL_MERCHANT_NAV_GROUPS,
  allMerchantNavRoutes,
  assertMerchantNavUnique,
  filterNavByFlags,
  MERCHANT_TOP_NAV,
  PRODUCTS_NAV,
} from '@/lib/merchant-nav'

/** Routes app déclarées dans router.tsx (chemins sous /app). */
const KNOWN_APP_ROUTES = [
  '/app',
  '/app/ai',
  '/app/ai/:conversationId',
  '/app/pos',
  '/app/pos/encaisser',
  '/app/pos/ventes',
  '/app/pos/ventes/:id',
  '/app/pos/produits',
  '/app/pos/reglages',
  '/app/_ui',
  '/app/orders',
  '/app/orders/confirmation',
  '/app/orders/mes-points',
  '/app/orders/supervision',
  '/app/orders/returns',
  '/app/orders/manifests',
  '/app/orders/expedier',
  '/app/orders/expedition',
  '/app/orders/verification',
  '/app/orders/lots',
  '/app/products',
  '/app/products/:id',
  '/app/products/inventory',
  '/app/products/achats',
  '/app/products/approvisionnement/fournisseurs',
  '/app/products/approvisionnement/bons-de-commande',
  '/app/products/approvisionnement/receptions',
  '/app/products/movements',
  '/app/products/stock-sync',
  '/app/products/categories',
  '/app/products/locations',
  '/app/products/catalog-sync',
  '/app/products/unmapped',
  '/app/wms/structure',
  '/app/wms/map',
  '/app/wms/layout',
  '/app/wms/preparation',
  '/app/wms/colis-prets',
  '/app/wms/reception',
  '/app/wms/pick',
  '/app/wms/pick/:taskId',
  '/app/wms/pick/wave/:waveId',
  '/app/wms/pick/wave/:waveId/sort',
  '/app/wms/pack',
  '/app/wms/dotations',
  '/app/wms/putaway',
  '/app/wms/team',
  '/app/wms/putaway/:taskId',
  '/app/wms/locations',
  '/app/wms/warehouses/:warehouseId/layout',
  '/app/wms/labels',
  '/app/wms/counts',
  '/app/wms/move',
  '/app/analytics',
  '/app/analytics/entrepot',
  '/app/analytics/finance',
  '/app/analytics/:reportPath',
  '/app/finance',
  '/app/finance/rapports',
  '/app/finance/:section',
  '/app/hr',
  '/app/hr/employees',
  '/app/hr/leaves',
  '/app/hr/presence',
  '/app/hr/payroll',
  '/app/hr/parametres',
  '/app/settings',
  '/app/settings/compte',
  '/app/settings/marques',
  '/app/settings/equipe',
  '/app/settings/profil',
  '/app/settings/entreprise',
  '/app/settings/canaux',
  '/app/settings/canaux/canaux-vente',
  '/app/settings/canaux/canaux-vente/:channelId',
  '/app/settings/integrations',
  '/app/settings/integrations/connexions',
  '/app/settings/integrations/p/:provider',
  '/app/settings/users',
  '/app/settings/teams',
  '/app/settings/presence',
  '/app/settings/assistant-ia',
  '/app/settings/equipe',
  '/app/settings/workflow',
  '/app/settings/workflow/regles-stock',
  '/app/settings/workflow/transporteurs',
  '/app/settings/workflow/creation',
  '/app/settings/confirmation',
  '/app/settings/confirmation/horaires',
  '/app/settings/confirmation/file',
  '/app/settings/confirmation/resultats',
  '/app/settings/confirmation/priorisation',
  '/app/settings/confirmation/points',
  '/app/settings/inventaire',
  '/app/settings/inventaire/source',
  '/app/settings/inventaire/regles-stock',
  '/app/settings/inventaire/alertes',
  '/app/settings/inventaire/entrepot',
  '/app/settings/inventaire/codes-emplacements',
  '/app/settings/inventaire/entrepots',
  '/app/settings/apparence',
  '/app/settings/modules',
  '/app/settings/notifications',
  '/app/settings/securite',
  '/app/settings/livraison',
  '/app/settings/livraison/:provider',
  '/app/settings/activite',
  '/app/apps',
  '/app/apps/shopify',
  '/app/apps/woocommerce',
  '/app/apps/:provider',
] as const

/** Pages atteignables hors sidebar (deep-link / redirect / détail). */
const DEEP_LINK_WHITELIST = new Set<string>([
  // Redirect only → /app/hr/employees
  '/app/hr',
  // Présence hidden until phase 3 — soft redirect to employees
  '/app/hr/presence',
  // Redirect only (old « Vérification » bookmarks → orders list with the scan modal open).
  '/app/orders/verification',
  // Redirects only: the old « Expédier » and « Manifestes » pages were merged into « Expédition ».
  '/app/orders/expedier',
  '/app/orders/manifests',
  '/app/ai',
  '/app/ai/:conversationId',
  '/app/pos/encaisser',
  '/app/pos/ventes',
  '/app/pos/ventes/:id',
  '/app/pos/produits',
  '/app/pos/reglages',
  '/app/_ui',
  '/app/orders/mes-points',
  '/app/orders/supervision',
  '/app/orders/lots',
  '/app/products/:id',
  '/app/products/unmapped',
  '/app/products/categories',
  '/app/products/movements',
  '/app/products/locations',
  '/app/products/catalog-sync',
  '/app/products/stock-sync',
  '/app/products/approvisionnement/fournisseurs',
  '/app/products/approvisionnement/bons-de-commande',
  '/app/products/approvisionnement/receptions',
  '/app/wms/pick',
  '/app/wms/pick/:taskId',
  '/app/wms/pick/wave/:waveId',
  '/app/wms/pick/wave/:waveId/sort',
  '/app/wms/pack',
  '/app/wms/putaway',
  '/app/wms/putaway/:taskId',
  '/app/wms/locations',
  '/app/wms/move',
  '/app/wms/map',
  '/app/wms/layout',
  '/app/wms/warehouses/:warehouseId/layout',
  '/app/wms/structure',
  '/app/wms/labels',
  // Redirect only: Entrepôt › Inventaire is now Produits › Stock › Comptage.
  '/app/wms/counts',
  '/app/wms/team',
  '/app/analytics/entrepot',
  '/app/analytics/finance',
  '/app/analytics/:reportPath',
  '/app/finance/rapports',
  '/app/finance/:section',
  '/app/settings',
  '/app/settings/compte',
  '/app/settings/marques',
  '/app/settings/equipe',
  '/app/settings/profil',
  '/app/settings/entreprise',
  '/app/settings/canaux',
  '/app/settings/canaux/canaux-vente',
  '/app/settings/canaux/canaux-vente/:channelId',
  '/app/settings/integrations',
  '/app/settings/integrations/connexions',
  '/app/settings/integrations/p/:provider',
  '/app/settings/users',
  '/app/settings/teams',
  '/app/settings/presence',
  '/app/settings/assistant-ia',
  '/app/settings/equipe',
  '/app/settings/workflow',
  '/app/settings/workflow/regles-stock',
  '/app/settings/workflow/transporteurs',
  '/app/settings/workflow/creation',
  '/app/settings/confirmation',
  '/app/settings/confirmation/horaires',
  '/app/settings/confirmation/file',
  '/app/settings/confirmation/resultats',
  '/app/settings/confirmation/priorisation',
  '/app/settings/confirmation/points',
  '/app/settings/inventaire',
  '/app/settings/inventaire/source',
  '/app/settings/inventaire/regles-stock',
  '/app/settings/inventaire/alertes',
  '/app/settings/inventaire/entrepot',
  '/app/settings/inventaire/codes-emplacements',
  '/app/settings/inventaire/entrepots',
  '/app/settings/apparence',
  '/app/settings/modules',
  '/app/settings/notifications',
  '/app/settings/securite',
  '/app/settings/livraison',
  '/app/settings/livraison/:provider',
  '/app/settings/activite',
  '/app/apps',
  '/app/apps/shopify',
  '/app/apps/woocommerce',
  '/app/apps/:provider',
])

function routeExists(to: string): boolean {
  if (KNOWN_APP_ROUTES.includes(to as (typeof KNOWN_APP_ROUTES)[number])) return true
  return KNOWN_APP_ROUTES.some((known) => {
    if (!known.includes(':')) return known === to
    const knownParts = known.split('/')
    const toParts = to.split('/')
    if (knownParts.length !== toParts.length) return false
    return knownParts.every((p, i) => p.startsWith(':') || p === toParts[i])
  })
}

describe('merchant-nav', () => {
  it('rejette les ids, labelKeys (par groupe) et routes+flags en doublon', () => {
    expect(() => assertMerchantNavUnique()).not.toThrow()
  })

  it.each([
    { wmsEnabled: false, lotsEnabled: false },
    { wmsEnabled: false, lotsEnabled: true },
    { wmsEnabled: true, lotsEnabled: false },
    { wmsEnabled: true, lotsEnabled: true },
  ] as const)(
    'pas de route ni libellé FR/EN/AR en doublon (wms=$wmsEnabled lots=$lotsEnabled)',
    (flags) => {
      const routes = new Set<string>()
      const labelsByLocale: Record<'fr' | 'en' | 'ar', Set<string>> = {
        fr: new Set(),
        en: new Set(),
        ar: new Set(),
      }

      for (const group of ALL_MERCHANT_NAV_GROUPS) {
        for (const item of filterNavByFlags([...group.items], flags)) {
          expect(routes.has(item.to), `route en double: ${item.to}`).toBe(false)
          routes.add(item.to)

          for (const locale of ['fr', 'en', 'ar'] as const) {
            const label = translate(locale, item.labelKey as MessageKey)
            expect(
              labelsByLocale[locale].has(label),
              `libellé ${locale} en double: « ${label} » (${item.id})`,
            ).toBe(false)
            labelsByLocale[locale].add(label)
          }
        }
      }
    },
  )

  it('sections follow the daily flow; no Plus/Moins fold', () => {
    expect(ALL_MERCHANT_NAV_GROUPS.map((g) => g.id)).toEqual([
      'orders',
      'warehouse',
      'shipping',
      'products',
      'finance',
      'hr',
      'analytics',
    ])
    const ids = (id: string) =>
      filterNavByFlags([...ALL_MERCHANT_NAV_GROUPS.find((g) => g.id === id)!.items], {
        wmsEnabled: true,
        lotsEnabled: false,
      }).map((i) => i.id)

    expect(ids('orders')).toEqual(['orders.confirmation', 'orders.list'])
    expect(ids('warehouse')).toEqual([
      'warehouse.preparation',
      'warehouse.handouts',
      'warehouse.reception',
    ])
    expect(
      filterNavByFlags([...ALL_MERCHANT_NAV_GROUPS.find((g) => g.id === 'warehouse')!.items], {
        wmsEnabled: true,
        lotsEnabled: false,
        parcelOnly: true,
      }).map((i) => i.id),
    ).toEqual(['warehouse.handouts', 'warehouse.readyBags', 'warehouse.toLabel', 'warehouse.reception'])
    // « Expédition » is ONE page (print → scan → send + today's manifests) in every mode: no « Manifestes » item.
    expect(ids('shipping')).toEqual(['shipping.ship', 'shipping.returns'])
    expect(
      filterNavByFlags([...ALL_MERCHANT_NAV_GROUPS.find((g) => g.id === 'shipping')!.items], {
        wmsEnabled: false,
        lotsEnabled: false,
        parcelOnly: true,
      }).map((i) => i.id),
    ).toEqual(['shipping.ship', 'shipping.returns'])
    expect(ids('products')).toEqual(['products.catalog', 'products.inventory', 'products.purchasing', 'products.internalReleases'])
    expect(ids('finance')).toEqual(['finance.home'])
    expect(ids('analytics')).toEqual(['analytics.home'])
    expect(
      ALL_MERCHANT_NAV_GROUPS.flatMap((g) => g.items).every((i) => !i.more),
    ).toBe(true)
  })

  it('the warehouse stations never depend on the locations switch (WMS on or off, either mode)', () => {
    const warehouse = ALL_MERCHANT_NAV_GROUPS.find((g) => g.id === 'warehouse')!.items
    const classic = ['warehouse.preparation', 'warehouse.handouts', 'warehouse.reception']
    const parcel = ['warehouse.handouts', 'warehouse.readyBags', 'warehouse.toLabel', 'warehouse.reception']
    for (const wmsEnabled of [true, false]) {
      expect(
        filterNavByFlags([...warehouse], { lotsEnabled: false, wmsEnabled, parcelOnly: false }).map((i) => i.id),
      ).toEqual(classic)
      expect(
        filterNavByFlags([...warehouse], { lotsEnabled: false, wmsEnabled, parcelOnly: true }).map((i) => i.id),
      ).toEqual(parcel)
    }
  })

  it('PARCEL_ONLY hides Vagues / Préparation and shows À étiqueter', () => {
    const warehouse = ALL_MERCHANT_NAV_GROUPS.find((g) => g.id === 'warehouse')!.items
    const ids = filterNavByFlags([...warehouse], { lotsEnabled: false, wmsEnabled: true, parcelOnly: true }).map(
      (i) => i.id,
    )
    expect(ids).not.toContain('warehouse.preparation')
    expect(ids).toContain('warehouse.toLabel')
    expect(ids).toContain('warehouse.handouts')
    expect(PREP_CLASSIC_TABS.map((tab) => tab.id)).toContain('vagues')
  })

  it('one stock page: counting is a Stock tab, not an Entrepôt menu item', () => {
    const ids = ALL_MERCHANT_NAV_GROUPS.flatMap((g) => g.items).map((i) => i.id)
    expect(ids).not.toContain('warehouse.counts')
    const stock = PRODUCTS_NAV.find((i) => i.id === 'products.inventory')!
    expect(stock.viewPermission).toEqual(['inventory.view', 'warehouse.counts.view'])
  })

  it('the label scan lives in the « À étiqueter » tab: no « Vérification » menu item any more', () => {
    const ids = ALL_MERCHANT_NAV_GROUPS.flatMap((g) => g.items).map((i) => i.id)
    expect(ids).not.toContain('shipping.verification')
  })

  it('plain-language labels (FR / EN / AR)', () => {
    const label = (key: MessageKey) => (['fr', 'en', 'ar'] as const).map((l) => translate(l, key))
    expect(label('nav.wms.preparation')).toEqual(['Préparation', 'Preparation', 'التحضير'])
    expect(label('nav.wms.toLabel')).toEqual(['À étiqueter', 'To label', 'للملصق'])
    expect(label('nav.wms.readyBags')).toEqual(['Colis prêts', 'Ready parcels', 'طرود جاهزة'])
    expect(label('nav.wms.reception')).toEqual(['Réception', 'Receiving', 'الاستلام'])
    expect(label('nav.orders.expedition')).toEqual(['Expédition', 'Shipping', 'الشحن'])
    expect(label('nav.tab.comptage')).toEqual(['Comptage', 'Stock count', 'الجرد'])
  })

  it('chaque route de la nav existe dans le router', () => {
    for (const to of allMerchantNavRoutes()) {
      expect(routeExists(to), `nav route manquante dans router: ${to}`).toBe(true)
    }
    for (const item of MERCHANT_TOP_NAV) {
      expect(routeExists(item.to), `top nav manquante: ${item.to}`).toBe(true)
    }
  })

  it('chaque page app est en nav ou whitelist deep-link', () => {
    const navRoutes = new Set(allMerchantNavRoutes())
    for (const group of ALL_MERCHANT_NAV_GROUPS) {
      for (const item of group.items) navRoutes.add(item.to)
    }

    for (const route of KNOWN_APP_ROUTES) {
      if (route.includes(':')) {
        expect(
          DEEP_LINK_WHITELIST.has(route) || navRoutes.has(route),
          `route paramétrée non whitelistée: ${route}`,
        ).toBe(true)
        continue
      }
      const inNav = navRoutes.has(route)
      const whitelisted = DEEP_LINK_WHITELIST.has(route)
      expect(inNav || whitelisted, `page orpheline (ni nav ni whitelist): ${route}`).toBe(true)
    }
  })
})
