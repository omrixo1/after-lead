import { describe, expect, it } from 'vitest'

import { translate, type MessageKey } from '@/lib/i18n'
import {
  ALL_MERCHANT_NAV_GROUPS,
  allMerchantNavRoutes,
  assertMerchantNavUnique,
  filterNavByFlags,
  groupNavByHeading,
  MERCHANT_TOP_NAV,
} from '@/lib/merchant-nav'
import { WMS_HOME_PATH, WMS_VISUAL_DESIGNER } from '@/lib/wms-features'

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
  '/app/orders/lots',
  '/app/products',
  '/app/products/:id',
  '/app/products/inventory',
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
  '/app/settings',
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
  '/app/ai',
  '/app/ai/:conversationId',
  '/app/pos/encaisser',
  '/app/pos/ventes',
  '/app/pos/ventes/:id',
  '/app/pos/produits',
  '/app/pos/reglages',
  '/app/_ui',
  '/app/orders/mes-points',
  '/app/orders/lots',
  '/app/products/:id',
  '/app/products/unmapped',
  '/app/wms/pick/:taskId',
  '/app/wms/pick/wave/:waveId',
  '/app/wms/pick/wave/:waveId/sort',
  '/app/wms/putaway/:taskId',
  '/app/wms/locations',
  // Ouvert depuis le tiroir Emplacement (« Déplacer »).
  '/app/wms/move',
  // Designer routes: redirect to Structure unless VITE_WMS_VISUAL_DESIGNER=true.
  '/app/wms/map',
  '/app/wms/layout',
  '/app/wms/warehouses/:warehouseId/layout',
  '/app/analytics',
  '/app/analytics/:reportPath',
  '/app/finance',
  '/app/finance/:section',
  // Moved to Analytique: redirects keep old links working.
  '/app/wms/team',
  '/app/finance/rapports',
  '/app/settings',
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
  // Paramétriques : /app/finance/vue-ensemble couvert par /app/finance/:section
  const staticOrParam = KNOWN_APP_ROUTES.some((known) => {
    if (!known.includes(':')) return known === to
    const knownParts = known.split('/')
    const toParts = to.split('/')
    if (knownParts.length !== toParts.length) return false
    return knownParts.every((p, i) => p.startsWith(':') || p === toParts[i])
  })
  return staticOrParam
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

  it('sections follow the daily flow; rarely used pages sit under « Plus »', () => {
    expect(ALL_MERCHANT_NAV_GROUPS.map((g) => g.id)).toEqual([
      'orders',
      'warehouse',
      'shipping',
      'products',
      'finance',
      'analytics',
    ])
    const split = (id: string) => {
      const items = filterNavByFlags(
        [...ALL_MERCHANT_NAV_GROUPS.find((g) => g.id === id)!.items],
        { wmsEnabled: true, lotsEnabled: false },
      )
      return { main: items.filter((i) => !i.more).map((i) => i.id), more: items.filter((i) => i.more).map((i) => i.id) }
    }
    expect(split('orders').main).toEqual(['orders.confirmation', 'orders.list', 'orders.supervision'])
    expect(split('warehouse').main).toEqual([
      'warehouse.pick',
      'warehouse.pack',
      'warehouse.handouts',
      'warehouse.putaway',
      'procurement.receipts',
    ])
    expect(split('warehouse').more).toContain('warehouse.counts')
    expect(split('shipping').main).toEqual(['shipping.manifests', 'shipping.returns'])
    expect(split('products').more).toEqual(
      expect.arrayContaining(['products.stockSync', 'products.catalogSync', 'procurement.purchaseOrders']),
    )
  })

  it('every statistics page lives in Analytique, grouped under small headings, none under « Plus »', () => {
    const analytics = ALL_MERCHANT_NAV_GROUPS.find((g) => g.id === 'analytics')!.items
    const visible = filterNavByFlags([...analytics], { wmsEnabled: true, lotsEnabled: false })
    expect(visible.every((i) => !i.more)).toBe(true)
    expect(groupNavByHeading(visible).map((g) => [g.heading ?? null, g.items.map((i) => i.id)])).toEqual([
      [null, ['analytics.overview']],
      ['nav.analytics.group.orders', ['analytics.orders', 'analytics.confirmations']],
      [
        'nav.analytics.group.team',
        ['analytics.agents', 'analytics.teams', 'analytics.presence', 'analytics.warehouseTeam'],
      ],
      ['nav.analytics.group.shipping', ['analytics.delivery']],
      ['nav.analytics.group.products', ['analytics.products']],
      ['nav.analytics.group.finance', ['analytics.finance']],
    ])
    const byId = new Map(analytics.map((i) => [i.id, i]))
    // Same permission per page as before the move.
    for (const id of ['orders', 'confirmations', 'agents', 'teams', 'presence', 'delivery', 'products']) {
      expect(byId.get(`analytics.${id}`)).toMatchObject({ module: 'analytics', viewPermission: 'analytics.view' })
    }
    expect(byId.get('analytics.warehouseTeam')).toMatchObject({
      viewPermission: ['wms.team.view', 'wms.all_warehouses'],
      requireWms: true,
    })
    expect(byId.get('analytics.finance')).toMatchObject({ module: 'finance', viewPermission: 'finance.view' })
    const elsewhere = ALL_MERCHANT_NAV_GROUPS.filter((g) => g.id !== 'analytics').flatMap((g) => g.items.map((i) => i.to))
    expect(elsewhere.filter((to) => to.startsWith('/app/analytics'))).toEqual([])
    expect(elsewhere).not.toContain('/app/wms/team')
    expect(elsewhere).not.toContain('/app/finance/rapports')
    expect(filterNavByFlags([...analytics], { wmsEnabled: false, lotsEnabled: false }).map((i) => i.id)).not.toContain(
      'analytics.warehouseTeam',
    )
  })

  it('plain-language labels (FR / EN / AR)', () => {
    const label = (key: MessageKey) => (['fr', 'en', 'ar'] as const).map((l) => translate(l, key))
    expect(label('nav.wms.pack')).toEqual(['Emballage', 'Packing', 'التغليف'])
    expect(label('nav.orders.manifests')).toEqual(['Remise au livreur', 'Courier handover', 'التسليم للمندوب'])
    expect(label('nav.wms.putaway')).toEqual(['Ranger le stock', 'Put stock away', 'ترتيب المخزون'])
    expect(label('nav.warehouse.counts')).toEqual(['Inventaire (comptage)', 'Stock count', 'جرد المخزون'])
  })

  it('designer off (default): Structure replaces map / layout in the warehouse nav', () => {
    const routes = filterNavByFlags(
      ALL_MERCHANT_NAV_GROUPS.find((g) => g.id === 'warehouse')!.items,
      { wmsEnabled: true, lotsEnabled: true },
    ).map((i) => i.to)
    expect(routes).toContain('/app/wms/structure')
    expect(routes).not.toContain('/app/wms/map')
    expect(routes).not.toContain('/app/wms/layout')
  })

  it('designer flag is off by default (no VITE_WMS_VISUAL_DESIGNER in the build)', () => {
    expect(WMS_VISUAL_DESIGNER).toBe(false)
    expect(WMS_HOME_PATH).toBe('/app/wms/structure')
  })

  it.each([true, false])('designer off: no Map / Layout designer entry in any nav group (wms=%s)', (wmsEnabled) => {
    const items = ALL_MERCHANT_NAV_GROUPS.flatMap((g) =>
      filterNavByFlags([...g.items], { wmsEnabled, lotsEnabled: true }),
    )
    const routes = items.map((i) => i.to)
    const ids = items.map((i) => i.id)
    expect(routes).not.toContain('/app/wms/map')
    expect(routes).not.toContain('/app/wms/layout')
    expect(ids).not.toContain('warehouse.map')
    expect(ids).not.toContain('warehouse.layout')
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
    // Couvrir aussi les sections finance/analytics concrètes présentes en nav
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
      // Prefixe couvert par nav (ex. /app/finance/vue-ensemble)
      const coveredByNavSection =
        [...navRoutes].some((n) => n === route) ||
        (route.startsWith('/app/analytics/') && navRoutes.has(route)) ||
        (route.startsWith('/app/finance/') && navRoutes.has(route))
      expect(
        inNav || whitelisted || coveredByNavSection,
        `page orpheline (ni nav ni whitelist): ${route}`,
      ).toBe(true)
    }
  })
})
