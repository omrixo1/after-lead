process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { OrderStatus, PrismaClient } from '@prisma/client'
import { resolveOrderDiscount } from '@afterlead/shared'

import { AppModule } from '../app.module'
import { OrderIngestService } from '../apps/core/order-ingest.service'
import { mapShopifyOrder } from '../apps/providers/shopify/shopify-mapper'
import { TurnstileService } from '../auth/turnstile.service'
import { OrderTransitionService } from '../orders/order-transition.service'
import { orderCod } from '../shipping/cod-amount'
import { seedTenantDefaults } from '../tenant/tenant-seed'
import { CatalogSyncService } from './catalog-sync.service'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/**
 * EasySell (COD form) quantity offers: ONE order line = the same variant × quantity N, with the offer discount as a
 * line-level discount allocation. Shopify sends the unit price BEFORE discount and a NET total. We handle it natively:
 * N units reserved / shipped, the discount is the gap between the lines and the amount to collect.
 */
describe('EasySell quantity line (variant × N + line discount)', () => {
  let app: INestApplication
  let tenantId = ''
  let warehouseId = ''
  let connectionId = ''
  let variantId = ''
  let catalog: CatalogSyncService
  let ingest: OrderIngestService
  let transitions: OrderTransitionService

  /** Shopify REST order webhook shaped like the ones EasySell creates: qty 3 × 29 TND, 12 TND offer discount, 7 TND shipping. */
  const easySellPayload = (id: string, overrides: Record<string, unknown> = {}) => ({
    id,
    name: `#ES${id.slice(-4)}`,
    created_at: new Date().toISOString(),
    currency: 'TND',
    email: null,
    financial_status: 'pending',
    gateway: 'Cash on Delivery (COD)',
    payment_gateway_names: ['Cash on Delivery (COD)'],
    total_line_items_price: '87.00',
    total_discounts: '12.00',
    subtotal_price: '75.00',
    total_shipping_price_set: { shop_money: { amount: '7.00', currency_code: 'TND' } },
    shipping_lines: [{ title: 'Livraison', price: '7.00' }],
    total_price: '82.00',
    discount_applications: [
      { type: 'manual', title: 'Offre x3', description: 'Offre x3', value: '12.0', value_type: 'fixed_amount', allocation_method: 'across', target_selection: 'all', target_type: 'line_item' },
    ],
    shipping_address: {
      first_name: 'Cliente',
      last_name: 'EasySell',
      phone: '+21622100187',
      address1: 'Rue du Lac',
      city: 'La Marsa',
      province: 'Tunis',
    },
    line_items: [
      {
        id: 1,
        product_id: 7001,
        variant_id: 70010,
        sku: 'ES-WAX',
        title: 'Cire de ski',
        variant_title: 'Default Title',
        quantity: 3,
        price: '29.00',
        total_discount: '12.00',
        discount_allocations: [
          { amount: '12.00', amount_set: { shop_money: { amount: '12.00', currency_code: 'TND' } }, discount_application_index: 0 },
        ],
        requires_shipping: true,
      },
    ],
    ...overrides,
  })

  const level = () => prisma.inventoryLevel.findFirstOrThrow({ where: { variantId } })
  const move = (orderId: string, to: OrderStatus) =>
    transitions.transition(orderId, to, { tenantId, actorUserId: null, source: 'shipping' })
  const importPayload = (payload: Record<string, unknown>) =>
    ingest.upsertFromNormalized({ tenantId, connectionId, source: 'shopify', order: mapShopifyOrder(payload), preferCreate: true })

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()
    catalog = app.get(CatalogSyncService)
    ingest = app.get(OrderIngestService)
    transitions = app.get(OrderTransitionService)

    tenantId = (await prisma.tenant.create({ data: { name: `ES ${stamp}`, slug: `es-${stamp}` } })).id
    warehouseId = (await prisma.warehouse.create({ data: { tenantId, name: 'Principal', isDefault: true, priority: 1 } })).id
    await seedTenantDefaults(prisma as never, tenantId)
    connectionId = (
      await prisma.appConnection.create({
        data: { tenantId, provider: 'shopify', name: 'Boutique', externalAccountId: `es-${stamp}.myshopify.com`, credentialsEnc: 'x' },
      })
    ).id

    const synced = await catalog.upsertCatalogVariant({
      tenantId,
      connectionId,
      input: {
        externalProductId: 'gid://shopify/Product/7001',
        externalVariantId: 'gid://shopify/ProductVariant/70010',
        productTitle: 'Cire de ski',
        variantTitle: 'Default Title',
        sku: 'ES-WAX',
        price: 29,
        inventoryItemId: 'inv-70010',
        channelOnHand: null,
      },
    })
    variantId = synced.variant!.id

    const zone = await prisma.warehouseZone.upsert({
      where: { warehouseId_type: { warehouseId, type: 'STORAGE' } },
      create: { tenantId, warehouseId, type: 'STORAGE', name: 'Stockage', sortOrder: 20 },
      update: {},
    })
    const loc = await prisma.warehouseLocation.upsert({
      where: { warehouseId_code: { warehouseId, code: 'STOCK-GENERAL' } },
      create: { tenantId, warehouseId, zoneId: zone.id, code: 'STOCK-GENERAL', isDefault: true, pickable: true },
      update: {},
    })
    await prisma.$transaction([
      prisma.inventoryLevel.create({ data: { variantId, warehouseId, locationId: loc.id, onHand: 10 } }),
      prisma.stockLayer.create({
        data: {
          tenantId,
          variantId,
          warehouseId,
          locationId: loc.id,
          receivedAt: new Date(),
          sourceType: 'MIGRATION',
          qtyReceived: 10,
          qtyRemaining: 10,
        },
      }),
    ])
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

  let orderId = ''

  it('imports ONE line = same variant × 3, unit price before discount, NET total, order is not an offer variant', async () => {
    const res = await importPayload(easySellPayload(`9000${stamp.slice(-6)}1`))
    orderId = res.order.id
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    const lines = order.lines as Array<Record<string, unknown>>
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ quantity: 3, unitPrice: 29, variantId, mappingStatus: 'MAPPED' })
    expect(lines[0]!.unitsPerItem).toBeUndefined()
    // The line-level discount allocation is kept as a % of the gross line (12 / 87), so it follows later quantity edits.
    expect(Number(lines[0]!.channelDiscountPct)).toBeCloseTo(13.7931, 3)
    // The variant is a normal product, never turned into a quantity offer by the order.
    expect((await prisma.variant.findUniqueOrThrow({ where: { id: variantId } })).isQuantityOffer).toBe(false)

    expect(Number(order.total)).toBe(82) // 3 × 29 − 12 + 7 shipping
    expect(Number(order.shippingFee)).toBe(7)
    expect(order.isCod).toBe(true)
  })

  it('amount to collect (COD) is the net total; the discount is the gap with the lines', async () => {
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    const lines = order.lines as Array<{ quantity: number; unitPrice: number }>
    const subtotal = lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0)
    const cod = orderCod(order)
    expect(subtotal).toBe(87)
    expect(cod).toEqual({ fee: 7, total: 82 }) // labels, manifests and « À encaisser »
    expect(resolveOrderDiscount({ linesSubtotal: subtotal, fee: cod.fee, codTotal: cod.total })).toBe(12)
  })

  it('a no-discount order shows no discount', async () => {
    const plain = easySellPayload(`9000${stamp.slice(-6)}2`, {
      total_discounts: '0.00',
      total_price: '94.00',
      discount_applications: [],
    })
    ;(plain.line_items[0] as Record<string, unknown>).total_discount = '0.00'
    ;(plain.line_items[0] as Record<string, unknown>).discount_allocations = []
    const res = await importPayload(plain)
    const order = await prisma.order.findUniqueOrThrow({ where: { id: res.order.id } })
    const cod = orderCod(order)
    expect(cod.total).toBe(94)
    expect(resolveOrderDiscount({ linesSubtotal: 87, fee: cod.fee, codTotal: cod.total })).toBe(0)
    await prisma.order.update({ where: { id: order.id }, data: { status: OrderStatus.CANCELLED } })
  })

  it('confirming reserves N = 3 units; shipping debits 3; the total never changes', async () => {
    await move(orderId, OrderStatus.CONFIRMED)
    expect((await level()).reserved).toBe(3)
    await move(orderId, OrderStatus.PACKING)
    await move(orderId, OrderStatus.READY_TO_SHIP)
    await move(orderId, OrderStatus.SHIPPED)
    const shipped = await level()
    expect(shipped.onHand).toBe(7) // 10 − 3
    expect(shipped.reserved).toBe(0)
    expect(Number((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).total)).toBe(82)
  })

  it('a re-delivered webhook for the same order keeps quantity 3 and the net total', async () => {
    const payload = easySellPayload(`9000${stamp.slice(-6)}3`)
    const first = await importPayload(payload)
    const again = await ingest.upsertFromNormalized({
      tenantId,
      connectionId,
      source: 'shopify',
      order: mapShopifyOrder(payload),
    })
    expect(again.order.id).toBe(first.order.id)
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: first.order.id } })
    expect((stored.lines as Array<{ quantity: number }>)[0]!.quantity).toBe(3)
    expect(Number(stored.total)).toBe(82)
    await prisma.order.update({ where: { id: stored.id }, data: { status: OrderStatus.CANCELLED } })
  })

  it('COD bug #1056: quantity discount + FREE shipping → shipping 0 (no default fee injected) and COD = channel total 39.920', async () => {
    // 2 × 24.95 = 49.90 − 9.98 "QUANTITY DISCOUNT" (20 %), shipping free, total 39.92.
    const payload = easySellPayload(`9000${stamp.slice(-6)}4`, {
      total_line_items_price: '49.90',
      total_discounts: '9.98',
      subtotal_price: '39.92',
      total_shipping_price_set: { shop_money: { amount: '0.00', currency_code: 'TND' } },
      shipping_lines: [{ title: 'Livraison gratuite', price: '0.00' }],
      total_price: '39.92',
      discount_applications: [
        { type: 'automatic', title: 'QUANTITY DISCOUNT', value: '20.0', value_type: 'percentage', allocation_method: 'across', target_selection: 'all', target_type: 'line_item' },
      ],
    })
    Object.assign(payload.line_items[0] as Record<string, unknown>, {
      quantity: 2,
      price: '24.95',
      total_discount: '9.98',
      discount_allocations: [{ amount: '9.98', discount_application_index: 0 }],
    })
    // The tenant has a default delivery fee: it must NOT be added to an imported channel order.
    await prisma.tenantInventorySettings.upsert({
      where: { tenantId },
      create: { tenantId, manualOrderShippingFee: 7 },
      update: { manualOrderShippingFee: 7 },
    })
    const res = await importPayload(payload)
    const order = await prisma.order.findUniqueOrThrow({ where: { id: res.order.id } })
    const lines = order.lines as Array<Record<string, unknown>>
    expect(Number(order.shippingFee)).toBe(0)
    expect(Number(order.total)).toBe(39.92)
    expect(lines[0]).toMatchObject({ quantity: 2, unitPrice: 24.95, channelDiscountLabel: 'QUANTITY DISCOUNT' })
    expect(Number(lines[0]!.channelDiscountPct)).toBeCloseTo(20, 3)

    const cod = orderCod(order)
    expect(cod).toEqual({ fee: 0, total: 39.92 }) // what the courier collects: labels, manifests, Intigo
    expect(resolveOrderDiscount({ linesSubtotal: 49.9, fee: cod.fee, codTotal: cod.total })).toBe(9.98)
    await prisma.order.update({ where: { id: order.id }, data: { status: OrderStatus.CANCELLED } })
  })

  it('setting « Ajouter les frais de livraison aux commandes en livraison gratuite » ON: default fee added at import (OFF keeps the channel total)', async () => {
    const free = (suffix: number) => {
      const payload = easySellPayload(`9000${stamp.slice(-6)}${suffix}`, {
        total_line_items_price: '49.90',
        total_discounts: '9.98',
        subtotal_price: '39.92',
        total_shipping_price_set: { shop_money: { amount: '0.00', currency_code: 'TND' } },
        shipping_lines: [{ title: 'Livraison gratuite', price: '0.00' }],
        total_price: '39.92',
      })
      Object.assign(payload.line_items[0] as Record<string, unknown>, {
        quantity: 2,
        price: '24.95',
        total_discount: '9.98',
        discount_allocations: [{ amount: '9.98', discount_application_index: 0 }],
      })
      return payload
    }
    const setting = (on: boolean) =>
      prisma.tenantInventorySettings.upsert({
        where: { tenantId },
        create: { tenantId, manualOrderShippingFee: 7, addShippingToFreeChannelOrders: on },
        update: { manualOrderShippingFee: 7, addShippingToFreeChannelOrders: on },
      })

    await setting(false)
    const off = await prisma.order.findUniqueOrThrow({ where: { id: (await importPayload(free(5))).order.id } })
    expect(orderCod(off)).toEqual({ fee: 0, total: 39.92 })

    await setting(true)
    const on = await prisma.order.findUniqueOrThrow({ where: { id: (await importPayload(free(6))).order.id } })
    expect(orderCod(on)).toEqual({ fee: 7, total: 46.92 }) // 39.92 + the default 7 TND, shown as the Livraison line
    // A channel order that already carries a shipping fee is never charged twice.
    const paid = await prisma.order.findUniqueOrThrow({ where: { id: (await importPayload(easySellPayload(`9000${stamp.slice(-6)}7`))).order.id } })
    expect(orderCod(paid)).toEqual({ fee: 7, total: 82 })

    await setting(false)
    await prisma.order.updateMany({ where: { id: { in: [off.id, on.id, paid.id] } }, data: { status: OrderStatus.CANCELLED } })
  })

  it('an agent-edited delivery fee survives a channel re-sync (total follows the channel net of its own fee)', async () => {
    const payload = easySellPayload(`9000${stamp.slice(-6)}8`, {
      total_discounts: '0.00',
      total_price: '94.00',
      discount_applications: [],
    })
    ;(payload.line_items[0] as Record<string, unknown>).total_discount = '0.00'
    ;(payload.line_items[0] as Record<string, unknown>).discount_allocations = []
    const first = await importPayload(payload) // channel: 87 + 7 shipping = 94
    await prisma.order.update({
      where: { id: first.order.id },
      data: { shippingFee: 0, total: 87, tags: { push: 'shipping:edited' } }, // agent removed the delivery line
    })
    await ingest.upsertFromNormalized({ tenantId, connectionId, source: 'shopify', order: mapShopifyOrder(payload) })
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: first.order.id } })
    expect([Number(stored.shippingFee), Number(stored.total)]).toEqual([0, 87])
    await prisma.order.update({ where: { id: stored.id }, data: { status: OrderStatus.CANCELLED } })
  })
})
