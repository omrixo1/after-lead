import { CatalogSyncService } from './catalog-sync.service'

describe('CatalogSyncService SKU matching', () => {
  it('relie deux canaux au même Variant si même SKU tenant', async () => {
    const variant = {
      id: 'v1',
      productId: 'p1',
      tenantId: 't1',
      sku: 'SKU-1',
      title: '150 ml',
    }
    const channelProduct = {
      findUnique: jest.fn().mockResolvedValue({ productId: 'p1' }),
      create: jest.fn(),
    }
    const productMapping = {
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      upsert: jest.fn().mockResolvedValue({ id: 'm1', variantId: 'v1' }),
      update: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
    }
    const db = {
      variant: {
        findFirst: jest.fn().mockResolvedValue(variant),
        create: jest.fn(),
        update: jest.fn().mockResolvedValue(variant),
      },
      product: {
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      channelProduct,
      productMapping,
      inventoryLevel: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
      inventoryMovement: { create: jest.fn() },
      warehouse: { findFirst: jest.fn(), create: jest.fn() },
      salesChannel: { findFirst: jest.fn().mockResolvedValue({ boutiqueId: 'b1' }) },
      brandListing: { upsert: jest.fn().mockResolvedValue({}) },
    }
    const warehouses = {
      ensureDefaultWarehouse: jest.fn().mockResolvedValue({ id: 'wh1' }),
    }
    const svc = new CatalogSyncService(db as never, {} as never, warehouses as never, {
      applyChannelOnHandTarget: jest.fn(),
    } as never)

    const a = await svc.upsertCatalogVariant({
      tenantId: 't1',
      connectionId: 'c-shopify',
      input: {
        externalProductId: '1',
        externalVariantId: '11',
        productTitle: 'Huile',
        variantTitle: '150 ml',
        sku: 'SKU-1',
        price: 10,
      },
      db: db as never,
    })
    // second channel → different ChannelProduct product, same SKU variant
    channelProduct.findUnique.mockResolvedValue({ productId: 'p2' })
    const b = await svc.upsertCatalogVariant({
      tenantId: 't1',
      connectionId: 'c-woo',
      input: {
        externalProductId: '2',
        externalVariantId: '22',
        productTitle: 'Huile',
        variantTitle: '150 ml',
        sku: 'SKU-1',
        price: 10,
      },
      db: db as never,
    })

    expect(a.variant.id).toBe('v1')
    expect(b.variant.id).toBe('v1')
    expect(db.product.create).not.toHaveBeenCalled()
    expect(productMapping.upsert).toHaveBeenCalledTimes(2)
  })
})
