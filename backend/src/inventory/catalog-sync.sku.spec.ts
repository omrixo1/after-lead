import { CatalogSyncService } from './catalog-sync.service'

function setup(candidates: Array<{ id: string; productId: string; sku: string | null }>) {
  const existing = { id: 'v1', productId: 'p1', tenantId: 't1', sku: 'SKU-1', title: '150 ml' }
  const channelProduct = {
    findUnique: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockResolvedValue({}),
    upsert: jest.fn().mockResolvedValue({}),
  }
  const productMapping = {
    findUnique: jest.fn().mockResolvedValue(null),
    upsert: jest.fn().mockImplementation(async (a: { create: { variantId: string | null } }) => ({
      id: 'm-new',
      variantId: a.create.variantId,
    })),
  }
  const db = {
    variant: {
      findMany: jest.fn().mockResolvedValue(candidates),
      findFirst: jest.fn().mockResolvedValue(null),
      findUniqueOrThrow: jest.fn().mockResolvedValue(existing),
      create: jest.fn().mockResolvedValue({ ...existing, id: 'v-new', productId: 'p-new' }),
      update: jest.fn(),
    },
    product: { create: jest.fn().mockResolvedValue({ id: 'p-new' }), update: jest.fn() },
    channelProduct,
    productMapping,
    salesChannel: { findFirst: jest.fn().mockResolvedValue({ boutiqueId: 'b-store-b' }) },
    brandListing: { upsert: jest.fn().mockResolvedValue({}) },
  }
  const stock = { applyChannelOnHandTarget: jest.fn() }
  const svc = new CatalogSyncService(db as never, {} as never, {} as never, stock as never)
  const sync = (sku: string | null, barcode: string | null = null) =>
    svc.upsertCatalogVariant({
      tenantId: 't1',
      connectionId: 'c-store-b',
      input: {
        externalProductId: '2',
        externalVariantId: '22',
        productTitle: 'Huile (B)',
        variantTitle: '150 ml',
        sku,
        barcode,
        price: 12,
        channelOnHand: 99,
      },
      importChannelStock: true,
      db: db as never,
    })
  return { db, stock, sync }
}

describe('CatalogSyncService shared catalogue across stores', () => {
  it('looks only at workspace articles this store does not already sell (same-store duplicates stay separate)', async () => {
    const { db, stock, sync } = setup([])
    await sync('SKU-1', '6191234567890')
    // First query: SKU-only match.
    const skuWhere = db.variant.findMany.mock.calls[0]![0].where
    expect(skuWhere).toMatchObject({
      tenantId: 't1',
      isQuantityOffer: false,
      mappings: { none: { connectionId: 'c-store-b', active: true } },
      sku: { equals: 'SKU-1', mode: 'insensitive' },
    })
    // No SKU hit → soft barcode/title query, then create.
    expect(db.variant.findMany.mock.calls.length).toBeGreaterThanOrEqual(2)
    expect(db.variant.create).toHaveBeenCalledTimes(1)
    expect(stock.applyChannelOnHandTarget).toHaveBeenCalledTimes(1)
  })

  it('a unique SKU match links store B to the existing article: no duplicate, shared fields and stock untouched', async () => {
    const { db, stock, sync } = setup([{ id: 'v1', productId: 'p1', sku: 'sku-1' }])
    const res = await sync('SKU-1')
    expect(res.variant?.id).toBe('v1')
    expect(res.linkedBy).toBe('sku')
    expect(res.needsLink).toBe(false)
    expect(res.stockImported).toBe(false)
    expect(db.variant.create).not.toHaveBeenCalled()
    expect(db.variant.update).not.toHaveBeenCalled()
    expect(db.product.create).not.toHaveBeenCalled()
    expect(db.product.update).not.toHaveBeenCalled()
    expect(stock.applyChannelOnHandTarget).not.toHaveBeenCalled()
    expect(db.channelProduct.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: { connectionId: 'c-store-b', externalProductId: '2', productId: 'p1' } }),
    )
    expect(db.productMapping.upsert.mock.calls[0]![0].create).toMatchObject({ variantId: 'v1', externalSku: 'SKU-1' })
    expect(db.brandListing.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ boutiqueId: 'b-store-b', variantId: 'v1', title: 'Huile (B) — 150 ml' }),
      }),
    )
  })

  it('a barcode-only match (different / missing SKU) goes to « À lier », never auto-links', async () => {
    const { db, sync } = setup([{ id: 'v1', productId: 'p1', sku: 'OTHER' }])
    const res = await sync(null, '6191234567890')
    expect(res.variant).toBeNull()
    expect(res.needsLink).toBe(true)
    expect(res.linkedBy).toBeNull()
    expect(db.variant.create).not.toHaveBeenCalled()
    expect(db.brandListing.upsert).not.toHaveBeenCalled()
    expect(db.productMapping.upsert.mock.calls[0]![0].create).toMatchObject({ variantId: null })
  })

  it('same barcode but different SKU also goes to « À lier »', async () => {
    const { db, sync } = setup([])
    db.variant.findMany
      .mockResolvedValueOnce([]) // no SKU hit for OTHER-SKU
      .mockResolvedValueOnce([{ id: 'v1', productId: 'p1' }]) // soft barcode hit
    const res = await sync('OTHER-SKU', '6191234567890')
    expect(res.needsLink).toBe(true)
    expect(res.variant).toBeNull()
    expect(db.variant.create).not.toHaveBeenCalled()
  })

  it('several matching articles → « À lier »: unlinked mapping, nothing created', async () => {
    const { db, sync } = setup([
      { id: 'v1', productId: 'p1', sku: 'SKU-1' },
      { id: 'v9', productId: 'p9', sku: 'SKU-1' },
    ])
    const res = await sync('SKU-1')
    expect(res.variant).toBeNull()
    expect(res.needsLink).toBe(true)
    expect(db.productMapping.upsert.mock.calls[0]![0].create).toMatchObject({ variantId: null, active: true })
    expect(db.variant.create).not.toHaveBeenCalled()
    expect(db.product.create).not.toHaveBeenCalled()
    expect(db.channelProduct.upsert).not.toHaveBeenCalled()
    expect(db.brandListing.upsert).not.toHaveBeenCalled()
  })
})
