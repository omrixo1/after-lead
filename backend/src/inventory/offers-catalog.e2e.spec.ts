process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { OffersService } from './offers.service'
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/** « Tous les produits » of « + Ajouter »: the whole active catalogue, a row per variant, in stock first. */
describe('order picker catalogue', () => {
  let app: INestApplication
  let tenantId = ''
  let warehouseId = ''
  let locationId = ''
  let seq = 0

  async function product(title: string, opts: { status?: 'ACTIVE' | 'ARCHIVED'; sellWithoutStock?: boolean } = {}) {
    return prisma.product.create({
      data: { tenantId, title, status: opts.status ?? 'ACTIVE', sellWithoutStock: opts.sellWithoutStock ?? false },
    })
  }
  async function variant(
    productId: string,
    title: string,
    opts: { onHand?: number; price?: number; requiresShipping?: boolean; isQuantityOffer?: boolean } = {},
  ) {
    seq += 1
    const v = await prisma.variant.create({
      data: {
        tenantId,
        productId,
        title,
        sku: `OC-${seq}-${stamp}`,
        price: opts.price ?? 100,
        requiresShipping: opts.requiresShipping ?? true,
        isQuantityOffer: opts.isQuantityOffer ?? false,
        isBundle: opts.isQuantityOffer ?? false,
      },
    })
    if (opts.onHand != null) {
      await prisma.inventoryLevel.create({ data: { variantId: v.id, warehouseId, locationId, onHand: opts.onHand } })
    }
    return v.id
  }
  const catalog = () => app.get(OffersService).catalogFor(tenantId)

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()
    tenantId = (await prisma.tenant.create({ data: { name: `OC ${stamp}`, slug: `oc-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({ data: { tenantId, reservationMode: 'SHELF' } })
    warehouseId = (
      await prisma.warehouse.create({ data: { tenantId, name: 'Entrepôt OC', code: `OC-${stamp}`, isDefault: true } })
    ).id
    const locations = app.get(WmsLocationService)
    await locations.seedWarehouse(tenantId, warehouseId)
    locationId = await locations.defaultLocationId(tenantId, warehouseId)
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  it('lists every variant of every active product, one row each, hiding nothing for lack of offers', async () => {
    const board = await product('Snowboard Alpha')
    const wax = await product('Ski Wax')
    const small = await variant(board.id, 'Small', { onHand: 3, price: 450 })
    const large = await variant(board.id, 'Large', { onHand: 2, price: 480 })
    const waxVariant = await variant(wax.id, 'Default', { onHand: 40, price: 24.95 })

    const { items, truncated } = await catalog()
    expect(truncated).toBe(false)
    const byId = new Map(items.map((r) => [r.variantId, r]))
    expect(byId.get(small)).toMatchObject({ title: 'Snowboard Alpha', variantTitle: 'Small', price: 450 })
    expect(byId.get(large)).toMatchObject({ title: 'Snowboard Alpha', variantTitle: 'Large', price: 480 })
    expect(byId.get(waxVariant)).toMatchObject({ title: 'Ski Wax', variantTitle: null })
    // Every row carries its offer sizes (the picker shows « 1 unité » at least) and its stock.
    expect(byId.get(small)!.offers?.offers.some((o) => o.units === 1)).toBe(true)
    expect(byId.get(small)!.availability).toMatchObject({ tracked: true, available: 3 })
  })

  it('leaves out archived products, quantity offers and non-shipped (digital) variants', async () => {
    const archived = await product('Vieux produit', { status: 'ARCHIVED' })
    const archivedVariant = await variant(archived.id, 'X', { onHand: 5 })
    const live = await product('Produit mixte')
    const offerVariant = await variant(live.id, '2 pièces', { isQuantityOffer: true })
    const digital = await variant(live.id, 'Carte cadeau', { requiresShipping: false })
    const ids = new Set((await catalog()).items.map((r) => r.variantId))
    expect(ids.has(archivedVariant)).toBe(false)
    expect(ids.has(offerVariant)).toBe(false)
    expect(ids.has(digital)).toBe(false)
  })

  it('in stock first, then out of stock; a product sold without stock is never « out »', async () => {
    const p = await product('Zèbre stock')
    const out = await variant(p.id, 'A out', { onHand: 0 })
    const inStock = await variant(p.id, 'B in', { onHand: 4 })
    const free = await product('Aaa précommande', { sellWithoutStock: true })
    const preorder = await variant(free.id, 'Default', { onHand: 0 })

    const order = (await catalog()).items.map((r) => r.variantId)
    expect(order.indexOf(inStock)).toBeLessThan(order.indexOf(out))
    expect(order.indexOf(preorder)).toBeLessThan(order.indexOf(out))
    const preorderRow = (await catalog()).items.find((r) => r.variantId === preorder)!
    expect(preorderRow.availability).toMatchObject({ tracked: false, available: null })
  })

  it("is scoped to the caller's workspace", async () => {
    const other = await prisma.tenant.create({ data: { name: `OC2 ${stamp}`, slug: `oc2-${stamp}` } })
    const p = await prisma.product.create({ data: { tenantId: other.id, title: 'Chez un autre' } })
    const v = await prisma.variant.create({ data: { tenantId: other.id, productId: p.id, title: 'Default', sku: `OTHER-${stamp}` } })
    expect((await catalog()).items.some((r) => r.variantId === v.id)).toBe(false)
  })
})
