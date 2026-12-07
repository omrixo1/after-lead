import { CatalogSyncService } from './catalog-sync.service'

describe('CatalogSyncService product grouping', () => {
  function makeDb() {
    const products: Array<{ id: string; title: string }> = []
    const variants: Array<{
      id: string
      productId: string
      tenantId: string
      sku: string | null
      title: string
      inventoryTracked?: boolean
    }> = []
    const channelProducts: Array<{
      connectionId: string
      externalProductId: string
      productId: string
    }> = []
    const mappings: Array<{
      id: string
      connectionId: string
      externalProductId: string | null
      externalVariantId: string
      variantId: string | null
    }> = []
    let seq = 0
    const nid = (p: string) => `${p}${++seq}`

    const db = {
      channelProduct: {
        findUnique: jest.fn(
          async ({
            where,
          }: {
            where: { connectionId_externalProductId: { connectionId: string; externalProductId: string } }
          }) => {
            const { connectionId, externalProductId } = where.connectionId_externalProductId
            return (
              channelProducts.find(
                (c) => c.connectionId === connectionId && c.externalProductId === externalProductId,
              ) ?? null
            )
          },
        ),
        create: jest.fn(
          async ({
            data,
          }: {
            data: { connectionId: string; externalProductId: string; productId: string }
          }) => {
            channelProducts.push(data)
            return data
          },
        ),
      },
      productMapping: {
        findUnique: jest.fn(
          async ({
            where,
          }: {
            where: { connectionId_externalVariantId: { connectionId: string; externalVariantId: string } }
          }) => {
            const { connectionId, externalVariantId } = where.connectionId_externalVariantId
            const m = mappings.find(
              (x) => x.connectionId === connectionId && x.externalVariantId === externalVariantId,
            )
            if (!m) return null
            const variant = variants.find((v) => v.id === m.variantId) ?? undefined
            return { ...m, variant }
          },
        ),
        upsert: jest.fn(
          async ({
            where,
            create,
            update,
          }: {
            where: { connectionId_externalVariantId: { connectionId: string; externalVariantId: string } }
            create: (typeof mappings)[0]
            update: Partial<(typeof mappings)[0]>
          }) => {
            const { connectionId, externalVariantId } = where.connectionId_externalVariantId
            const idx = mappings.findIndex(
              (x) => x.connectionId === connectionId && x.externalVariantId === externalVariantId,
            )
            if (idx >= 0) {
              mappings[idx] = { ...mappings[idx], ...update }
              return mappings[idx]
            }
            const row = { ...create, id: nid('m') }
            mappings.push(row)
            return row
          },
        ),
        findFirst: jest.fn(
          async ({ where }: { where: { variantId: string; connectionId: { not: string } } }) =>
            mappings.find(
              (m) => m.variantId === where.variantId && m.connectionId !== where.connectionId.not,
            ) ?? null,
        ),
      },
      variant: {
        findMany: jest.fn(
          async ({
            where,
          }: {
            where: {
              tenantId: string
              mappings: { none: { connectionId: string } }
              OR: Array<{ sku?: { equals: string } }>
            }
          }) => {
            const skus = where.OR.map((c) => c.sku?.equals.toLowerCase()).filter(Boolean)
            return variants.filter(
              (v) =>
                v.tenantId === where.tenantId &&
                skus.includes(v.sku?.toLowerCase()) &&
                !mappings.some((m) => m.variantId === v.id && m.connectionId === where.mappings.none.connectionId),
            )
          },
        ),
        findFirst: jest.fn(
          async ({ where }: { where: { tenantId: string; sku: string } }) => {
            if (!where.sku) return null
            return variants.find((v) => v.tenantId === where.tenantId && v.sku === where.sku) ?? null
          },
        ),
        create: jest.fn(async ({ data }: { data: (typeof variants)[0] }) => {
          const row = { ...data, id: data.id ?? nid('v') }
          variants.push(row)
          return row
        }),
        update: jest.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string }
            data: Partial<(typeof variants)[0]>
          }) => {
            const v = variants.find((x) => x.id === where.id)!
            Object.assign(v, data)
            return v
          },
        ),
      },
      product: {
        create: jest.fn(async ({ data }: { data: { title: string } }) => {
          const row = { id: nid('p'), title: data.title }
          products.push(row)
          return row
        }),
        update: jest.fn(
          async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
            const p = products.find((x) => x.id === where.id)!
            Object.assign(p, data)
            return p
          },
        ),
      },
      inventoryLevel: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        update: jest.fn(),
      },
      inventoryMovement: { create: jest.fn() },
      salesChannel: { findFirst: jest.fn().mockResolvedValue({ boutiqueId: 'b1' }) },
      brandListing: { upsert: jest.fn().mockResolvedValue({}) },
      _products: products,
      _variants: variants,
      _channelProducts: channelProducts,
      _mappings: mappings,
    }

    return db
  }

  it('groupe 5 variantes sous 1 Product via ChannelProduct', async () => {
    const db = makeDb()
    const warehouses = { ensureDefaultWarehouse: jest.fn().mockResolvedValue({ id: 'wh' }) }
    const svc = new CatalogSyncService(db as never, {} as never, warehouses as never, {
      applyChannelOnHandTarget: jest.fn(),
    } as never)

    const titles = ['Dawn', 'Electric', 'Ice', 'Powder', 'Sunset']
    for (const title of titles) {
      await svc.upsertCatalogVariant({
        tenantId: 't1',
        connectionId: 'c1',
        input: {
          externalProductId: '100',
          externalVariantId: `v-${title}`,
          productTitle: 'The Complete Snowboard',
          variantTitle: title,
          sku: null,
          price: 699.95,
        },
        db: db as never,
      })
    }

    expect(db._products).toHaveLength(1)
    expect(db._variants).toHaveLength(5)
    expect(db._channelProducts).toHaveLength(1)
    expect(db._variants.every((v) => v.productId === db._products[0].id)).toBe(true)
    expect(db.product.create).toHaveBeenCalledTimes(1)
  })

  it('re-sync idempotent : pas de nouveau Product ni Variant', async () => {
    const db = makeDb()
    const warehouses = { ensureDefaultWarehouse: jest.fn().mockResolvedValue({ id: 'wh' }) }
    const svc = new CatalogSyncService(db as never, {} as never, warehouses as never, {
      applyChannelOnHandTarget: jest.fn(),
    } as never)

    const input = {
      externalProductId: '200',
      externalVariantId: '9',
      productTitle: 'Ski Wax',
      variantTitle: 'Special',
      sku: null as string | null,
      price: 24.95,
    }

    await svc.upsertCatalogVariant({
      tenantId: 't1',
      connectionId: 'c1',
      input,
      db: db as never,
    })
    await svc.upsertCatalogVariant({
      tenantId: 't1',
      connectionId: 'c1',
      input,
      db: db as never,
    })

    expect(db._products).toHaveLength(1)
    expect(db._variants).toHaveLength(1)
    expect(db.product.create).toHaveBeenCalledTimes(1)
    expect(db.variant.create).toHaveBeenCalledTimes(1)
  })

  it('import stock via ADJUST (pas de silent zero si non demandé)', async () => {
    const db = makeDb()
    const warehouses = { ensureDefaultWarehouse: jest.fn().mockResolvedValue({ id: 'wh' }) }
    const level = { id: 'lvl1', onHand: 5, reserved: 0 }
    db.inventoryLevel.findUnique = jest.fn().mockResolvedValue(level)
    db.inventoryLevel.update = jest.fn()
    const stock = {
      applyChannelOnHandTarget: jest.fn().mockResolvedValue(true),
    }
    const svc = new CatalogSyncService(db as never, {} as never, warehouses as never, stock as never)

    await svc.upsertCatalogVariant({
      tenantId: 't1',
      connectionId: 'c1',
      input: {
        externalProductId: '1',
        externalVariantId: '1',
        productTitle: 'X',
        variantTitle: 'Default',
        sku: null,
        price: 1,
        channelOnHand: 46,
        inventoryTracked: true,
      },
      importChannelStock: true,
      db: db as never,
    })

    expect(stock.applyChannelOnHandTarget).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 't1',
        targetOnHand: 46,
        reason: 'Import canal',
      }),
    )
  })
})
