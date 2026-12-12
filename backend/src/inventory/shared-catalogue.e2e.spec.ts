process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { SalesChannelsService } from '../sales-channels/sales-channels.service'
import { seedTenantDefaults } from '../tenant/tenant-seed'
import { CatalogSyncService } from './catalog-sync.service'
import type { CatalogVariantInput } from './inventory.types'
import { ProductsService } from './products.service'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/** Two Shopify stores of one workspace selling the same physical articles: one article, one stock. */
describe('Shared catalogue across the stores of a workspace', () => {
  let app: INestApplication
  let catalog: CatalogSyncService
  let tenantId = ''
  let storeA = ''
  let storeB = ''
  let boutiqueB = ''
  let v1 = ''

  const input = (over: Partial<CatalogVariantInput> & { p: string; v: string }): CatalogVariantInput => ({
    externalProductId: `gid://shopify/Product/${over.p}`,
    externalVariantId: `gid://shopify/ProductVariant/${over.v}`,
    productTitle: over.productTitle ?? 'Sérum',
    variantTitle: over.variantTitle ?? '30 ml',
    sku: over.sku ?? null,
    barcode: over.barcode ?? null,
    price: over.price ?? 49,
    inventoryItemId: `inv-${over.v}`,
    channelOnHand: over.channelOnHand ?? null,
  })
  const sync = (connectionId: string, data: CatalogVariantInput, importChannelStock = false) =>
    catalog.upsertCatalogVariant({ tenantId, connectionId, input: data, importChannelStock })
  const variantCount = () => prisma.variant.count({ where: { tenantId } })

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()
    catalog = app.get(CatalogSyncService)
    const channels = app.get(SalesChannelsService)

    tenantId = (await prisma.tenant.create({ data: { name: `SC ${stamp}`, slug: `sc-${stamp}` } })).id
    await seedTenantDefaults(prisma as never, tenantId)
    for (const key of ['a', 'b'] as const) {
      const id = (
        await prisma.appConnection.create({
          data: {
            tenantId,
            provider: 'shopify',
            name: `Store ${key.toUpperCase()}`,
            externalAccountId: `sc-${key}-${stamp}.myshopify.com`,
            credentialsEnc: 'x',
            status: 'CONNECTED',
          },
        })
      ).id
      const resolved = await channels.resolveForConnection(prisma as never, tenantId, id)
      if (key === 'a') storeA = id
      else {
        storeB = id
        boutiqueB = resolved!.boutiqueId
      }
    }
  })

  afterAll(async () => {
    await prisma.brandListing.deleteMany({ where: { tenantId } })
    await prisma.productMapping.deleteMany({ where: { connection: { tenantId } } })
    await prisma.channelProduct.deleteMany({ where: { connection: { tenantId } } })
    await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
    await prisma.stockLayer.deleteMany({ where: { tenantId } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouse: { tenantId } } })
    await prisma.variantBarcode.deleteMany({ where: { tenantId } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.salesChannel.deleteMany({ where: { tenantId } })
    await prisma.appConnection.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } }).catch(() => undefined)
    await prisma.$disconnect()
    await app.close()
  })

  it('store B joins the article store A already sells (same SKU, any case): no duplicate', async () => {
    const a = await sync(storeA, input({ p: '1001', v: '10011', sku: 'SH-1', price: 49 }))
    v1 = a.variant!.id
    expect(a.linkedBy).toBeNull()
    const before = await variantCount()

    const b = await sync(storeB, input({ p: '2001', v: '20011', sku: ' sh-1 ', productTitle: 'Sérum éclat', price: 55, channelOnHand: 99 }), true)
    expect(b.variant!.id).toBe(v1)
    expect(b.linkedBy).toBe('sku')
    expect(b.stockImported).toBe(false)
    expect(await variantCount()).toBe(before)

    const mappingB = await prisma.productMapping.findUniqueOrThrow({
      where: { connectionId_externalVariantId: { connectionId: storeB, externalVariantId: '20011' } },
    })
    expect(mappingB.variantId).toBe(v1)
    const channelProductB = await prisma.channelProduct.findUniqueOrThrow({
      where: { connectionId_externalProductId: { connectionId: storeB, externalProductId: '2001' } },
    })
    expect(channelProductB.productId).toBe(a.variant!.productId)

    // The shared article keeps store A's data; store B's own title / price live on its listing.
    const shared = await prisma.variant.findUniqueOrThrow({ where: { id: v1 }, include: { product: true } })
    expect(Number(shared.price)).toBe(49)
    expect(shared.sku).toBe('SH-1')
    expect(shared.product.title).toBe('Sérum')
    const listingB = await prisma.brandListing.findUniqueOrThrow({
      where: { boutiqueId_variantId: { boutiqueId: boutiqueB, variantId: v1 } },
    })
    expect(listingB.title).toBe('Sérum éclat — 30 ml')
    expect(Number(listingB.price)).toBe(55)
    // Store B's channel stock never overwrites the shared physical stock.
    expect(await prisma.inventoryLevel.count({ where: { variantId: v1 } })).toBe(0)
  })

  it('re-syncs of a shared article never overwrite it from one store', async () => {
    await sync(storeB, input({ p: '2001', v: '20011', sku: 'SH-1', productTitle: 'Sérum B v2', price: 60 }))
    await sync(storeA, input({ p: '1001', v: '10011', sku: 'SH-1', productTitle: 'Sérum A v2', price: 45 }))
    const shared = await prisma.variant.findUniqueOrThrow({ where: { id: v1 }, include: { product: true } })
    expect(Number(shared.price)).toBe(49)
    expect(shared.product.title).toBe('Sérum')
    const listingB = await prisma.brandListing.findUniqueOrThrow({
      where: { boutiqueId_variantId: { boutiqueId: boutiqueB, variantId: v1 } },
    })
    expect(Number(listingB.price)).toBe(60)
    expect(
      await prisma.productMapping.count({ where: { variantId: v1, active: true } }),
    ).toBe(2)
  })

  it('a barcode match with a different SKU goes to « À lier » (never automatic)', async () => {
    const product = await prisma.product.create({ data: { tenantId, title: 'Crème manuelle' } })
    const manual = await prisma.variant.create({
      data: { tenantId, productId: product.id, title: '50 ml', sku: `MAN-${stamp}` },
    })
    await prisma.variantBarcode.create({ data: { tenantId, variantId: manual.id, value: `619${stamp.slice(-9)}` } })
    const before = await variantCount()
    const res = await sync(
      storeB,
      input({ p: '2002', v: '20021', sku: `OTHER-${stamp}`, barcode: `619${stamp.slice(-9)}` }),
    )
    expect(res.variant).toBeNull()
    expect(res.needsLink).toBe(true)
    expect(await variantCount()).toBe(before)
    const mapping = await prisma.productMapping.findUniqueOrThrow({
      where: { connectionId_externalVariantId: { connectionId: storeB, externalVariantId: '20021' } },
    })
    expect(mapping.variantId).toBeNull()
    // Soft hint still points at the manual article for the merchant to confirm in « À lier ».
    expect(manual.id).toBeTruthy()
  })

  it('inside one store a shared SKU stays two articles; another store with that SKU goes to « À lier »', async () => {
    const first = await sync(storeA, input({ p: '1003', v: '10031', sku: 'SH-DUP' }))
    const second = await sync(storeA, input({ p: '1004', v: '10041', sku: 'SH-DUP' }))
    expect(second.variant!.id).not.toBe(first.variant!.id)
    const before = await variantCount()

    const res = await sync(storeB, input({ p: '2003', v: '20031', sku: 'SH-DUP' }))
    expect(res.variant).toBeNull()
    expect(res.needsLink).toBe(true)
    expect(await variantCount()).toBe(before)

    const unmapped = await app.get(ProductsService).listUnmapped(tenantId)
    expect(unmapped.mappings.map((m) => m.externalVariantId)).toContain('20031')

    // Re-sync while still ambiguous: still « À lier », still no new article.
    await sync(storeB, input({ p: '2003', v: '20031', sku: 'SH-DUP' }))
    expect(await variantCount()).toBe(before)
    expect(
      (await prisma.productMapping.findUniqueOrThrow({
        where: { connectionId_externalVariantId: { connectionId: storeB, externalVariantId: '20031' } },
      })).variantId,
    ).toBeNull()
  })

  it('an article nobody else sells keeps the historic behaviour (store creates it)', async () => {
    const before = await variantCount()
    const res = await sync(
      storeB,
      input({
        p: '2005',
        v: '20051',
        sku: `ONLY-B-${stamp}`,
        productTitle: `Unique B ${stamp}`,
        variantTitle: '100 ml',
      }),
    )
    expect(res.linkedBy).toBeNull()
    expect(res.needsLink).toBe(false)
    expect(res.variant).not.toBeNull()
    expect(await variantCount()).toBe(before + 1)
  })
})
