process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { BadRequestException, INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { OrderStatus, PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { OrderTransitionService } from './order-transition.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/** An order with no product line can never be confirmed (nor parked in a waiting status). */
describe('empty order cannot be confirmed (real service, real database)', () => {
  let app: INestApplication
  let tenantId: string

  async function order(lines: unknown[], n: number) {
    return prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        externalId: `empty-${n}-${stamp}`,
        externalNumber: `#EM${n}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 7,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client EM',
        customerPhone: '+21690111444',
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue EM',
        shippingGov: 'Tunis',
        lines: lines as never,
      },
    })
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()
    tenantId = (await prisma.tenant.create({ data: { name: `EM ${stamp}`, slug: `em-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({ data: { tenantId, allowConfirmUnmapped: true } })
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  it.each([OrderStatus.CONFIRMED, OrderStatus.AWAITING_STOCK, OrderStatus.AWAITING_PARCEL])(
    'rejects %s with a clear message and leaves the order untouched',
    async (target) => {
      const o = await order([], Math.floor(Math.random() * 1e6))
      await expect(
        app.get(OrderTransitionService).transition(o.id, target, { tenantId, source: 'system' }),
      ).rejects.toThrow(BadRequestException)
      await expect(
        app.get(OrderTransitionService).transition(o.id, target, { tenantId, source: 'system' }),
      ).rejects.toThrow(/au moins un produit|at least one product/i)
      expect((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe(OrderStatus.PENDING)
    },
  )

  it('an order with a line is still confirmed', async () => {
    const o = await order([{ title: 'Article', quantity: 1, unitPrice: 10 }], 777001)
    await app.get(OrderTransitionService).transition(o.id, OrderStatus.CONFIRMED, { tenantId, source: 'system' })
    expect((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe(OrderStatus.CONFIRMED)
  })
})
