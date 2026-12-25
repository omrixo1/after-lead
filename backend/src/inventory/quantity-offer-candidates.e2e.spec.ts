process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { OrderStatus, PrismaClient, StockLayerSourceType, StockSourceMode } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { ProductsService } from './products.service'
import { QuantityOfferCandidatesService } from './quantity-offer-candidates.service'
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

type Ctx = { tenantId: string; warehouseId: string; locationId: string }

/**
 * "Offres de quantité" review page, end to end on the local test DB: candidates from the SKU rules,
 * confirm = convert + merge stock into the base (history entry), ignore is remembered, nothing is silent.
 */
describe('Quantity offer candidates (SKU rules) — review, confirm, ignore', () => {
  let app: INestApplication
  let svc: QuantityOfferCandidatesService
  const ctxs: Ctx[] = []
  let main: Ctx
  let skuSeq = 0

  async function makeCtx(tag: string, channel = false): Promise<Ctx> {
    const tenantId = (await prisma.tenant.create({ data: { name: `QC ${tag} ${stamp}`, slug: `qc-${tag}-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({
      data: { tenantId, wmsEnabled: true, ...(channel ? { stockSourceMode: StockSourceMode.CHANNEL } : {}) },
    })
    const warehouseId = (await prisma.warehouse.create({ data: { tenantId, name: `Entrepôt ${tag}`, code: `QC${tag}-${stamp}`, isDefault: true } })).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    const locationId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)
    const ctx = { tenantId, warehouseId, locationId }
    ctxs.push(ctx)
    return ctx
  }

  async function variant(c: Ctx, productId: string, v: { title: string; sku: string | null; price: number; onHand: number }) {
    skuSeq += 1
    const row = await prisma.variant.create({
      data: { tenantId: c.tenantId, productId, title: v.title, sku: v.sku, price: v.price, barcode: `QC${stamp}${skuSeq}` },
    })
    if (v.onHand > 0) {
      await prisma.inventoryLevel.create({
        data: { variantId: row.id, warehouseId: c.warehouseId, locationId: c.locationId, onHand: v.onHand, reserved: 0 },
      })
      await prisma.stockLayer.create({
        data: {
          tenantId: c.tenantId,
          variantId: row.id,
          warehouseId: c.warehouseId,
          locationId: c.locationId,
          receivedAt: new Date('2026-10-01T08:00:00Z'),
          sourceType: StockLayerSourceType.MIGRATION,
          qtyReceived: v.onHand,
          qtyRemaining: v.onHand,
        },
      })
    }
    return row.id
  }
  const product = async (c: Ctx, title: string) => (await prisma.product.create({ data: { tenantId: c.tenantId, title } })).id

  const onHand = async (c: Ctx, variantId: string) =>
    (await prisma.inventoryLevel.findMany({ where: { variantId, warehouseId: c.warehouseId } })).reduce((n, r) => n + r.onHand, 0)
  const flags = (variantId: string) =>
    prisma.variant.findUniqueOrThrow({
      where: { id: variantId },
      select: { isBundle: true, isQuantityOffer: true, bundleComponents: { select: { componentVariantId: true, qty: true } } },
    })

  // Fixtures of the main tenant.
  const ids = {} as Record<string, string>

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()
    svc = app.get(QuantityOfferCandidatesService)
    main = await makeCtx('main')

    // 1. SKU suffix, same product.
    ids.cremeP = await product(main, 'Crème visage')
    ids.creme1 = await variant(main, ids.cremeP, { title: '1 pièce', sku: 'CRM', price: 29, onHand: 10 })
    ids.creme2 = await variant(main, ids.cremeP, { title: '2 pièces', sku: 'CRM-x2', price: 55, onHand: 4 })

    // 2. SKU suffix, base in ANOTHER product.
    ids.savonP = await product(main, 'Savon')
    ids.savon1 = await variant(main, ids.savonP, { title: 'Défaut', sku: 'SAV', price: 10, onHand: 6 })
    ids.savon3P = await product(main, 'Savon pack ×3')
    ids.savon3 = await variant(main, ids.savon3P, { title: 'Pack', sku: 'SAV-X3', price: 28, onHand: 2 })

    // 3. Same SKU (case-insensitive) in one product, N from the names.
    ids.huileP = await product(main, 'Huile argan')
    ids.huile1 = await variant(main, ids.huileP, { title: '1 pièce', sku: 'HUI', price: 40, onHand: 5 })
    ids.huile2 = await variant(main, ids.huileP, { title: '2+1', sku: 'hui', price: 100, onHand: 1 })

    // 4. Same SKU, no number in the name, price ratio outside 0.6N–1.05N → not a candidate: a SKU conflict.
    ids.theP = await product(main, 'Thé vert')
    ids.the1 = await variant(main, ids.theP, { title: 'Sachet', sku: 'THE', price: 20, onHand: 8 })
    ids.the2 = await variant(main, ids.theP, { title: 'Sachet offre', sku: 'the', price: 43, onHand: 0 })

    // 5. Not a candidate: size options with their own SKUs.
    ids.tshirtP = await product(main, 'T-shirt')
    for (const s of ['S', 'M', 'L']) await variant(main, ids.tshirtP, { title: s, sku: `TS-${s}`, price: 20, onHand: 3 })
  })

  afterAll(async () => {
    for (const c of ctxs) {
      const t = c.tenantId
      await prisma.quantityOfferIgnore.deleteMany({ where: { tenantId: t } })
      await prisma.order.deleteMany({ where: { tenantId: t } })
      await prisma.inventoryMovement.deleteMany({ where: { tenantId: t } })
      await prisma.stockLayer.deleteMany({ where: { tenantId: t } })
      await prisma.inventoryLevel.deleteMany({ where: { warehouseId: c.warehouseId } })
      await prisma.warehouseLocation.deleteMany({ where: { tenantId: t } })
      await prisma.warehouseZone.deleteMany({ where: { tenantId: t } })
      await prisma.warehouse.deleteMany({ where: { tenantId: t } })
      await prisma.bundleComponent.deleteMany({ where: { bundleVariant: { tenantId: t } } })
      // Offers auto-create their "Pack ×N" bag models.
      await prisma.wmsPackTemplate.deleteMany({ where: { tenantId: t } })
      await prisma.variant.deleteMany({ where: { tenantId: t } })
      await prisma.product.deleteMany({ where: { tenantId: t } })
      await prisma.tenantInventorySettings.deleteMany({ where: { tenantId: t } })
      await prisma.tenant.deleteMany({ where: { id: t } })
    }
    await app.close()
    await prisma.$disconnect()
  })

  it('lists candidates with source, pre-filled base, N, units to merge — and nothing is converted by listing', async () => {
    const res = await svc.list(main.tenantId)
    const byProduct = new Map(res.items.map((r) => [r.productId, r]))
    expect([...byProduct.keys()].sort()).toEqual([ids.cremeP, ids.savon3P, ids.huileP].sort())
    expect(byProduct.has(ids.tshirtP)).toBe(false)
    // The tea (price off) is never proposed as an offer: it is reported as a SKU conflict, nothing merged.
    expect(byProduct.has(ids.theP)).toBe(false)
    const { conflicts } = await svc.analyse(main.tenantId)
    expect(conflicts).toEqual([{ key: 'the', kind: 'inconsistent', variantIds: expect.arrayContaining([ids.the1, ids.the2]) }])

    expect(byProduct.get(ids.cremeP)!.items[0]).toMatchObject({
      variantId: ids.creme2, baseVariantId: ids.creme1, n: 2, source: 'sku-suffix', status: 'ready', offerUnits: 4, blocked: false,
    })
    expect(byProduct.get(ids.savon3P)!.items[0]).toMatchObject({
      variantId: ids.savon3, baseVariantId: ids.savon1, baseProductId: ids.savonP, baseProductTitle: 'Savon', n: 3, source: 'sku-suffix',
    })
    expect(byProduct.get(ids.huileP)!.items[0]).toMatchObject({ variantId: ids.huile2, baseVariantId: ids.huile1, n: 3, source: 'sku-name', status: 'ready' })
    expect(res).toMatchObject({ ready: 3, review: 0, ignored: 0 })
    const counted = await svc.count(main.tenantId)
    expect(counted).toMatchObject({ total: 3, ready: 3, review: 0, ignored: 0, existing: 0 })
    // Drives the "no empty tabs" rule and the product-page link: products with a detected candidate.
    expect([...counted.productIds].sort()).toEqual(res.items.map((p) => p.productId).sort())

    // The base can be changed in the same product; a base in another product is offered too.
    expect(byProduct.get(ids.cremeP)!.baseOptions.map((o) => o.id)).toEqual([ids.creme1])
    expect(byProduct.get(ids.savon3P)!.baseOptions.map((o) => o.id)).toEqual([ids.savon1])

    expect((await flags(ids.creme2)).isQuantityOffer).toBe(false)
    expect(await onHand(main, ids.creme1)).toBe(10)
  })

  it('ignore is remembered (per variant) until reset', async () => {
    await svc.ignore(main.tenantId, [ids.huile2])
    let res = await svc.list(main.tenantId)
    expect(res.items.some((r) => r.productId === ids.huileP)).toBe(false)
    expect(res.ignored).toBe(1)
    // An ignored offer still shares its SKU with its base: it is now reported as a SKU conflict.
    expect((await svc.analyse(main.tenantId)).conflicts.map((c) => c.key).sort()).toEqual(['hui', 'the'])
    // Ignoring twice is harmless; running the detection again never brings it back.
    await svc.ignore(main.tenantId, [ids.huile2])
    res = await svc.list(main.tenantId)
    expect(res).toMatchObject({ ready: 2, review: 0, ignored: 1 })
    expect((await svc.resetIgnored(main.tenantId)).restored).toBe(1)
    expect((await svc.list(main.tenantId)).ready).toBe(3)
    expect((await svc.analyse(main.tenantId)).conflicts.map((c) => c.key)).toEqual(['the'])
  })

  it('confirm converts, merges the offer stock into the base with a history entry, and leaves unconfirmed rows alone', async () => {
    const res = await svc.confirm(main.tenantId, null, [
      { productId: ids.cremeP, offers: [{ variantId: ids.creme2, baseVariantId: ids.creme1, n: 2 }] },
    ])
    expect(res.failed).toEqual([])
    expect(res.converted).toEqual([{ productId: ids.cremeP, offers: 1, mergedUnits: 8 }])
    expect(await flags(ids.creme2)).toMatchObject({ isBundle: true, isQuantityOffer: true, bundleComponents: [{ componentVariantId: ids.creme1, qty: 2 }] })
    expect(await onHand(main, ids.creme1)).toBe(18) // 10 + 4 × 2
    expect(await onHand(main, ids.creme2)).toBe(0)
    const moves = await prisma.inventoryMovement.findMany({ where: { tenantId: main.tenantId, variantId: ids.creme1 } })
    expect(moves.some((m) => m.reasonCode === 'quantityOfferMerge' && m.reason?.includes('×2'))).toBe(true)

    // Not confirmed → still a normal product, still a candidate.
    expect((await flags(ids.huile2)).isQuantityOffer).toBe(false)
    const left = await svc.list(main.tenantId)
    expect(left.items.some((r) => r.productId === ids.cremeP)).toBe(false)
    expect(left.items.some((r) => r.productId === ids.huileP)).toBe(true)
  })

  it('the base can live in another product: stock merged there, the offer product shows « Offre ×N de <produit> », no stock', async () => {
    const res = await svc.confirm(main.tenantId, null, [
      { productId: ids.savon3P, offers: [{ variantId: ids.savon3, baseVariantId: ids.savon1, n: 3 }] },
    ])
    expect(res.failed).toEqual([])
    expect(await onHand(main, ids.savon1)).toBe(12) // 6 + 2 × 3
    const detail = (await app.get(ProductsService).getOne(main.tenantId, ids.savon3P)) as { variants: Array<{ id: string; available: number | null; offer?: { baseVariantId: string; baseProductId: string } | null }> }
    const offer = detail.variants.find((v) => v.id === ids.savon3)!
    expect(offer.offer?.baseVariantId).toBe(ids.savon1)
    expect(offer.available).toBeNull() // offers show no stock (floor(12 / 3) stays internal)
    expect(offer.offer?.baseProductId).not.toBe(ids.savon3P) // points at the base product, which lives elsewhere
  })

  it('the merchant can change N before confirming', async () => {
    const res = await svc.confirm(main.tenantId, null, [
      { productId: ids.huileP, offers: [{ variantId: ids.huile2, baseVariantId: ids.huile1, n: 4 }] },
    ])
    expect(res.converted[0]).toMatchObject({ mergedUnits: 4 }) // 1 unit × 4
    expect((await flags(ids.huile2)).bundleComponents).toEqual([{ componentVariantId: ids.huile1, qty: 4 }])
    expect(await onHand(main, ids.huile1)).toBe(9)
  })

  it('open orders: the row fails (kept as a normal product) while the others still go through', async () => {
    const c = await makeCtx('orders')
    const p1 = await product(c, 'Café')
    const base = await variant(c, p1, { title: '1', sku: 'CAF', price: 10, onHand: 5 })
    const two = await variant(c, p1, { title: '2', sku: 'CAF-x2', price: 19, onHand: 0 })
    const p2 = await product(c, 'Miel')
    const mBase = await variant(c, p2, { title: '1', sku: 'MIE', price: 10, onHand: 5 })
    const mTwo = await variant(c, p2, { title: '2', sku: 'MIE-x2', price: 19, onHand: 0 })
    await prisma.order.create({
      data: {
        tenantId: c.tenantId, warehouseId: c.warehouseId, source: 'manual', externalId: `qc-${stamp}`, externalNumber: '#QC1',
        status: OrderStatus.CONFIRMED, currency: 'TND', total: 26, shippingFee: 7, isCod: true, customerName: 'Client QC',
        customerPhone: '+21690111222', shippingCity: 'La Marsa', shippingAddress: '1 rue QC', shippingGov: 'Tunis',
        lines: [{ variantId: two, quantity: 1, title: '2', unitPrice: 19 }],
      },
    })
    const listed = await svc.list(c.tenantId)
    expect(listed.items.find((r) => r.productId === p1)!.items[0]!.blocked).toBe(true)
    expect(listed.items.find((r) => r.productId === p2)!.items[0]!.blocked).toBe(false)

    const res = await svc.confirm(c.tenantId, null, [
      { productId: p1, offers: [{ variantId: two, baseVariantId: base, n: 2 }] },
      { productId: p2, offers: [{ variantId: mTwo, baseVariantId: mBase, n: 2 }] },
    ])
    expect(res.failed).toHaveLength(1)
    expect(res.failed[0]).toMatchObject({ productId: p1, productTitle: 'Café', reasonCode: 'inventory.offerOpenOrders' })
    expect(res.converted.map((r) => r.productId)).toEqual([p2])
    expect((await flags(two)).isQuantityOffer).toBe(false)
    expect((await flags(mTwo)).isQuantityOffer).toBe(true)
  })

  it('Shopify as the stock master: converted without moving stock', async () => {
    const c = await makeCtx('chan', true)
    const p = await product(c, 'Sel')
    const base = await variant(c, p, { title: '1', sku: 'SEL', price: 10, onHand: 5 })
    const two = await variant(c, p, { title: '2', sku: 'SEL-x2', price: 19, onHand: 3 })
    const res = await svc.confirm(c.tenantId, null, [{ productId: p, offers: [{ variantId: two, baseVariantId: base, n: 2 }] }])
    expect(res.mergeSkipped).toBe(true)
    expect(res.converted[0]).toMatchObject({ mergedUnits: 0 })
    expect(await onHand(c, base)).toBe(5)
    expect((await flags(two)).isQuantityOffer).toBe(true)
  })

  it('rejects an empty or invalid request, and cannot touch another tenant', async () => {
    await expect(svc.confirm(main.tenantId, null, [])).rejects.toThrow()
    await expect(svc.ignore(main.tenantId, [])).rejects.toThrow()
    const other = await makeCtx('other')
    const res = await svc.confirm(other.tenantId, null, [
      { productId: ids.theP, offers: [{ variantId: ids.the2, baseVariantId: ids.the1, n: 2 }] },
    ])
    expect(res.converted).toEqual([])
    expect(res.failed).toHaveLength(1)
    expect((await flags(ids.the2)).isQuantityOffer).toBe(false)
    expect((await svc.ignore(other.tenantId, [ids.the2])).ignored).toBe(0)
  })
})
