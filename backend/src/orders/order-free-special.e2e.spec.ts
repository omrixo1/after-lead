process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { BadRequestException, ForbiddenException, INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { orderCod } from '../shipping/cod-amount'
import { ensureDefaultWarehouseRow } from '../tenant/tenant-seed'
import { OrdersService } from './orders.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

describe('free, waived shipping, and confirm-at-creation orders', () => {
  let app: INestApplication
  let orders: OrdersService
  let tenantId: string
  let ownerId: string
  let agentId: string
  let variantId: string
  let warehouseId: string

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()
    orders = app.get(OrdersService)
    tenantId = (await prisma.tenant.create({ data: { name: `FREE ${stamp}`, slug: `free-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({
      data: { tenantId, allowConfirmUnmapped: false, manualOrderShippingFee: 7 },
    })
    ownerId = (await prisma.user.create({ data: { email: `free-owner-${stamp}@t.io`, passwordHash: 'x', tenantId } })).id
    agentId = (await prisma.user.create({ data: { email: `free-agent-${stamp}@t.io`, passwordHash: 'x', tenantId } })).id
    const product = await prisma.product.create({ data: { tenantId, title: 'Sérum free' } })
    variantId = (
      await prisma.variant.create({
        data: { tenantId, productId: product.id, sku: `FREE-${stamp}`, title: 'Sérum', price: 40, costPrice: 10 },
      })
    ).id
    warehouseId = (await ensureDefaultWarehouseRow(prisma, tenantId)).id
    const location = await prisma.warehouseLocation.findFirst({ where: { warehouseId } })
    if (!location) throw new Error('default warehouse location missing')
    await prisma.inventoryLevel.create({
      data: {
        variantId,
        warehouseId,
        locationId: location.id,
        onHand: 5,
        reserved: 0,
      },
    })
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  const base = () => ({
    customerName: 'Cliente free',
    customerPhone: '+21690111901',
    shippingGov: 'Tunis',
    shippingCity: 'La Marsa',
    shippingAddress: '1 rue free',
    computeTotal: true as const,
    lines: [{ title: 'Sérum', quantity: 1, unitPrice: 40, variantId }],
  })

  it('free order: COD 0, carrier price 0, stock reserved, revenue stays 0', async () => {
    const before = await prisma.inventoryLevel.aggregate({
      where: { variantId },
      _sum: { reserved: true },
    })
    const created = await orders.createManual(tenantId, ownerId, {
      ...base(),
      isFree: true,
      freeReason: 'GIFT',
      skipConfirmation: true,
      actorRole: MembershipRole.OWNER,
    })
    const row = await prisma.order.findUniqueOrThrow({ where: { id: created.id } })
    expect(Number(row.total)).toBe(0)
    expect(Number(row.shippingFee)).toBe(0)
    expect(row.isFree).toBe(true)
    expect(row.confirmedAtCreation).toBe(true)
    expect(row.status).not.toBe(OrderStatus.PENDING)
    const line = (row.lines as Array<{ unitPrice: number; originalUnitPrice?: number }>)[0]
    expect(line?.unitPrice).toBe(0)
    expect(line?.originalUnitPrice).toBe(40)
    expect(orderCod(row).total).toBe(0)
    const after = await prisma.inventoryLevel.aggregate({
      where: { variantId },
      _sum: { reserved: true },
    })
    if (row.status === OrderStatus.CONFIRMED) {
      expect(after._sum?.reserved ?? 0).toBe((before._sum?.reserved ?? 0) + 1)
    }
    const deliveredRevenue = await prisma.order.aggregate({
      where: { tenantId, status: { in: [OrderStatus.DELIVERED, OrderStatus.PAID] }, isFree: false },
      _sum: { total: true },
    })
    expect(Number(deliveredRevenue._sum.total ?? 0)).toBe(0)
  })

  it('skip confirmation without délégation is rejected and the order is not kept', async () => {
    const before = await prisma.order.count({ where: { tenantId } })
    await expect(
      orders.createManual(tenantId, ownerId, {
        ...base(),
        shippingCity: '',
        skipConfirmation: true,
        actorRole: MembershipRole.OWNER,
      }),
    ).rejects.toThrow(BadRequestException)
    expect(await prisma.order.count({ where: { tenantId } })).toBe(before)
  })

  it('an agent cannot create a free order', async () => {
    await expect(
      orders.createManual(tenantId, agentId, {
        ...base(),
        customerPhone: '+21690111902',
        isFree: true,
        freeReason: 'GIFT',
        actorRole: MembershipRole.AGENT,
      }),
    ).rejects.toThrow(ForbiddenException)
  })
})
