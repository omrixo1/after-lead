process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { OrderStatus, PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { OrderIngestService } from '../apps/core/order-ingest.service'
import type { NormalizedOrder } from '../apps/core/normalized-order'
import { TurnstileService } from '../auth/turnstile.service'
import { OrderTransitionService } from '../orders/order-transition.service'
import { seedTenantDefaults } from '../tenant/tenant-seed'
import { CatalogSyncService } from './catalog-sync.service'
import { ChannelUnitsService } from './channel-units.service'
import { QuantityOfferCandidatesService } from './quantity-offer-candidates.service'
import { ProductsService } from './products.service'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/**
 * LEGACY collapsed mappings: same-SKU channel variants ("1 pièce" / "2 pièces") mapped to ONE ERP variant (state left
 * by syncs before « Conflits SKU »; the sync no longer creates it). The mapping stores the channel
 * title/price and a multiplier (unitsPerItem): orders are stored in physical units, so reservation, shipping and
 * returns handle the right quantity. Nothing changes until the merchant confirms; no variant is split.
 */
describe('Channel units per item (ProductMapping.unitsPerItem)', () => {
  let app: INestApplication
  let tenantId = ''
  let warehouseId = ''
  let connectionId = ''
  let catalog: CatalogSyncService
  let ingest: OrderIngestService
  let channel: ChannelUnitsService
  let candidates: QuantityOfferCandidatesService
  let transitions: OrderTransitionService
  let seq = 0

  const syncRaw = (v: { productId?: string; variantId: string; title: string; price: number; sku: string; productTitle?: string; stock?: number }) =>
    catalog.upsertCatalogVariant({
      tenantId,
      connectionId,
      input: {
        externalProductId: v.productId ?? 'gid://shopify/Product/100',
        externalVariantId: `gid://shopify/ProductVariant/${v.variantId}`,
        productTitle: v.productTitle ?? 'Crème visage',
        variantTitle: v.title,
        sku: v.sku,
        price: v.price,
        inventoryItemId: `inv-${v.variantId}`,
        channelOnHand: v.stock ?? null,
      },
    })

  /**
   * The sync no longer collapses same-SKU channel variants (see sku-conflicts.e2e.spec.ts); tenants synced before
   * still have such mappings. Rebuild that legacy state: sync under a temporary SKU, then re-point the mapping to
   * the ERP variant that already owns the SKU.
   */
  const sync = async (v: Parameters<typeof syncRaw>[0]) => {
    const known = await prisma.productMapping.findFirst({ where: { connectionId, externalVariantId: v.variantId } })
    const owner = known ? null : await prisma.variant.findFirst({ where: { tenantId, sku: v.sku } })
    if (!owner) return syncRaw(v)
    const res = await syncRaw({ ...v, sku: `${v.sku}~tmp${v.variantId}` })
    await prisma.productMapping.updateMany({
      where: { connectionId, variantId: res.variant!.id },
      data: { variantId: owner.id, externalSku: v.sku, sku: v.sku },
    })
    await prisma.inventoryLevel.deleteMany({ where: { variantId: res.variant!.id } })
    await prisma.brandListing?.deleteMany({ where: { variantId: res.variant!.id } }).catch(() => undefined)
    await prisma.variant.delete({ where: { id: res.variant!.id } })
    return { ...res, variant: owner }
  }

  const mappingOf = (variantId: string) =>
    prisma.productMapping.findFirstOrThrow({ where: { connectionId, externalVariantId: variantId } })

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

  const level = (variantId: string) => prisma.inventoryLevel.findFirstOrThrow({ where: { variantId } })

  function order(lines: Array<{ variantId: string; title?: string; qty: number; price: number; sku: string }>): NormalizedOrder {
    seq += 1
    return {
      externalId: `ext-${stamp}-${seq}`,
      externalNumber: `#${1000 + seq}`,
      createdAt: new Date(),
      currency: 'TND',
      total: lines.reduce((n, l) => n + l.qty * l.price, 0) + 7,
      shippingFee: 7,
      isCod: true,
      customer: { name: 'Cliente Test', phone: '+21622100187' },
      shipping: { city: 'La Marsa', address: 'Centre', governorate: 'Tunis' },
      lines: lines.map((l) => ({
        externalProductId: 'gid://shopify/Product/100',
        externalVariantId: `gid://shopify/ProductVariant/${l.variantId}`,
        sku: l.sku,
        title: 'Crème visage',
        variantTitle: l.title,
        quantity: l.qty,
        unitPrice: l.price,
      })),
      cancelled: false,
    }
  }

  const importOrder = (o: NormalizedOrder) =>
    ingest.upsertFromNormalized({ tenantId, connectionId, source: 'shopify', order: o, preferCreate: true })

  const linesOf = async (orderId: string) =>
    (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).lines as Array<Record<string, unknown>>

  const move = (orderId: string, to: OrderStatus) =>
    transitions.transition(orderId, to, { tenantId, actorUserId: null, source: 'shipping' })

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()
    catalog = app.get(CatalogSyncService)
    ingest = app.get(OrderIngestService)
    channel = app.get(ChannelUnitsService)
    candidates = app.get(QuantityOfferCandidatesService)
    transitions = app.get(OrderTransitionService)

    tenantId = (await prisma.tenant.create({ data: { name: `CU ${stamp}`, slug: `cu-${stamp}` } })).id
    warehouseId = (await prisma.warehouse.create({ data: { tenantId, name: 'Principal', isDefault: true, priority: 1 } })).id
    await seedTenantDefaults(prisma as never, tenantId)
    connectionId = (
      await prisma.appConnection.create({
        data: { tenantId, provider: 'shopify', name: 'Boutique', externalAccountId: `cu-${stamp}.myshopify.com`, credentialsEnc: 'x' },
      })
    ).id
  })

  afterAll(async () => {
    await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
    await prisma.stockLayer.deleteMany({ where: { tenantId } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouse: { tenantId } } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.orderEvent?.deleteMany({ where: { tenantId } }).catch(() => undefined)
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.productMapping.deleteMany({ where: { connection: { tenantId } } })
    await prisma.brandListing?.deleteMany({ where: { tenantId } }).catch(() => undefined)
    await prisma.channelProduct.deleteMany({ where: { connection: { tenantId } } })
    await prisma.variant.updateMany({ where: { tenantId }, data: { packTemplateId: null } })
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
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

  let erpVariantId = ''
  let pendingOrderId = ''

  it('legacy: collapsed mappings keep the channel title and price on each mapping', async () => {
    await sync({ variantId: '1', title: '1 pièce', price: 29, sku: 'CRM' })
    await sync({ variantId: '2', title: '2 pièces', price: 55, sku: 'CRM' })
    await sync({ variantId: '3', title: '3 pièces', price: 80, sku: 'CRM' })
    const [m1, m2, m3] = await Promise.all(['1', '2', '3'].map(mappingOf)) // ids are stored normalised (digits)
    expect([m1, m2, m3].map((m) => m.variantId)).toEqual([m1.variantId, m1.variantId, m1.variantId])
    erpVariantId = m1.variantId!
    expect(await prisma.variant.count({ where: { tenantId, sku: 'CRM' } })).toBe(1)
    expect(m2).toMatchObject({ externalVariantTitle: '2 pièces', unitsPerItem: 1 })
    expect(Number(m2.externalPrice)).toBe(55)
    expect(Number(m3.externalPrice)).toBe(80)
    await stockUp(erpVariantId, 20)
  })

  it('detection reads the channel titles: pre-filled N and base, source = name, nothing changed yet', async () => {
    const res = await channel.list(tenantId)
    expect(res.rows).toHaveLength(1)
    const row = res.rows[0]!
    expect(row).toMatchObject({ variantId: erpVariantId, productTitle: 'Crème visage', sku: 'CRM', status: 'ready' })
    const byTitle = Object.fromEntries(row.items.map((i) => [i.channelTitle, i]))
    expect(Object.keys(byTitle).sort()).toEqual(['2 pièces', '3 pièces'])
    expect(byTitle['2 pièces']).toMatchObject({ n: 2, source: 'sku-name', baseTitle: '1 pièce', basePrice: 29, channelPrice: 55, blocked: false })
    expect(byTitle['3 pièces']).toMatchObject({ n: 3, source: 'sku-name' })
    expect((await mappingOf('2')).unitsPerItem).toBe(1)
    // The ERP-level count of the review page includes channel rows.
    expect((await candidates.count(tenantId)).total).toBeGreaterThanOrEqual(1)
  })

  it('before confirmation an order still behaves as today (1 × "2 pièces" = 1 unit): no silent change', async () => {
    const res = await importOrder(order([{ variantId: '2', title: '2 pièces', qty: 1, price: 55, sku: 'CRM' }]))
    pendingOrderId = res.order.id
    const [line] = await linesOf(pendingOrderId)
    expect(line).toMatchObject({ quantity: 1, unitPrice: 55, variantId: erpVariantId })
    expect(line!.unitsPerItem).toBeUndefined()
  })

  it('an open order that already holds stock blocks the confirmation (reported, mapping untouched)', async () => {
    const res = await importOrder(order([{ variantId: '3', title: '3 pièces', qty: 1, price: 80, sku: 'CRM' }]))
    await move(res.order.id, OrderStatus.CONFIRMED)
    expect((await level(erpVariantId)).reserved).toBe(1)
    const list = await channel.list(tenantId)
    const item3 = list.rows[0]!.items.find((i) => i.channelTitle === '3 pièces')!
    expect(item3.blocked).toBe(true)
    const out = await channel.confirm(tenantId, [{ mappingId: item3.mappingId, n: 3 }])
    expect(out.converted).toEqual([])
    expect(out.failed[0]).toMatchObject({ mappingId: item3.mappingId, reasonCode: 'inventory.unitsOpenOrders' })
    expect((await mappingOf('3')).unitsPerItem).toBe(1)
    // Free the reservation again for the rest of the scenario.
    await move(res.order.id, OrderStatus.CANCELLED)
    expect((await level(erpVariantId)).reserved).toBe(0)
  })

  it('confirm sets the multiplier and rewrites orders that hold no stock yet (En attente) in physical units', async () => {
    const list = await channel.list(tenantId)
    const item2 = list.rows[0]!.items.find((i) => i.channelTitle === '2 pièces')!
    const out = await channel.confirm(tenantId, [{ mappingId: item2.mappingId, n: 2 }])
    expect(out.failed).toEqual([])
    expect(out.converted).toEqual([{ mappingId: item2.mappingId, n: 2, ordersRewritten: 1 }])
    expect((await mappingOf('2')).unitsPerItem).toBe(2)
    // A confirmed multiplier is an offer size: the product gets its « Unité » and ×2 bag formats.
    const variantId = (await mappingOf('2')).variantId!
    const formats = await prisma.wmsPackTemplate.findMany({
      where: { tenantId, active: true, lines: { every: { variantId } } },
      select: { lines: { select: { qty: true } } },
    })
    expect(formats.map((f) => f.lines[0]!.qty).sort()).toEqual([1, 2])

    const [line] = await linesOf(pendingOrderId)
    expect(line).toMatchObject({ quantity: 2, unitPrice: 27.5, unitsPerItem: 2, channelQuantity: 1 })
    // Confirmed rows leave the list; the "3 pièces" row is still proposed.
    const after = await channel.list(tenantId)
    expect(after.rows[0]!.items.map((i) => i.channelTitle)).toEqual(['3 pièces'])
  })

  it('a new order for 3 × "2 pièces" is imported as 6 units; reserve → ship → return all use 6', async () => {
    await prisma.order.update({ where: { id: pendingOrderId }, data: { status: OrderStatus.CANCELLED } })
    const res = await importOrder(order([{ variantId: '2', title: '2 pièces', qty: 3, price: 55, sku: 'CRM' }]))
    const id = res.order.id
    const [line] = await linesOf(id)
    expect(line).toMatchObject({ quantity: 6, unitsPerItem: 2, channelQuantity: 3, variantId: erpVariantId })
    expect(Number(line!.unitPrice) * Number(line!.quantity)).toBeCloseTo(165, 3)

    await move(id, OrderStatus.CONFIRMED)
    expect((await level(erpVariantId)).reserved).toBe(6) // reservation
    await move(id, OrderStatus.PACKING)
    await move(id, OrderStatus.READY_TO_SHIP)
    await move(id, OrderStatus.SHIPPED)
    const shipped = await level(erpVariantId)
    expect(shipped.onHand).toBe(14) // shipping debit: 20 − 6
    expect(shipped.reserved).toBe(0)
    await move(id, OrderStatus.DELIVERY_FAILED)
    await move(id, OrderStatus.RETURN_IN_TRANSIT)
    await transitions.transition(id, OrderStatus.RETURNED, { tenantId, actorUserId: null, source: 'shipping' })
    const back = await level(erpVariantId)
    // Return: the same 6 units come back (to stock or quality control, by rule) — never 3, never 1.
    expect(back.onHand + back.qualityControl + back.damaged - 14).toBe(6)
  })

  it('re-enriching stored orders (catalog sync backfill) never changes their quantities', async () => {
    const id = (await importOrder(order([{ variantId: '2', title: '2 pièces', qty: 2, price: 55, sku: 'CRM' }]))).order.id
    const stored = await linesOf(id)
    expect(stored[0]).toMatchObject({ quantity: 4 })
    // Backfill path: no applyUnitsPerItem flag.
    const again = await catalog.enrichOrderLines({ tenantId, connectionId, lines: stored })
    expect(again[0]).toMatchObject({ quantity: 4, unitsPerItem: 2, channelQuantity: 2 })
    // Even with the flag, an already converted line is left alone.
    const flagged = await catalog.enrichOrderLines({ tenantId, connectionId, lines: stored, applyUnitsPerItem: true })
    expect(flagged[0]).toMatchObject({ quantity: 4 })
    // An old order stored before confirmation keeps its quantity when re-enriched without the flag.
    const old = [{ externalVariantId: 'gid://shopify/ProductVariant/2', sku: 'CRM', title: 'Crème visage', quantity: 1, unitPrice: 55 }]
    const kept = await catalog.enrichOrderLines({ tenantId, connectionId, lines: old })
    expect(kept[0]).toMatchObject({ quantity: 1, unitPrice: 55 })
    expect(kept[0]!.unitsPerItem).toBeUndefined()
  })

  it('a later sync of the multiplied variant does not overwrite the ERP item (price, title, stock)', async () => {
    const before = await prisma.variant.findUniqueOrThrow({ where: { id: erpVariantId } })
    const unitsBefore = (await level(erpVariantId)).onHand
    await sync({ variantId: '2', title: '2 pièces', price: 55, sku: 'CRM', stock: 3 })
    const after = await prisma.variant.findUniqueOrThrow({ where: { id: erpVariantId } })
    expect(Number(after.price)).toBe(Number(before.price))
    expect(after.title).toBe(before.title)
    expect((await level(erpVariantId)).onHand).toBe(unitsBefore)
    // …while the mapping keeps learning the channel's title / price and keeps its multiplier.
    await sync({ variantId: '2', title: '2 pièces (promo)', price: 49, sku: 'CRM' })
    const m = await mappingOf('2')
    expect(m).toMatchObject({ externalVariantTitle: '2 pièces (promo)', unitsPerItem: 2 })
    expect(Number(m.externalPrice)).toBe(49)
  })

  it('no number in the channel names: N comes from the price ratio (0.6N–1.05N); another option (XL) is not a quantity', async () => {
    await sync({ productId: 'gid://shopify/Product/200', productTitle: 'Thé', variantId: '20', title: 'Sachet', price: 20, sku: 'THE' })
    await sync({ productId: 'gid://shopify/Product/200', productTitle: 'Thé', variantId: '21', title: 'Sachet offre', price: 38, sku: 'THE' })
    await sync({ productId: 'gid://shopify/Product/200', productTitle: 'Thé', variantId: '22', title: 'Sachet XL', price: 43, sku: 'THE' })
    const row = (await channel.list(tenantId)).rows.find((r) => r.sku === 'THE')!
    const byTitle = Object.fromEntries(row.items.map((i) => [i.channelTitle, i]))
    expect(byTitle['Sachet offre']).toMatchObject({ n: 2, source: 'sku-price', status: 'ready', ratio: 1.9 })
    // « XL » is another option of the same SKU, not a 2-pack: it is a SKU conflict, never a candidate.
    expect(byTitle['Sachet XL']).toBeUndefined()
    expect(row.status).toBe('ready')
  })

  it('channel variants whose title is not stored yet wait for the next sync (not analysed)', async () => {
    await sync({ productId: 'gid://shopify/Product/300', productTitle: 'Miel', variantId: '30', title: '1 pièce', price: 15, sku: 'MIEL' })
    await sync({ productId: 'gid://shopify/Product/300', productTitle: 'Miel', variantId: '31', title: '2 pièces', price: 28, sku: 'MIEL' })
    await prisma.productMapping.updateMany({
      where: { connectionId, externalVariantId: '31' },
      data: { externalVariantTitle: null },
    })
    const res = await channel.list(tenantId)
    expect(res.rows.find((r) => r.sku === 'MIEL')).toBeUndefined()
    expect(res.awaitingSync).toBeGreaterThanOrEqual(1)
    await sync({ productId: 'gid://shopify/Product/300', productTitle: 'Miel', variantId: '31', title: '2 pièces', price: 28, sku: 'MIEL' })
    expect((await channel.list(tenantId)).rows.find((r) => r.sku === 'MIEL')!.items[0]).toMatchObject({ n: 2, source: 'sku-name' })
  })

  it('"Ignorer" is remembered per channel variant and can be undone; ignored rows are not proposed again', async () => {
    const miel = (await channel.list(tenantId)).rows.find((r) => r.sku === 'MIEL')!
    const mappingId = miel.items[0]!.mappingId
    expect(await channel.ignore(tenantId, [mappingId])).toEqual({ ignored: 1 })
    const after = await channel.list(tenantId)
    expect(after.rows.find((r) => r.sku === 'MIEL')).toBeUndefined()
    expect(after.ignored).toBeGreaterThanOrEqual(1)
    // A later sync does not bring it back.
    await sync({ productId: 'gid://shopify/Product/300', productTitle: 'Miel', variantId: '31', title: '2 pièces', price: 28, sku: 'MIEL' })
    expect((await channel.list(tenantId)).rows.find((r) => r.sku === 'MIEL')).toBeUndefined()
    const reset = await candidates.resetIgnored(tenantId)
    expect(reset.restored).toBeGreaterThanOrEqual(1)
    expect((await channel.list(tenantId)).rows.find((r) => r.sku === 'MIEL')).toBeDefined()
  })

  it('a confirmed multiplier is not changed silently (same N is a no-op, another N is refused)', async () => {
    const m2 = await mappingOf('2')
    const same = await channel.confirm(tenantId, [{ mappingId: m2.id, n: 2 }])
    expect(same.converted).toEqual([{ mappingId: m2.id, n: 2, ordersRewritten: 0 }])
    const other = await channel.confirm(tenantId, [{ mappingId: m2.id, n: 3 }])
    expect(other.converted).toEqual([])
    expect(other.failed[0]).toMatchObject({ reasonCode: 'inventory.unitsAlreadySet' })
    expect((await mappingOf('2')).unitsPerItem).toBe(2)
  })

  it('refuses an invalid multiplier and mappings of another tenant', async () => {
    const miel = (await channel.list(tenantId)).rows.find((r) => r.sku === 'MIEL')!
    const mappingId = miel.items[0]!.mappingId
    const bad = await channel.confirm(tenantId, [{ mappingId, n: 1 }, { mappingId, n: 99 }, { mappingId: 'nope', n: 2 }])
    expect(bad.converted).toEqual([])
    expect(bad.failed).toHaveLength(3)
    const foreign = await channel.confirm('another-tenant', [{ mappingId, n: 2 }])
    expect(foreign.converted).toEqual([])
    expect((await mappingOf('31')).unitsPerItem).toBe(1)
  })

  it('re-linking a mapping to another ERP variant by hand resets its multiplier', async () => {
    const other = await prisma.product.create({ data: { tenantId, title: 'Autre' } })
    const otherVariant = await prisma.variant.create({ data: { tenantId, productId: other.id, title: 'Défaut', sku: 'AUTRE' } })
    const m2 = await mappingOf('2')
    expect(m2.unitsPerItem).toBe(2)
    await app.get(ProductsService).mapToVariant({ tenantId, mappingId: m2.id, variantId: otherVariant.id })
    expect((await mappingOf('2')).unitsPerItem).toBe(1)
  })
})
