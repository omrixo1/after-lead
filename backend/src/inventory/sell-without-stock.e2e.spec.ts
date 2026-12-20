process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, Prisma, PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import type { NormalizedOrder } from '../apps/core/normalized-order'
import { OrderIngestService } from '../apps/core/order-ingest.service'
import { TurnstileService } from '../auth/turnstile.service'
import { DashboardService } from '../dashboard/dashboard.service'
import { OrderTransitionService } from '../orders/order-transition.service'
import { seedTenantDefaults } from '../tenant/tenant-seed'
import { CatalogSyncService } from './catalog-sync.service'
import { InventorySettingsService } from './inventory-settings.service'
import { ProductsService } from './products.service'
import { writeSellWithoutStockMode } from './sell-without-stock'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

describe('Stock vs confirmation', () => {
  let app: INestApplication
  let tenantId = ''
  let connectionId = ''
  let variantId = ''
  let productId = ''
  let catalog: CatalogSyncService
  let ingest: OrderIngestService
  let transitions: OrderTransitionService
  let settings: InventorySettingsService
  let products: ProductsService
  let dashboard: DashboardService
  let seq = 0

  function incoming(): NormalizedOrder {
    seq += 1
    return {
      externalId: `sws-${stamp}-${seq}`,
      externalNumber: `#SWS${seq}`,
      createdAt: new Date(),
      currency: 'TND',
      total: 37,
      shippingFee: 7,
      isCod: true,
      customer: { name: 'Cliente Stock', phone: '+21622100187' },
      shipping: { city: 'La Marsa', address: 'Centre', governorate: 'Tunis' },
      lines: [
        {
          externalProductId: 'gid://shopify/Product/8101',
          externalVariantId: 'gid://shopify/ProductVariant/81010',
          sku: 'SWS-ZERO',
          title: 'Article zéro',
          variantTitle: 'Default Title',
          quantity: 1,
          unitPrice: 30,
        },
      ],
      cancelled: false,
    }
  }

  const importOrder = () =>
    ingest.upsertFromNormalized({
      tenantId,
      connectionId,
      source: 'shopify',
      order: incoming(),
      preferCreate: true,
    })

  const confirm = (orderId: string) =>
    transitions.transition(orderId, OrderStatus.CONFIRMED, {
      tenantId,
      actorUserId: null,
      source: 'system',
    })

  const statusOf = async (orderId: string) =>
    (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status

  const level = () => prisma.inventoryLevel.findFirstOrThrow({ where: { variantId } })

  async function setMode(mode: 'NEVER' | 'ALWAYS' | 'FOLLOW_SHOPIFY') {
    await settings.patchSettings(tenantId, { sellWithoutStockMode: mode }, MembershipRole.OWNER)
  }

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
    settings = app.get(InventorySettingsService)
    products = app.get(ProductsService)
    dashboard = app.get(DashboardService)

    tenantId = (await prisma.tenant.create({ data: { name: `SWS ${stamp}`, slug: `sws-${stamp}` } })).id
    await prisma.warehouse.create({ data: { tenantId, name: 'Principal', isDefault: true, priority: 1 } })
    await seedTenantDefaults(prisma as never, tenantId)
    await prisma.tenantInventorySettings.upsert({
      where: { tenantId },
      create: { tenantId, stockRules: writeSellWithoutStockMode({}, 'NEVER') as Prisma.InputJsonValue },
      update: {},
    })
    connectionId = (
      await prisma.appConnection.create({
        data: {
          tenantId,
          provider: 'shopify',
          name: 'Boutique',
          externalAccountId: `sws-${stamp}.myshopify.com`,
          credentialsEnc: 'x',
        },
      })
    ).id

    const synced = await catalog.upsertCatalogVariant({
      tenantId,
      connectionId,
      input: {
        externalProductId: 'gid://shopify/Product/8101',
        externalVariantId: 'gid://shopify/ProductVariant/81010',
        productTitle: 'Article zéro',
        variantTitle: 'Default Title',
        sku: 'SWS-ZERO',
        price: 30,
        inventoryItemId: 'inv-81010',
        inventoryTracked: true,
        inventoryPolicy: 'DENY',
        channelOnHand: 0,
      },
    })
    variantId = synced.variant!.id
    productId = synced.variant!.productId
  })

  afterAll(async () => {
    await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
    await prisma.stockLayer.deleteMany({ where: { tenantId } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouse: { tenantId } } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.orderEvent?.deleteMany({ where: { tenantId } }).catch(() => undefined)
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.productMapping.deleteMany({ where: { connection: { tenantId } } })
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

  it('incoming order with 0 stock enters En attente', async () => {
    const up = await importOrder()
    expect(up.order.status).toBe(OrderStatus.PENDING)
  })

  it('confirm with sell-without-stock OFF goes to Attente stock', async () => {
    await setMode('NEVER')
    const up = await importOrder()
    expect(up.order.status).toBe(OrderStatus.PENDING)
    await confirm(up.order.id)
    expect(await statusOf(up.order.id)).toBe(OrderStatus.AWAITING_STOCK)
  })

  it('confirm with sell-without-stock ON goes to En préparation and flags negative stock', async () => {
    await setMode('ALWAYS')
    const up = await importOrder()
    await confirm(up.order.id)
    expect(await statusOf(up.order.id)).toBe(OrderStatus.CONFIRMED)
    const row = await level()
    expect(row.onHand).toBe(0)
    expect(row.reserved).toBeGreaterThanOrEqual(1)
    const listed = await products.listStockVariants({ tenantId, pageSize: 50 })
    const stockRow = listed.items.find((item) => item.variantId === variantId)
    expect(stockRow?.available).toBeLessThan(0)
    expect(stockRow?.negativeStock).toBe(true)
    const catalogList = await products.list({ tenantId, pageSize: 50 })
    const product = catalogList.items.find((item) => item.id === productId)
    expect(product?.negativeStock).toBe(true)
    const attention = await dashboard.getAttention({
      tenantId,
      filters: {
        preset: '7d',
        from: new Date(),
        to: new Date(),
        dateBase: 'created',
        memberIds: [],
        connectionId: null,
        provider: null,
      },
      actorUserId: 'u',
      actorRole: 'OWNER',
    })
    expect(attention.attention.negativeStock.count).toBeGreaterThanOrEqual(1)
  })

  it('per-product override wins over the tenant setting', async () => {
    await setMode('ALWAYS')
    await products.patchProduct(tenantId, productId, { sellWithoutStockOverride: 'NO' }, MembershipRole.OWNER)
    const blocked = await importOrder()
    await confirm(blocked.order.id)
    expect(await statusOf(blocked.order.id)).toBe(OrderStatus.AWAITING_STOCK)

    await setMode('NEVER')
    await products.patchProduct(tenantId, productId, { sellWithoutStockOverride: 'YES' }, MembershipRole.OWNER)
    const allowed = await importOrder()
    await confirm(allowed.order.id)
    expect(await statusOf(allowed.order.id)).toBe(OrderStatus.CONFIRMED)
  })
})
