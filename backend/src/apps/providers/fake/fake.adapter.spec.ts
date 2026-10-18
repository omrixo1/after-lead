import { FakeProviderAdapter } from './fake.adapter'

describe('FakeProviderAdapter', () => {
  it('expose toutes les capabilities attendues par le core (sans Shopify)', () => {
    const fake = new FakeProviderAdapter()
    expect(fake.capabilities.orders.webhooks).toBe(true)
    expect(fake.capabilities.orders.reconcile).toBe(true)
    expect(fake.capabilities.catalog.sync).toBe(true)
    expect(fake.capabilities.inventory.read).toBe(true)
    expect(fake.capabilities.locations).toBe(true)
    expect(fake.capabilities.inventory.write).toBe(false)
    expect(fake.key).not.toBe('shopify')
  })

  it('sert catalogue + locations + stock via le contrat AppAdapter', async () => {
    const fake = new FakeProviderAdapter()
    fake.seedCatalog([
      {
        externalProductId: 'p1',
        title: 'Gift Card',
        imageUrl: null,
        status: 'active',
        variants: [
          {
            externalProductId: 'p1',
            externalVariantId: 'v1',
            inventoryItemId: 'inv1',
            title: 'Default',
            productTitle: 'Gift Card',
            sku: 'GC-10',
            barcode: null,
            price: 10,
            costPrice: null,
            imageUrl: null,
            inventoryTracked: true,
            requiresShipping: false,
            onHand: 5,
          },
        ],
      },
    ])
    fake.seedInventory('inv1', { 'loc-1': 5 })

    const conn = (await fake.connect({ tenantId: 't1' })).connection
    const catalog = await fake.fetchCatalog!(conn)
    expect(catalog).toHaveLength(1)
    expect(catalog[0]!.title).toBe('Gift Card')

    const locs = await fake.fetchLocations!(conn)
    expect(locs[0]!.id).toBe('loc-1')

    const qty = await fake.fetchInventoryAvailable!(conn, 'inv1')
    expect(qty).toBe(5)

    const byLoc = await fake.fetchInventoryByLocation!(conn, 'inv1')
    expect(byLoc.get('loc-1')).toBe(5)

    const sync = await fake.syncCatalog!(conn)
    expect(sync.productsUpserted).toBe(1)
  })
})
