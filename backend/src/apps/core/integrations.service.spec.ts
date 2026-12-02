import { IntegrationsService } from './integrations.service'
import type { AppCatalogMeta } from './app-adapter.interface'

const EMPTY_CAPS = {
  products: { import: false, export: false },
  orders: { import: false, pushStatus: false },
  inventory: { push: false },
  fulfillment: { notify: false },
  webhooks: false,
} as unknown as AppCatalogMeta['capabilities']

function meta(key: string, partial: Partial<AppCatalogMeta>): AppCatalogMeta {
  return {
    key,
    displayName: key,
    logo: '',
    category: 'store',
    section: 'store',
    group: 'channel',
    authType: 'oauth',
    description: '',
    capabilities: EMPTY_CAPS,
    ...partial,
  } as AppCatalogMeta
}

const REGISTRY = {
  catalog: () => [
    meta('shopify', {}),
    meta('shipper', { category: 'fulfillment', section: 'fulfillment', displayName: 'Shipper' }),
    meta('first_delivery', {
      category: 'carrier',
      group: 'carrier',
      section: 'fulfillment',
      displayName: 'First Delivery',
    }),
  ],
}

const NOW = new Date('2026-10-01T10:00:00Z')

function fakePrisma() {
  return {
    appConnection: {
      groupBy: async () => [{ provider: 'shopify', _count: { _all: 2 } }],
      findMany: async () => [
        {
          id: 'conn-1',
          provider: 'shopify',
          name: 'Ma boutique',
          externalAccountId: 'ma-boutique.myshopify.com',
          status: 'CONNECTED',
          lastError: null,
          authFailureCount: 0,
          createdAt: NOW,
        },
      ],
    },
    carrierAccount: {
      findMany: async () => [
        {
          id: 'car-1',
          carrierKey: 'first_delivery',
          name: 'First Tunis',
          active: true,
          warehouseId: 'w-1',
          warehouse: { name: 'Dépôt Tunis' },
          credentialsEnc: 'enc:ok',
          createdAt: NOW,
        },
        {
          id: 'intigo-shell',
          carrierKey: 'intigo',
          name: 'Intigo',
          active: true,
          warehouseId: null,
          warehouse: null,
          credentialsEnc: '',
          createdAt: NOW,
        },
      ],
    },
    fulfillmentAccount: {
      findFirst: async () => ({
        id: 'fa-1',
        provider: 'shipper',
        name: 'Shipper',
        status: 'CONNECTED',
        orgName: 'AfterLead FC',
        warehouseId: 'w-1',
        warehouse: { name: 'Dépôt Tunis' },
        createdAt: NOW,
      }),
    },
    tenantShippingSettings: {
      findUnique: async () => ({ defaultCarrierAccountId: 'car-1' }),
    },
    salesChannel: {
      findMany: async (args: { where: Record<string, unknown> }) =>
        'connectionId' in args.where && typeof args.where.connectionId === 'string'
          ? [{ id: 'ch-1', name: 'Boutique principale' }]
          : [{ id: 'ch-1', name: 'Boutique principale', connectionId: 'conn-1' }],
    },
    order: { count: async () => 5 },
  }
}

function makeService() {
  return new IntegrationsService(
    fakePrisma() as never,
    REGISTRY as never,
    { getOwned: async () => ({ id: 'conn-1' }) } as never,
  )
}

describe('IntegrationsService.catalog', () => {
  it('compte les connexions par provider (apps, carriers, shipper)', async () => {
    const catalog = await makeService().catalog('t1')
    const byKey = new Map(catalog.map((e) => [e.key, e]))
    expect(byKey.get('shopify')?.connectedCount).toBe(2)
    expect(byKey.get('first_delivery')?.connectedCount).toBe(1)
    expect(byKey.get('shipper')?.connectedCount).toBe(1)
    expect(byKey.get('intigo')?.connectedCount ?? 0).toBe(0)
    expect(byKey.get('first_delivery')?.uiCategory).toBe('livraison')
  })
})

describe('IntegrationsService.connections', () => {
  it('fusionne boutiques, shipper et transporteurs avec statuts et usages', async () => {
    const rows = await makeService().connections('t1')
    expect(rows).toHaveLength(4)

    const app = rows.find((r) => r.kind === 'app')!
    expect(app.providerName).toBe('shopify')
    expect(app.account).toBe('ma-boutique.myshopify.com')
    expect(app.status).toBe('connected')
    expect(app.usedBy).toEqual([{ kind: 'sales_channel', label: 'Boutique principale' }])

    const shipper = rows.find((r) => r.kind === 'shipper')!
    expect(shipper.uiCategory).toBe('fulfillment')
    expect(shipper.account).toBe('AfterLead FC')
    expect(shipper.usedBy[0]).toMatchObject({ kind: 'warehouse', label: 'Dépôt Tunis' })

    const carrier = rows.find((r) => r.kind === 'carrier' && r.provider === 'first_delivery')!
    expect(carrier.uiCategory).toBe('livraison')
    expect(carrier.usedBy.map((u) => u.kind)).toEqual(['warehouse', 'default_carrier'])

    const intigo = rows.find((r) => r.provider === 'intigo')!
    expect(intigo.status).toBe('action_required')
    expect(intigo.rawStatus).toBe('MISSING_CREDENTIALS')
  })
})

describe('IntegrationsService — Shipper as a carrier (DELIVERY_ONLY)', () => {
  function deliveryOnlyService() {
    const prisma = fakePrisma() as unknown as Record<string, unknown>
    prisma.fulfillmentAccount = {
      findFirst: async () => ({
        id: 'fa-1',
        provider: 'shipper',
        name: 'Shipper',
        status: 'CONNECTED',
        serviceMode: 'DELIVERY_ONLY',
        orgName: 'Tunisia',
        warehouseId: 'w-1',
        warehouse: { name: 'Shipper' },
        createdAt: NOW,
      }),
    }
    prisma.carrierAccount = {
      groupBy: async () => [{ carrierKey: 'shipper', _count: { _all: 1 } }],
      findMany: async () => [
        { id: 'car-s', carrierKey: 'shipper', name: 'Shipper', active: true, warehouseId: null, warehouse: null, createdAt: NOW },
      ],
    }
    prisma.tenantShippingSettings = { findUnique: async () => ({ defaultCarrierAccountId: 'car-s' }) }
    return new IntegrationsService(
      prisma as never,
      REGISTRY as never,
      { getOwned: async () => ({ id: 'conn-1' }) } as never,
    )
  }

  it('one card in Livraison naming the mode, no warehouse line, no duplicate carrier row', async () => {
    const rows = await deliveryOnlyService().connections('t1')
    const shipperRows = rows.filter((r) => r.provider === 'shipper')
    expect(shipperRows).toHaveLength(1)
    expect(shipperRows[0]).toMatchObject({ kind: 'shipper', uiCategory: 'livraison' })
    expect(shipperRows[0]!.usedBy.map((u) => u.kind)).toEqual(['service_mode', 'default_carrier'])
    expect(shipperRows[0]!.usedBy.find((u) => u.kind === 'default_carrier')?.label).toBe('')
    expect(shipperRows[0]!.usedBy.some((u) => u.kind === 'warehouse')).toBe(false)
  })

  it('counts Shipper once in the catalog', async () => {
    const catalog = await deliveryOnlyService().catalog('t1')
    expect(catalog.find((e) => e.key === 'shipper')?.connectedCount).toBe(1)
  })
})

describe('IntegrationsService garde de suppression', () => {
  it('explique le blocage quand canal et commandes utilisent la connexion', async () => {
    const service = makeService()
    const usage = await service.usage('t1', 'conn-1')
    expect(usage.ordersCount).toBe(5)
    const block = await service.disconnectBlockReason('t1', 'conn-1')
    expect(block).toContain('Boutique principale')
    expect(block).toContain('5 commande')
  })
})
