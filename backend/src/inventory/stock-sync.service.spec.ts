import { StockSyncService, readStockSyncEnabled } from './stock-sync.service'

describe('readStockSyncEnabled', () => {
  it('est activé par défaut, désactivé seulement explicitement', () => {
    expect(readStockSyncEnabled(null)).toBe(true)
    expect(readStockSyncEnabled({})).toBe(true)
    expect(readStockSyncEnabled({ stockSync: {} })).toBe(true)
    expect(readStockSyncEnabled({ stockSync: { enabled: true } })).toBe(true)
    expect(readStockSyncEnabled({ stockSync: { enabled: false } })).toBe(false)
  })
})

const NOW = new Date('2026-10-01T10:00:00Z')

function conn(partial: Record<string, unknown>) {
  return {
    id: 'c1',
    name: 'Boutique',
    provider: 'shopify',
    externalAccountId: 'shop.myshopify.com',
    status: 'CONNECTED',
    lastSyncAt: NOW,
    lastWebhookAt: NOW,
    lastError: null,
    authFailureCount: 0,
    settings: {},
    createdAt: NOW,
    ...partial,
  }
}

function makeService(connections: Array<Record<string, unknown>>, settings: unknown) {
  const prisma = {
    tenantInventorySettings: { findUnique: async () => settings },
    appConnection: {
      findMany: async () => connections,
      update: async () => ({}),
    },
  }
  const registry = {
    catalog: () => [
      { key: 'shopify', section: 'store' },
      { key: 'woocommerce', section: 'store' },
      { key: 'shipper', section: 'fulfillment' },
    ],
  }
  const connectionsService = {
    getOwned: async (_tenantId: string, id: string) =>
      connections.find((c) => c.id === id) ?? conn({ id }),
  }
  return new StockSyncService(
    prisma as never,
    registry as never,
    connectionsService as never,
  )
}

describe('StockSyncService.list', () => {
  it('ne liste que les boutiques, avec direction selon la source', async () => {
    const service = makeService(
      [conn({}), conn({ id: 'c2', provider: 'shipper' })],
      { stockSourceMode: 'AFTER_LEAD', masterConnectionId: null },
    )
    const rows = await service.list('t1')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      connectionId: 'c1',
      enabled: true,
      direction: 'FROM_AFTERLEAD',
      isMaster: false,
      health: 'ok',
    })
  })

  it('la boutique maître en mode CHANNEL envoie vers After Lead', async () => {
    const service = makeService([conn({})], {
      stockSourceMode: 'CHANNEL',
      masterConnectionId: 'c1',
    })
    const rows = await service.list('t1')
    expect(rows[0]?.direction).toBe('TO_AFTERLEAD')
    expect(rows[0]?.isMaster).toBe(true)
  })

  it('respecte l’interrupteur persisté et signale la santé', async () => {
    const service = makeService(
      [conn({ settings: { stockSync: { enabled: false } }, authFailureCount: 5 })],
      { stockSourceMode: 'AFTER_LEAD', masterConnectionId: null },
    )
    const rows = await service.list('t1')
    expect(rows[0]?.enabled).toBe(false)
    expect(rows[0]?.health).toBe('action_required')
  })
})
