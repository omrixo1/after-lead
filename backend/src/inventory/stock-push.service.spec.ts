import { StockPushService } from './stock-push.service'
import { isPushEcho, readStockPushConfig } from './stock-sync.service'
import { wooSetStockQuantity } from '../apps/providers/woocommerce/woocommerce-catalog'
import { shopifySetAvailableQuantity } from '../apps/providers/shopify/shopify-inventory'

function makeConnection(overrides: Record<string, unknown> = {}) {
  return {
    id: 'c1',
    tenantId: 't1',
    name: 'Boutique',
    provider: 'shopify',
    status: 'CONNECTED',
    settings: {
      grantedScopes: ['read_inventory', 'write_inventory'],
      stockPush: {
        enabled: true,
        enabledAt: '2026-10-01T00:00:00.000Z',
        locationMappings: { loc1: 'wh1' },
        lastPushAt: null,
        lastError: null,
        variantErrors: {},
        lastPushed: {},
      },
    },
    ...overrides,
  }
}

function makeService(opts?: {
  connection?: Record<string, unknown>
  tenantSettings?: Record<string, unknown> | null
  writeImpl?: (args: { quantity: number }) => Promise<void>
  /** Quantity offers: offer variant → its base and N (bundleComponent rows of isQuantityOffer variants). */
  offers?: Array<{ offerVariantId: string; baseVariantId: string; qty: number }>
  /** Per-variant levels (default: onHand 10, reserved 3 for any variant). */
  levels?: Record<
    string,
    Array<{
      onHand: number
      reserved: number
      qualityControl?: number
      damaged?: number
      location?: { code: string; heldByUserId: string | null }
    }>
  >
  /** Shopify inventory item per ERP variant (default item-1 for any variant). */
  itemByVariant?: Record<string, string>
  /** ProductMapping.unitsPerItem of the channel variant (default 1). */
  unitsPerItem?: number
}) {
  const connection = makeConnection(opts?.connection)
  const writes: Array<{ inventoryItemId: string; externalLocationId: string; quantity: number }> = []
  const adapter = {
    capabilities: { inventory: { read: true, webhooks: true, write: true } },
    writeInventoryLevel: async (
      _conn: unknown,
      args: { inventoryItemId: string; externalLocationId: string; quantity: number },
    ) => {
      writes.push(args)
      if (opts?.writeImpl) await opts.writeImpl(args)
    },
  }
  const prisma = {
    tenantInventorySettings: {
      findUnique: async () =>
        opts?.tenantSettings === undefined
          ? { stockSourceMode: 'AFTER_LEAD', masterConnectionId: null }
          : opts.tenantSettings,
    },
    appConnection: {
      findMany: async () => [connection],
      update: async ({ data }: { data: { settings: unknown } }) => {
        ;(connection as { settings: unknown }).settings = data.settings
        return connection
      },
    },
    bundleComponent: {
      findMany: async (args: { where: { bundleVariantId?: { in: string[] }; componentVariantId?: { in: string[] } } }) =>
        (opts?.offers ?? [])
          .filter((o) =>
            args.where.bundleVariantId
              ? args.where.bundleVariantId.in.includes(o.offerVariantId)
              : args.where.componentVariantId?.in.includes(o.baseVariantId),
          )
          .map((o) => ({ bundleVariantId: o.offerVariantId, componentVariantId: o.baseVariantId, qty: o.qty })),
    },
    productMapping: {
      findMany: async (args: { where: { variantId?: string } }) =>
        args.where.variantId
          ? [
              {
                inventoryItemId: opts?.itemByVariant?.[args.where.variantId] ?? 'item-1',
                externalProductId: 'p1',
                externalVariantId: 'v1',
                variantId: args.where.variantId,
                unitsPerItem: opts?.unitsPerItem ?? 1,
              },
            ]
          : [
              {
                inventoryItemId: 'item-1',
                externalProductId: 'p1',
                externalVariantId: 'v1',
                variantId: 'var1',
                unitsPerItem: opts?.unitsPerItem ?? 1,
              },
            ],
    },
    inventoryLevel: {
      findUnique: async () => ({ onHand: 10, reserved: 3 }),
      findMany: async (args?: { where?: { variantId?: string } }) =>
        opts?.levels?.[args?.where?.variantId ?? ''] ?? [{ onHand: 10, reserved: 3 }],
    },
    warehouse: {
      findFirst: async () => ({ id: 'wh1' }),
    },
  }
  const registry = { tryGet: () => adapter }
  const connections = { getOwned: async () => connection }
  const service = new StockPushService(prisma as never, registry as never, connections as never)
  return { service, connection, writes, adapter }
}

describe('StockPushService.pushVariantNow', () => {
  it('pousse le DISPONIBLE (onHand − reserved) et mémorise la quantité', async () => {
    const { service, writes, connection } = makeService()
    const summary = await service.pushVariantNow('t1', 'var1')
    expect(summary).toEqual({ pushed: 1, skipped: 0, errors: 0 })
    expect(writes).toEqual([
      {
        inventoryItemId: 'item-1',
        externalLocationId: 'loc1',
        quantity: 7,
        externalProductId: 'p1',
        externalVariantId: 'v1',
      },
    ])
    expect(readStockPushConfig(connection.settings).lastPushed['item-1@loc1']?.quantity).toBe(7)
  })

  it('même règle que les écrans stock : colis prêts comptés, unités chez un préparateur exclues, QC / endommagé retirés', async () => {
    const { service, writes } = makeService({
      levels: {
        var1: [
          { onHand: 3, reserved: 0, qualityControl: 0, damaged: 1, location: { code: 'STOCK-GENERAL', heldByUserId: null } },
          { onHand: 7, reserved: 0, location: { code: 'COLIS-PRETS', heldByUserId: null } },
          { onHand: 10, reserved: 0, location: { code: 'CHEZ-AHMED', heldByUserId: 'u1' } },
        ],
      },
    })
    await service.pushVariantNow('t1', 'var1')
    // 3 loose + 7 in bags = 10 en main, − 1 damaged = 9; the 10 units with the packer never count, 0 is never pushed from bags.
    expect(writes[0]).toMatchObject({ quantity: 9 })
  })

  it('idempotent : une quantité déjà poussée n’est pas réécrite (sauf forcé)', async () => {
    const { service, writes } = makeService()
    await service.pushVariantNow('t1', 'var1')
    const second = await service.pushVariantNow('t1', 'var1')
    expect(second).toEqual({ pushed: 0, skipped: 1, errors: 0 })
    expect(writes).toHaveLength(1)
    const forced = await service.pushVariantNow('t1', 'var1', { force: true })
    expect(forced.pushed).toBe(1)
    expect(writes).toHaveLength(2)
  })

  it('ne pousse JAMAIS vers la boutique maître (mode Boutique)', async () => {
    const { service, writes } = makeService({
      tenantSettings: { stockSourceMode: 'CHANNEL', masterConnectionId: 'c1' },
    })
    const summary = await service.pushVariantNow('t1', 'var1')
    expect(summary.pushed).toBe(0)
    expect(writes).toHaveLength(0)
  })

  it('journalise l’erreur par variante sans lever', async () => {
    const { service, connection } = makeService({
      writeImpl: async () => {
        throw new Error('Shopify 429 épuisé')
      },
    })
    const summary = await service.pushVariantNow('t1', 'var1')
    expect(summary.errors).toBe(1)
    expect(readStockPushConfig(connection.settings).variantErrors.var1?.message).toContain('429')
  })

  it('débounce : plusieurs mouvements rapprochés = un seul push', async () => {
    const { service, writes } = makeService()
    service.debounceMs = 10
    const spy = jest.spyOn(service, 'pushVariantNow')
    service.scheduleVariantPush('t1', 'var1')
    service.scheduleVariantPush('t1', 'var1')
    service.scheduleVariantPush('t1', 'var1')
    await new Promise((r) => setTimeout(r, 60))
    expect(spy).toHaveBeenCalledTimes(1)
    expect(writes).toHaveLength(1)
  })
})

describe('StockPushService — several stores selling the same article', () => {
  function makeTwoStores(failure: { mappingLookup?: boolean; write?: boolean }) {
    const stores = {
      a: makeConnection({ id: 'c-a', name: 'Store A' }),
      b: makeConnection({ id: 'c-b', name: 'Store B' }),
    }
    const writes: Array<{ connectionId: string; inventoryItemId: string; quantity: number }> = []
    const adapter = {
      capabilities: { inventory: { read: true, webhooks: true, write: true } },
      writeInventoryLevel: async (conn: { id: string }, args: { inventoryItemId: string; quantity: number }) => {
        if (failure.write && conn.id === 'c-a') throw new Error('Shopify 401: token revoked')
        writes.push({ connectionId: conn.id, inventoryItemId: args.inventoryItemId, quantity: args.quantity })
      },
    }
    const prisma = {
      tenantInventorySettings: { findUnique: async () => ({ stockSourceMode: 'AFTER_LEAD', masterConnectionId: null }) },
      appConnection: {
        findMany: async () => [stores.a, stores.b],
        update: async ({ where, data }: { where: { id: string }; data: { settings: unknown } }) => {
          const target = where.id === 'c-a' ? stores.a : stores.b
          ;(target as { settings: unknown }).settings = data.settings
          return target
        },
      },
      bundleComponent: { findMany: async () => [] },
      productMapping: {
        findMany: async (args: { where: { connectionId: string; variantId: string } }) => {
          if (failure.mappingLookup && args.where.connectionId === 'c-a') throw new Error('mapping lookup failed')
          const item = args.where.connectionId === 'c-a' ? 'item-a' : 'item-b'
          return [{ inventoryItemId: item, externalProductId: 'p', externalVariantId: 'v', unitsPerItem: 1 }]
        },
      },
      inventoryLevel: { findMany: async () => [{ onHand: 10, reserved: 3 }] },
    }
    const service = new StockPushService(prisma as never, { tryGet: () => adapter } as never, {} as never)
    return { service, stores, writes }
  }

  it('each store gets its own write, with its own connection (token)', async () => {
    const { service, writes } = makeTwoStores({})
    const summary = await service.pushVariantNow('t1', 'var1')
    expect(summary).toEqual({ pushed: 2, skipped: 0, errors: 0 })
    expect(writes).toEqual([
      { connectionId: 'c-a', inventoryItemId: 'item-a', quantity: 7 },
      { connectionId: 'c-b', inventoryItemId: 'item-b', quantity: 7 },
    ])
  })

  it('a store whose write fails does not stop the others; the error stays on that store', async () => {
    const { service, stores, writes } = makeTwoStores({ write: true })
    const summary = await service.pushVariantNow('t1', 'var1')
    expect(summary).toEqual({ pushed: 1, skipped: 0, errors: 1 })
    expect(writes.map((w) => w.connectionId)).toEqual(['c-b'])
    expect(readStockPushConfig(stores.a.settings).lastError).toContain('401')
    expect(readStockPushConfig(stores.a.settings).variantErrors.var1?.message).toContain('401')
    expect(readStockPushConfig(stores.b.settings).lastError).toBeNull()
    expect(readStockPushConfig(stores.b.settings).lastPushed['item-b@loc1']?.quantity).toBe(7)
  })

  it('an unexpected failure for one store is recorded on it and the next store is still pushed', async () => {
    const { service, stores, writes } = makeTwoStores({ mappingLookup: true })
    const summary = await service.pushVariantNow('t1', 'var1')
    expect(summary.errors).toBe(1)
    expect(writes.map((w) => w.connectionId)).toEqual(['c-b'])
    expect(readStockPushConfig(stores.a.settings).lastError).toBe('mapping lookup failed')
    expect(readStockPushConfig(stores.b.settings).lastError).toBeNull()
  })
})

describe('StockPushService — variante canal vendue par N unités (unitsPerItem)', () => {
  it('pousse floor(disponible / N) vers la variante « 2 pièces »', async () => {
    // 10 on hand, 3 reserved → 7 units available → 3 sellable items of 2.
    const { service, writes } = makeService({ unitsPerItem: 2 })
    await service.pushVariantNow('t1', 'var1')
    expect(writes).toEqual([expect.objectContaining({ inventoryItemId: 'item-1', quantity: 3 })])
  })

  it('N = 1 (défaut, aucun changement de comportement) : le disponible tel quel', async () => {
    const { service, writes } = makeService({ unitsPerItem: 1 })
    await service.pushVariantNow('t1', 'var1')
    expect(writes).toEqual([expect.objectContaining({ quantity: 7 })])
  })

  it('stock insuffisant pour un lot ou négatif : 0, jamais négatif', async () => {
    const lowStock = makeService({ unitsPerItem: 3, levels: { var1: [{ onHand: 5, reserved: 3 }] } }) // 2 units < 3
    await lowStock.service.pushVariantNow('t1', 'var1')
    expect(lowStock.writes[0]!.quantity).toBe(0)
    const negative = makeService({ unitsPerItem: 2, levels: { var1: [{ onHand: 2, reserved: 6 }] } })
    await negative.service.pushVariantNow('t1', 'var1')
    expect(negative.writes[0]!.quantity).toBe(0)
  })
})

describe('StockPushService — offres de quantité', () => {
  const offers = [
    { offerVariantId: 'o2', baseVariantId: 'base', qty: 2 },
    { offerVariantId: 'o3', baseVariantId: 'base', qty: 3 },
  ]
  const itemByVariant = { base: 'item-base', o2: 'item-o2', o3: 'item-o3' }

  it('pousse floor(dispo base / N) pour chaque offre, et le dispo de la base', async () => {
    // base: 11 on hand, 0 reserved → 11 available: ×2 → 5, ×3 → 3.
    const { service, writes } = makeService({ offers, itemByVariant, levels: { base: [{ onHand: 11, reserved: 0 }] } })
    const summary = await service.pushVariantNow('t1', 'base')
    expect(summary).toEqual({ pushed: 3, skipped: 0, errors: 0 })
    const byItem = Object.fromEntries(writes.map((w) => [w.inventoryItemId, w.quantity]))
    expect(byItem).toEqual({ 'item-base': 11, 'item-o2': 5, 'item-o3': 3 })
  })

  it('pousse directement une offre : calculé depuis la base, jamais depuis ses propres niveaux', async () => {
    const { service, writes } = makeService({
      offers,
      itemByVariant,
      levels: { base: [{ onHand: 10, reserved: 3 }], o2: [{ onHand: 999, reserved: 0 }] },
    })
    await service.pushVariantNow('t1', 'o2')
    expect(writes).toEqual([expect.objectContaining({ inventoryItemId: 'item-o2', quantity: 3 })]) // floor(7 / 2)
  })

  it('base en rupture ou en négatif : les offres tombent à 0, jamais négatif', async () => {
    const { service, writes } = makeService({ offers, itemByVariant, levels: { base: [{ onHand: 2, reserved: 5 }] } })
    await service.pushVariantNow('t1', 'base')
    const byItem = Object.fromEntries(writes.map((w) => [w.inventoryItemId, w.quantity]))
    expect(byItem['item-o2']).toBe(0)
    expect(byItem['item-o3']).toBe(0)
  })

  it('une variante sans offre garde le comportement habituel', async () => {
    const { service, writes } = makeService({ offers, itemByVariant, levels: { solo: [{ onHand: 8, reserved: 1 }] } })
    await service.pushVariantNow('t1', 'solo')
    expect(writes).toEqual([expect.objectContaining({ quantity: 7 })])
  })
})

describe('StockPushService.setPushEnabled', () => {
  it('exige un mapping d’emplacement avant activation', async () => {
    const { service } = makeService({
      connection: {
        settings: {
          grantedScopes: ['write_inventory'],
          stockPush: { enabled: false, locationMappings: {} },
        },
      },
    })
    await expect(service.setPushEnabled('t1', 'c1', true)).rejects.toThrow(/emplacement/i)
  })

  it('scope write_inventory manquant → état « reconnecter »', async () => {
    const { service } = makeService({
      connection: {
        settings: {
          grantedScopes: ['read_inventory'],
          stockPush: { enabled: false, locationMappings: { loc1: 'wh1' } },
        },
      },
    })
    await expect(service.setPushEnabled('t1', 'c1', true)).rejects.toThrow(/write_inventory/)
  })

  it('activation refusée pour la boutique maître', async () => {
    const { service } = makeService({
      tenantSettings: { stockSourceMode: 'CHANNEL', masterConnectionId: 'c1' },
    })
    await expect(service.setPushEnabled('t1', 'c1', true)).rejects.toThrow(/boutique maître/i)
  })
})

describe('isPushEcho (webhooks causés par nos propres envois)', () => {
  const settings = {
    stockPush: {
      enabled: true,
      locationMappings: { loc1: 'wh1' },
      lastPushed: { 'item-1@loc1': { quantity: 7, at: new Date().toISOString() } },
      variantErrors: {},
    },
  }

  it('reconnaît l’écho (même quantité, fenêtre récente)', () => {
    expect(isPushEcho(settings, 'item-1', 'loc1', 7)).toBe(true)
  })

  it('ignore un vrai changement (quantité différente ou ancienne)', () => {
    expect(isPushEcho(settings, 'item-1', 'loc1', 5)).toBe(false)
    const old = {
      stockPush: {
        ...settings.stockPush,
        lastPushed: {
          'item-1@loc1': { quantity: 7, at: new Date(Date.now() - 60 * 60_000).toISOString() },
        },
      },
    }
    expect(isPushEcho(old, 'item-1', 'loc1', 7)).toBe(false)
  })
})

describe('wooSetStockQuantity', () => {
  const crypto = {
    decryptJson: () => ({ siteUrl: 'https://shop.example', consumerKey: 'ck', consumerSecret: 'cs' }),
  }
  const conn = { id: 'c1' } as never

  it('produit simple : PUT /products/{id} avec stock_quantity', async () => {
    const calls: Array<{ url: string; body: string }> = []
    const fetchImpl = async (url: string, init?: { body?: string }) => {
      calls.push({ url, body: String(init?.body ?? '') })
      return { ok: true, status: 200, headers: new Headers(), json: async () => ({}) }
    }
    await wooSetStockQuantity({
      connection: conn,
      crypto: crypto as never,
      inventoryItemId: '42',
      externalProductId: '42',
      quantity: 9,
      fetchImpl: fetchImpl as never,
    })
    expect(calls[0]?.url).toBe('https://shop.example/wp-json/wc/v3/products/42')
    expect(JSON.parse(calls[0]!.body)).toEqual({ manage_stock: true, stock_quantity: 9 })
  })

  it('variation : PUT /products/{parent}/variations/{id}, retry sur 429', async () => {
    const urls: string[] = []
    let first = true
    const fetchImpl = async (url: string) => {
      urls.push(url)
      if (first) {
        first = false
        return {
          ok: false,
          status: 429,
          headers: new Headers({ 'retry-after': '0' }),
          json: async () => ({}),
        }
      }
      return { ok: true, status: 200, headers: new Headers(), json: async () => ({}) }
    }
    await wooSetStockQuantity({
      connection: conn,
      crypto: crypto as never,
      inventoryItemId: '77',
      externalProductId: '42',
      quantity: 3,
      fetchImpl: fetchImpl as never,
      sleep: async () => undefined,
    })
    expect(urls).toEqual([
      'https://shop.example/wp-json/wc/v3/products/42/variations/77',
      'https://shop.example/wp-json/wc/v3/products/42/variations/77',
    ])
  })
})

describe('shopifySetAvailableQuantity', () => {
  it('envoie inventorySetQuantities (available) sur le bon emplacement', async () => {
    const crypto = {
      decryptJson: () => ({ shop: 'demo.myshopify.com', accessToken: 'tok' }),
    }
    let sentBody = ''
    const originalFetch = globalThis.fetch
    globalThis.fetch = (async (_url: string, init?: { body?: string }) => {
      sentBody = String(init?.body ?? '')
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          data: { inventorySetQuantities: { inventoryAdjustmentGroup: { id: 'g1' }, userErrors: [] } },
        }),
      }
    }) as never
    try {
      await shopifySetAvailableQuantity({
        connection: { id: 'c1' } as never,
        crypto: crypto as never,
        inventoryItemId: '123',
        locationId: '456',
        quantity: 7,
      })
    } finally {
      globalThis.fetch = originalFetch
    }
    const parsed = JSON.parse(sentBody) as {
      query: string
      variables: { input: { name: string; inventories: Array<Record<string, unknown>> } }
    }
    expect(parsed.query).toContain('inventorySetQuantities')
    expect(parsed.variables.input.name).toBe('available')
    expect(parsed.variables.input.inventories[0]).toEqual({
      inventoryItemId: 'gid://shopify/InventoryItem/123',
      locationId: 'gid://shopify/Location/456',
      quantity: 7,
    })
  })
})
