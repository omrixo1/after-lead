import {
  buildIntegrationsCatalog,
  disconnectBlock,
  uiCategoryOf,
  unifiedStatus,
  type IntegrationCatalogEntry,
} from './integrations-catalog'
import type { AppCatalogMeta } from './app-adapter.interface'

const EMPTY_CAPS = {
  products: { import: false, export: false },
  orders: { import: false, pushStatus: false },
  inventory: { push: false },
  fulfillment: { notify: false },
  webhooks: false,
} as const

function meta(partial: Partial<AppCatalogMeta> & Pick<AppCatalogMeta, 'key'>): AppCatalogMeta {
  return {
    displayName: partial.key,
    logo: '',
    category: 'store',
    section: 'store',
    group: 'channel',
    authType: 'oauth',
    description: '',
    capabilities: { ...EMPTY_CAPS },
    ...partial,
  } as AppCatalogMeta
}

describe('uiCategoryOf', () => {
  it('mappe les providers vers les catégories UI', () => {
    expect(uiCategoryOf(meta({ key: 'shopify', category: 'store' }))).toBe('boutiques')
    expect(
      uiCategoryOf(meta({ key: 'first_delivery', category: 'carrier', group: 'carrier', section: 'fulfillment' })),
    ).toBe('livraison')
    expect(
      uiCategoryOf(meta({ key: 'shipper', category: 'carrier', group: 'carrier', section: 'fulfillment' })),
    ).toBe('livraison')
    expect(uiCategoryOf(meta({ key: 'google_sheets', category: 'sheet' }))).toBe('outils')
  })
})

describe('buildIntegrationsCatalog', () => {
  it('fusionne registre + extras bientôt, compteurs et catégories', () => {
    const entries = buildIntegrationsCatalog(
      [meta({ key: 'shopify' }), meta({ key: 'google_sheets', category: 'sheet' })],
      new Map([['shopify', 2]]),
    )
    const byKey = new Map(entries.map((e) => [e.key, e]))
    expect(byKey.get('shopify')?.connectedCount).toBe(2)
    expect(byKey.get('shopify')?.uiCategory).toBe('boutiques')
    // Registre prioritaire : google_sheets vient du registre, pas de l’extra.
    expect(byKey.get('google_sheets')?.comingSoon).toBeFalsy()
    // Extras bientôt présents et dédupliqués.
    expect(byKey.get('youcan')?.comingSoon).toBe(true)
    expect(byKey.get('whatsapp')?.uiCategory).toBe('messagerie')
    expect(byKey.get('sms')?.uiCategory).toBe('messagerie')
    expect(entries.filter((e) => e.key === 'google_sheets')).toHaveLength(1)
  })

  it('annote connectedCount=0 par défaut', () => {
    const entries = buildIntegrationsCatalog([meta({ key: 'shopify' })], new Map())
    expect(entries.find((e) => e.key === 'shopify')?.connectedCount).toBe(0)
  })

  it('fournit des étapes de guide par défaut depuis le registre', () => {
    const entries = buildIntegrationsCatalog([meta({ key: 'shopify' })], new Map())
    const shopify = entries.find((e) => e.key === 'shopify')!
    expect(shopify.setupSteps?.length).toBeGreaterThan(0)
    // Une entrée qui déclare ses étapes les conserve.
    const custom = buildIntegrationsCatalog(
      [meta({ key: 'x', setupSteps: [{ title: 'A', body: 'B' }] })],
      new Map(),
    )
    expect(custom.find((e) => e.key === 'x')?.setupSteps).toEqual([{ title: 'A', body: 'B' }])
  })
})

describe('unifiedStatus', () => {
  it('traduit les statuts bruts', () => {
    expect(unifiedStatus('CONNECTED')).toBe('connected')
    expect(unifiedStatus('ERROR')).toBe('action_required')
    expect(unifiedStatus('PENDING')).toBe('pending')
    expect(unifiedStatus('DISCONNECTED')).toBe('disconnected')
    expect(unifiedStatus('INACTIVE')).toBe('disconnected')
  })

  it('marque action requise après échecs d’auth répétés', () => {
    expect(unifiedStatus('CONNECTED', 3)).toBe('action_required')
    expect(unifiedStatus('CONNECTED', 1)).toBe('connected')
  })

  it('marque action requise quand CONNECTED a un lastError (sync)', () => {
    expect(unifiedStatus('CONNECTED', 0, 'fetch failed')).toBe('action_required')
    expect(unifiedStatus('CONNECTED', 0, '  ')).toBe('connected')
  })
})

describe('disconnectBlock', () => {
  it('est null quand la connexion n’est pas utilisée', () => {
    expect(disconnectBlock({ salesChannels: [], ordersCount: 0 })).toBeNull()
  })

  it('explique l’usage par un canal et/ou des commandes', () => {
    const block = disconnectBlock({
      salesChannels: [{ id: 'c1', name: 'Boutique principale' }],
      ordersCount: 12,
    })
    expect(block).toContain('Boutique principale')
    expect(block).toContain('12')
    expect(disconnectBlock({ salesChannels: [], ordersCount: 3 })).toContain('3 commande')
  })
})

describe('catalogue typecheck', () => {
  it('les entrées portent uiCategory et connectedCount', () => {
    const entry: IntegrationCatalogEntry = buildIntegrationsCatalog(
      [meta({ key: 'shopify' })],
      new Map(),
    )[0]!
    expect(entry.uiCategory).toBeDefined()
    expect(typeof entry.connectedCount).toBe('number')
  })
})
