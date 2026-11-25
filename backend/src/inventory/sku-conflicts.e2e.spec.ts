process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { AppRegistry } from '../apps/core/app-registry'
import { TurnstileService } from '../auth/turnstile.service'
import { seedTenantDefaults } from '../tenant/tenant-seed'
import { CatalogSyncService } from './catalog-sync.service'
import { ProductCatalogWriteService } from './product-catalog-write.service'
import { ProductsService } from './products.service'
import { QuantityOfferCandidatesService } from './quantity-offer-candidates.service'
import { SkuConflictsService } from './sku-conflicts.service'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/**
 * « Conflits SKU »: the Shopify sync maps every channel variant by its own variant id (the SKU is only a hint),
 * duplicates that are not a consistent quantity offer are reported — never merged — and stockable SKUs are unique.
 */
describe('SKU conflicts (no merge by SKU)', () => {
  let app: INestApplication
  let tenantId = ''
  let warehouseId = ''
  let connectionId = ''
  let catalog: CatalogSyncService
  let candidates: QuantityOfferCandidatesService
  let conflicts: SkuConflictsService
  let products: ProductsService

  const sync = (v: {
    product: string
    productTitle: string
    variant: string
    title: string
    price: number
    sku: string
  }) =>
    catalog.upsertCatalogVariant({
      tenantId,
      connectionId,
      input: {
        externalProductId: `gid://shopify/Product/${v.product}`,
        externalVariantId: `gid://shopify/ProductVariant/${v.variant}`,
        productTitle: v.productTitle,
        variantTitle: v.title,
        sku: v.sku,
        price: v.price,
        inventoryItemId: `inv-${v.variant}`,
      },
    })

  const erpOf = async (variant: string) =>
    (await prisma.productMapping.findFirstOrThrow({ where: { connectionId, externalVariantId: variant } })).variantId!

  async function stockUp(variantId: string, onHand: number) {
    const wh = await prisma.warehouse.findUniqueOrThrow({ where: { id: warehouseId } })
    const zone = await prisma.warehouseZone.upsert({
      where: { warehouseId_type: { warehouseId, type: 'STORAGE' } },
      create: { tenantId, warehouseId, type: 'STORAGE', name: 'Stockage', sortOrder: 20 },
      update: {},
    })
    const loc = await prisma.warehouseLocation.upsert({
      where: { warehouseId_code: { warehouseId, code: 'STOCK-GENERAL' } },
      create: { tenantId: wh.tenantId, warehouseId, zoneId: zone.id, code: 'STOCK-GENERAL', isDefault: true, pickable: true },
      update: {},
    })
    await prisma.$transaction([
      prisma.inventoryLevel.create({ data: { variantId, warehouseId, locationId: loc.id, onHand } }),
      prisma.stockLayer.create({
        data: {
          tenantId,
          variantId,
          warehouseId,
          locationId: loc.id,
          receivedAt: new Date(),
          sourceType: 'MIGRATION',
          qtyReceived: onHand,
          qtyRemaining: onHand,
        },
      }),
    ])
  }

  const onHandOf = async (variantId: string) =>
    (await prisma.inventoryLevel.findFirst({ where: { variantId } }))?.onHand ?? 0

  const conflictFor = async (sku: string) => (await conflicts.list(tenantId)).rows.find((r) => r.key === sku.toLowerCase())

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()
    catalog = app.get(CatalogSyncService)
    candidates = app.get(QuantityOfferCandidatesService)
    conflicts = app.get(SkuConflictsService)
    products = app.get(ProductsService)

    tenantId = (await prisma.tenant.create({ data: { name: `SKC ${stamp}`, slug: `skc-${stamp}` } })).id
    warehouseId = (await prisma.warehouse.create({ data: { tenantId, name: 'Principal', isDefault: true, priority: 1 } })).id
    await seedTenantDefaults(prisma as never, tenantId)
    connectionId = (
      await prisma.appConnection.create({
        data: {
          tenantId,
          provider: 'shopify',
          name: 'Boutique',
          externalAccountId: `skc-${stamp}.myshopify.com`,
          credentialsEnc: 'x',
          settings: { grantedScopes: ['write_inventory'] },
        },
      })
    ).id
  })

  afterAll(async () => {
    await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
    await prisma.stockLayer.deleteMany({ where: { tenantId } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouse: { tenantId } } })
    await prisma.productMapping.deleteMany({ where: { connection: { tenantId } } })
    await prisma.brandListing?.deleteMany({ where: { tenantId } }).catch(() => undefined)
    await prisma.channelProduct.deleteMany({ where: { connection: { tenantId } } })
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
    await prisma.bundleComponent.deleteMany({ where: { bundleVariant: { tenantId } } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.stockRule.deleteMany({ where: { tenantId } })
    await prisma.orderStage.deleteMany({ where: { tenantId } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId } })
    await prisma.appConnection.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app?.close()
    await prisma.$disconnect()
  })

  it('same SKU across 2 Shopify products → conflict, no merge, each keeps its own stock', async () => {
    await sync({ product: '1', productTitle: 'Savon lavande', variant: '11', title: 'Default Title', price: 10, sku: 'SAV' })
    await sync({ product: '2', productTitle: 'Savon rose', variant: '21', title: 'Default Title', price: 10, sku: 'SAV' })
    const a = await erpOf('11')
    const b = await erpOf('21')
    expect(a).not.toBe(b)
    expect(await prisma.variant.count({ where: { tenantId, sku: 'SAV' } })).toBe(2)
    await stockUp(a, 7)
    await stockUp(b, 3)
    // A later sync changes nothing: still two items, still their own stock.
    await sync({ product: '2', productTitle: 'Savon rose', variant: '21', title: 'Default Title', price: 10, sku: 'SAV' })
    expect(await onHandOf(a)).toBe(7)
    expect(await onHandOf(b)).toBe(3)

    const row = await conflictFor('SAV')
    expect(row).toMatchObject({ kind: 'cross-product' })
    expect(row!.variants.map((v) => [v.productTitle, v.onHand, v.price]).sort()).toEqual([
      ['Savon lavande', 7, 10],
      ['Savon rose', 3, 10],
    ])
    expect(row!.variants[0]!.channels[0]).toMatchObject({ connectionName: 'Boutique', provider: 'shopify' })
    // No quantity-offer candidate is proposed for it.
    const list = await candidates.list(tenantId)
    expect(list.items.flatMap((r) => r.items.map((i) => i.sku))).not.toContain('SAV')
  })

  it('same SKU + "2 pièces" inside one product → candidate, not a conflict', async () => {
    await sync({ product: '3', productTitle: 'Crème', variant: '31', title: '1 pièce', price: 29, sku: 'CRM' })
    await sync({ product: '3', productTitle: 'Crème', variant: '32', title: '2 pièces', price: 55, sku: 'CRM' })
    expect(await erpOf('31')).not.toBe(await erpOf('32'))
    expect(await conflictFor('CRM')).toBeUndefined()
    const list = await candidates.list(tenantId)
    const row = list.items.find((r) => r.productTitle === 'Crème')!
    expect(row.items).toHaveLength(1)
    expect(row.items[0]).toMatchObject({ n: 2, variantTitle: '2 pièces', baseTitle: '1 pièce' })
  })

  it('size options sharing a SKU inside one product → conflict, no candidate', async () => {
    await sync({ product: '4', productTitle: 'T-shirt', variant: '41', title: 'S', price: 20, sku: 'TEE' })
    await sync({ product: '4', productTitle: 'T-shirt', variant: '42', title: 'M', price: 20, sku: 'TEE' })
    await sync({ product: '4', productTitle: 'T-shirt', variant: '43', title: 'L', price: 40, sku: 'TEE' })
    const row = await conflictFor('TEE')
    expect(row).toMatchObject({ kind: 'inconsistent' })
    expect(row!.variants).toHaveLength(3)
    const list = await candidates.list(tenantId)
    expect(list.items.find((r) => r.productTitle === 'T-shirt')).toBeUndefined()
    expect((await conflicts.count(tenantId)).total).toBeGreaterThanOrEqual(2)
  })

  it('editing a stockable SKU to one that exists is refused with the owning product', async () => {
    const savonRose = await erpOf('21')
    await expect(products.patchVariant(tenantId, savonRose, { sku: 'crm' }, MembershipRole.OWNER)).rejects.toThrow(
      /déjà utilisé par Crème/,
    )
    // Unchanged SKU on an item that already shares it is not blocked by its twin only when the value is unique.
    const ok = await products.patchVariant(tenantId, savonRose, { sku: 'SAV-ROSE' }, MembershipRole.OWNER)
    expect(ok.sku).toBe('SAV-ROSE')
    // The conflict is over: only one item keeps « SAV ».
    expect(await conflictFor('SAV')).toBeUndefined()
  })

  it('simultaneous saves of the same SKU: exactly one wins (advisory lock, check + write in one transaction)', async () => {
    const variantIds: string[] = []
    for (let i = 0; i < 8; i++) {
      const p = await prisma.product.create({ data: { tenantId, title: `Race ${i}` } })
      variantIds.push((await prisma.variant.create({ data: { tenantId, productId: p.id, title: '', sku: `RACE-OLD-${i}` } })).id)
    }
    const edits = await Promise.allSettled(
      variantIds.map((id, i) => products.patchVariant(tenantId, id, { sku: i % 2 ? 'RACE' : 'race' }, MembershipRole.OWNER)),
    )
    expect(edits.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    for (const r of edits) {
      if (r.status === 'rejected') expect(String(r.reason?.message ?? r.reason)).toMatch(/déjà utilisé par Race/)
    }
    expect(await prisma.variant.count({ where: { tenantId, sku: { equals: 'race', mode: 'insensitive' } } })).toBe(1)

    // Same for simultaneous creations of a new product.
    const writer = app.get(ProductCatalogWriteService)
    const creates = await Promise.allSettled(
      [0, 1, 2, 3, 4, 5].map((i) =>
        writer.createProduct(tenantId, 'u1', { title: `Neuf ${i}`, variants: [{ sku: i % 2 ? 'NEW-1' : 'new-1', price: 5 }] }),
      ),
    )
    expect(creates.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(await prisma.variant.count({ where: { tenantId, sku: { equals: 'new-1', mode: 'insensitive' } } })).toBe(1)
  })

  it('« Articles différents »: unique SKUs, ERP only; a later sync keeps the fixed SKU', async () => {
    const [s, m, l] = await Promise.all(['41', '42', '43'].map(erpOf))
    // A SKU already used elsewhere is refused.
    await expect(conflicts.resolveDifferent(tenantId, { items: [{ variantId: m!, sku: 'CRM' }] })).rejects.toThrow(
      /déjà utilisé par Crème/,
    )
    // Two renamed variants cannot share a new SKU.
    await expect(
      conflicts.resolveDifferent(tenantId, { items: [{ variantId: m!, sku: 'X' }, { variantId: l!, sku: 'x' }] }),
    ).rejects.toThrow(/déjà utilisé/)
    const res = await conflicts.resolveDifferent(tenantId, {
      items: [
        { variantId: m!, sku: 'TEE-M' },
        { variantId: l!, sku: 'TEE-L' },
      ],
    })
    expect(res).toEqual({ updated: 2, pushed: 0, pushFailed: [] })
    expect(await conflictFor('TEE')).toBeUndefined()
    expect((await prisma.variant.findUniqueOrThrow({ where: { id: s! } })).sku).toBe('TEE')
    expect((await prisma.variant.findUniqueOrThrow({ where: { id: m! } })).sku).toBe('TEE-M')
    // Shopify still sends the duplicate SKU: the sync must not undo the merchant's fix, nor recreate the conflict.
    await sync({ product: '4', productTitle: 'T-shirt', variant: '42', title: 'M', price: 20, sku: 'TEE' })
    expect((await prisma.variant.findUniqueOrThrow({ where: { id: m! } })).sku).toBe('TEE-M')
    expect(await conflictFor('TEE')).toBeUndefined()
    // …but a SKU the channel really changes is applied.
    await sync({ product: '4', productTitle: 'T-shirt', variant: '42', title: 'M', price: 20, sku: 'TEE-MED' })
    expect((await prisma.variant.findUniqueOrThrow({ where: { id: m! } })).sku).toBe('TEE-MED')
  })

  it('« Articles différents » can push the new SKU to Shopify; failures are reported, the ERP SKU still changes', async () => {
    await sync({ product: '5', productTitle: 'Huile A', variant: '51', title: 'Default Title', price: 12, sku: 'HUI' })
    await sync({ product: '6', productTitle: 'Huile B', variant: '61', title: 'Default Title', price: 12, sku: 'HUI' })
    const [a, b] = await Promise.all(['51', '61'].map(erpOf))
    const writeVariantSku = jest.fn(async (_c: unknown, args: { inventoryItemId: string; sku: string }) => {
      if (args.inventoryItemId === 'inv-61') throw new Error('Shopify refused')
    })
    const registry = app.get(AppRegistry)
    const spy = jest.spyOn(registry, 'tryGet').mockReturnValue({ writeVariantSku } as never)
    try {
      const res = await conflicts.resolveDifferent(tenantId, {
        items: [
          { variantId: a!, sku: 'HUI-A' },
          { variantId: b!, sku: 'HUI-B' },
        ],
        pushToChannel: true,
      })
      expect(res.updated).toBe(2)
      expect(res.pushed).toBe(1)
      expect(res.pushFailed).toEqual([{ variantId: b, connectionName: 'Boutique', message: 'Shopify refused' }])
      expect(writeVariantSku).toHaveBeenCalledWith(expect.anything(), { inventoryItemId: 'inv-51', sku: 'HUI-A' })
    } finally {
      spy.mockRestore()
    }
    expect((await prisma.variant.findUniqueOrThrow({ where: { id: b! } })).sku).toBe('HUI-B')
    const m = await prisma.productMapping.findFirstOrThrow({ where: { connectionId, externalVariantId: '51' } })
    expect(m).toMatchObject({ sku: 'HUI-A', externalSku: 'HUI-A' })
    const failed = await prisma.productMapping.findFirstOrThrow({ where: { connectionId, externalVariantId: '61' } })
    expect(failed).toMatchObject({ sku: 'HUI-B', externalSku: 'HUI' }) // channel still has the old SKU
  })

  it('« Même article »: the other variant becomes base × N (stock merged), the conflict disappears; offers may share the SKU', async () => {
    await sync({ product: '7', productTitle: 'Miel A', variant: '71', title: 'Default Title', price: 15, sku: 'MIEL' })
    await sync({ product: '8', productTitle: 'Miel B', variant: '81', title: 'Default Title', price: 30, sku: 'MIEL' })
    const [base, other] = await Promise.all(['71', '81'].map(erpOf))
    await stockUp(base!, 10)
    await stockUp(other!, 4)
    expect(await conflictFor('MIEL')).toBeDefined()
    await expect(
      conflicts.resolveSame(tenantId, null, { offers: [{ variantId: other!, baseVariantId: (await erpOf('11'))!, qty: 2 }] }),
    ).rejects.toThrow() // not the same SKU
    const res = await conflicts.resolveSame(tenantId, null, {
      offers: [{ variantId: other!, baseVariantId: base!, qty: 2 }],
      mergeStock: true,
    })
    expect(res).toEqual({ converted: 1 })
    expect(await conflictFor('MIEL')).toBeUndefined()
    const offer = await prisma.variant.findUniqueOrThrow({ where: { id: other! }, include: { bundleComponents: true } })
    expect(offer).toMatchObject({ isBundle: true, isQuantityOffer: true, sku: 'MIEL' })
    expect(offer.bundleComponents).toEqual([expect.objectContaining({ componentVariantId: base, qty: 2 })])
    // 4 « 2 pièces » → 8 more base units; the offer holds none.
    expect(await onHandOf(base!)).toBe(18)
    expect(await onHandOf(other!)).toBe(0)
    // Offers may keep the base SKU: editing it to the same value is not refused.
    await expect(products.patchVariant(tenantId, other!, { sku: 'MIEL' }, MembershipRole.OWNER)).resolves.toBeDefined()
  })
})
