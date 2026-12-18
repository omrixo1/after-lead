process.env.DB_TRAFFIC_METER = '1'

import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { TenantMetaCacheService } from '../common/tenant/tenant-meta-cache.service'
import { InventorySettingsService } from '../inventory/inventory-settings.service'
import { dbTrafficMeter } from '../prisma/db-traffic-meter'
import { OrdersService } from './orders.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'OrdersBudget!2026Aa'
const email = `orders.budget.${stamp}@example.com`

describe('GET /orders/:id query budget', () => {
  let app: INestApplication
  let orders: OrdersService
  let tenantId = ''
  let orderId = ''
  let parcelOrderId = ''

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    )
    await app.init()
    orders = app.get(OrdersService)

    const hash = await bcrypt.hash(password, 12)
    const tenant = await prisma.tenant.create({
      data: { name: `OB ${stamp}`, slug: `ob-budget-${stamp}` },
    })
    tenantId = tenant.id
    const user = await prisma.user.create({
      data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId },
    })
    await prisma.membership.create({
      data: { userId: user.id, tenantId, role: MembershipRole.OWNER },
    })
    await prisma.tenantInventorySettings.upsert({
      where: { tenantId },
      create: { tenantId, reservationMode: 'PARCEL_ONLY' },
      update: { reservationMode: 'PARCEL_ONLY' },
    })

    const product = await prisma.product.create({
      data: { tenantId, title: `Wax ${stamp}`, status: 'ACTIVE' },
    })
    const variant = await prisma.variant.create({
      data: {
        tenantId,
        productId: product.id,
        title: 'Special',
        sku: `WAX-${stamp}`,
        requiresShipping: true,
        isBundle: false,
      },
    })
    const tpl = await prisma.wmsPackTemplate.create({
      data: {
        tenantId,
        code: `U-${stamp}`,
        name: 'Unit',
        active: true,
        signature: `${variant.id}:1`,
        lines: { create: [{ variantId: variant.id, qty: 1 }] },
      },
    })
    const wh = await prisma.warehouse.create({
      data: { tenantId, name: `WH ${stamp}`, isDefault: true },
    })
    await prisma.wmsPrepackStock.create({
      data: {
        tenantId,
        warehouseId: wh.id,
        templateId: tpl.id,
        qtyParcels: 5,
        qtyReserved: 0,
      },
    })

    const shelf = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        externalNumber: `#B-${stamp}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 20,
        customerName: 'Budget',
        customerPhone: '+21622100100',
        lines: [
          {
            title: 'Wax — Special',
            quantity: 2,
            unitPrice: 10,
            variantId: variant.id,
            mappingStatus: 'MAPPED',
          },
        ],
      },
    })
    orderId = shelf.id

    const parcel = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        externalNumber: `#P-${stamp}`,
        status: OrderStatus.AWAITING_PARCEL,
        warehouseId: wh.id,
        currency: 'TND',
        total: 20,
        customerName: 'Budget Parcel',
        customerPhone: '+21622100101',
        parcelWaitJson: [{ templateId: tpl.id, name: 'Wax', qty: 2, reason: 'NO_FREE' }],
        lines: [
          {
            title: 'Wax — Special',
            quantity: 2,
            unitPrice: 10,
            variantId: variant.id,
            mappingStatus: 'MAPPED',
          },
        ],
      },
    })
    parcelOrderId = parcel.id

    // Settings are TenantMetaCache-backed; warm outside the meter so getById stays ≤3.
    app.get(TenantMetaCacheService).invalidatePrefix(TenantMetaCacheService.settingsKey(tenantId))
    await app.get(InventorySettingsService).getSettings(tenantId)
  })

  afterAll(async () => {
    await app?.close()
    await prisma.$disconnect()
  })

  async function countQueries(order: string): Promise<number> {
    return dbTrafficMeter.runWithRoute(`GET /orders/${order}`, async () => {
      await orders.getById(tenantId, order)
      return dbTrafficMeter.requestQueryCount()
    })
  }

  it('keeps GET /orders/:id at ≤3 Prisma queries (mapped lines)', async () => {
    const n = await countQueries(orderId)
    expect(n).toBeLessThanOrEqual(3)
  })

  it('keeps GET /orders/:id at ≤3 Prisma queries under PARCEL_ONLY bag preview', async () => {
    const n = await countQueries(parcelOrderId)
    expect(n).toBeLessThanOrEqual(3)
  })
})
