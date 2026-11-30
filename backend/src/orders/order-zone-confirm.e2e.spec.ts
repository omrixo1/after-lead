process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { BadRequestException, INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { OrderStatus, PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { OrderTransitionService } from './order-transition.service'
import { OrdersService } from './orders.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/** Gouvernorat + délégation of that gouvernorat are mandatory to confirm, on every path, for every workspace. */
describe('delivery zone is mandatory to confirm (real service, real database)', () => {
  let app: INestApplication
  let tenantId: string
  let seq = 0

  async function order(zone: { gov: string | null; city: string }, status: OrderStatus = OrderStatus.PENDING) {
    seq += 1
    return prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        externalId: `zone-${seq}-${stamp}`,
        externalNumber: `#ZN${seq}`,
        status,
        currency: 'TND',
        total: 17,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client ZN',
        customerPhone: '+21690111555',
        shippingCity: zone.city,
        shippingAddress: '1 rue ZN',
        shippingGov: zone.gov,
        lines: [{ title: 'Article', quantity: 1, unitPrice: 10 }],
      },
    })
  }
  const confirm = (id: string, to: OrderStatus = OrderStatus.CONFIRMED) =>
    app.get(OrderTransitionService).transition(id, to, { tenantId, source: 'system' })
  const statusOf = async (id: string) => (await prisma.order.findUniqueOrThrow({ where: { id } })).status

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()
    tenantId = (await prisma.tenant.create({ data: { name: `ZN ${stamp}`, slug: `zn-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({ data: { tenantId, allowConfirmUnmapped: true } })
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  it.each([OrderStatus.CONFIRMED, OrderStatus.AWAITING_STOCK, OrderStatus.AWAITING_PARCEL])(
    'refuses %s without délégation, without gouvernorat, or with a mismatch; the order stays PENDING',
    async (target) => {
      for (const zone of [
        { gov: 'Tunis', city: '' },
        { gov: null, city: 'La Marsa' },
        { gov: 'Ariana', city: 'La Marsa' },
        { gov: 'Ariana', city: 'Ennasr 2' },
      ]) {
        const o = await order(zone)
        await expect(confirm(o.id, target)).rejects.toThrow(BadRequestException)
        expect(await statusOf(o.id)).toBe(OrderStatus.PENDING)
      }
    },
  )

  it('a complete zone (any spelling) confirms; a paused order resumes and an already confirmed one keeps moving', async () => {
    const ok = await order({ gov: 'tunis', city: 'la marsa' })
    await confirm(ok.id)
    expect(await statusOf(ok.id)).toBe(OrderStatus.CONFIRMED)
    // Legacy confirmed order without a délégation is not re-blocked when stock arrives (AWAITING_STOCK → CONFIRMED).
    const legacy = await order({ gov: 'Tunis', city: '' }, OrderStatus.AWAITING_STOCK)
    await confirm(legacy.id)
    expect(await statusOf(legacy.id)).toBe(OrderStatus.CONFIRMED)
  })

  it('other outcomes are never blocked (cancel, postpone)', async () => {
    const o = await order({ gov: null, city: '' })
    await confirm(o.id, OrderStatus.CANCELLED)
    expect(await statusOf(o.id)).toBe(OrderStatus.CANCELLED)
  })

  it('manual creation needs the zone, and a confirmed order can never go back to an incomplete one', async () => {
    const orders = app.get(OrdersService)
    const owner = (await prisma.user.create({ data: { email: `zn-${stamp}@t.io`, passwordHash: 'x', tenantId } })).id
    const body = {
      customerName: 'Cliente ZN',
      customerPhone: '+21690111666',
      total: 10,
      lines: [{ title: 'Article', quantity: 1, unitPrice: 10 }],
    }
    await expect(orders.createManual(tenantId, owner, { ...body, shippingGov: 'Tunis' })).rejects.toThrow(BadRequestException)
    await expect(
      orders.createManual(tenantId, owner, { ...body, shippingGov: 'Ariana', shippingCity: 'La Marsa' }),
    ).rejects.toThrow(BadRequestException)
    const created = await orders.createManual(tenantId, owner, { ...body, shippingGov: 'Tunis', shippingCity: 'La Marsa' })
    expect(created.id).toBeTruthy()

    const confirmed = await order({ gov: 'Tunis', city: 'La Marsa' }, OrderStatus.CONFIRMED)
    await expect(orders.patchAddress(tenantId, confirmed.id, { shippingCity: '' })).rejects.toThrow(BadRequestException)
    await expect(orders.patchAddress(tenantId, confirmed.id, { shippingGov: '' })).rejects.toThrow(BadRequestException)
    // A pending order can still be edited step by step.
    const pending = await order({ gov: 'Tunis', city: 'La Marsa' })
    await orders.patchAddress(tenantId, pending.id, { shippingCity: '' })
    expect((await prisma.order.findUniqueOrThrow({ where: { id: pending.id } })).shippingCity).toBe('')
  })
})
