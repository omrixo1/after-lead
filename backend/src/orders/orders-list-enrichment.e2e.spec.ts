process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { OrderStatus, PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { PrismaService } from '../prisma/prisma.service'
import { OrdersService } from './orders.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/**
 * Orders list badges « Non physique » / « Doublon probable » share one raw query;
 * undefined-kit detection may add a second (pending Shopify kit probe).
 */
describe('OrdersService.list enrichments', () => {
  let app: INestApplication
  let tenantId = ''
  let otherTenantId = ''

  function order(tenant: string, phone: string, lines: unknown[], createdAt = new Date()) {
    return prisma.order.create({
      data: {
        tenantId: tenant,
        source: 'manual',
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 10,
        shippingFee: 7,
        isCod: true,
        customerName: 'Enrich Test',
        customerPhone: phone,
        shippingCity: 'La Marsa',
        shippingAddress: 'Centre',
        shippingGov: 'Tunis',
        lines: lines as object[],
        createdAt,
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
    tenantId = (await prisma.tenant.create({ data: { name: `OL ${stamp}`, slug: `ol-${stamp}` } })).id
    otherTenantId = (await prisma.tenant.create({ data: { name: `OL2 ${stamp}`, slug: `ol2-${stamp}` } })).id
  })

  afterAll(async () => {
    await prisma.order.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: { in: [tenantId, otherTenantId] } } })
    await app.close()
    await prisma.$disconnect()
  })

  it('flags catalogue non-physical variants and 48 h phone duplicates', async () => {
    const product = await prisma.product.create({ data: { tenantId, title: 'Carte cadeau' } })
    const gift = await prisma.variant.create({
      data: { tenantId, productId: product.id, title: 'Default', sku: `OL-GIFT-${stamp}`, requiresShipping: false },
    })
    const box = await prisma.variant.create({
      data: { tenantId, productId: product.id, title: 'Box', sku: `OL-BOX-${stamp}` },
    })

    const giftOnly = await order(tenantId, '+21620000001', [{ title: 'Gift', quantity: 1, variantId: gift.id }])
    const mixed = await order(tenantId, '+21620000002', [
      { title: 'Box', quantity: 1, variantId: box.id },
      { title: 'Gift', quantity: 1, variantId: gift.id },
    ])
    const dupA = await order(tenantId, '+21620000003', [{ title: 'Box', quantity: 1, variantId: box.id }])
    const dupB = await order(tenantId, '+21620000003', [{ title: 'Box', quantity: 1, variantId: box.id }])
    const oldPeer = await order(tenantId, '+21620000004', [{ title: 'Box', quantity: 1 }], new Date(Date.now() - 72 * 3600_000))
    const recentAlone = await order(tenantId, '+21620000004', [{ title: 'Box', quantity: 1 }])
    await order(otherTenantId, '+21620000002', [{ title: 'Other', quantity: 1 }])

    const db = app.get(PrismaService)
    const spy = jest.spyOn(db, '$queryRaw')
    const res = await app.get(OrdersService).list({ tenantId, pageSize: 50 })
    expect(spy.mock.calls.length).toBeGreaterThanOrEqual(1)
    expect(spy.mock.calls.length).toBeLessThanOrEqual(2)
    spy.mockRestore()

    const byId = new Map(res.items.map((i) => [i.id, i]))
    expect(byId.get(giftOnly.id)?.linesSummary).toMatchObject({ hasNonPhysical: true, nonPhysicalOnly: true })
    expect(byId.get(mixed.id)?.linesSummary).toMatchObject({ hasNonPhysical: true, nonPhysicalOnly: false })
    expect(byId.get(dupA.id)?.linesSummary).toMatchObject({ hasNonPhysical: false })
    expect(byId.get(dupA.id)?.probableDuplicate).toBe(true)
    expect(byId.get(dupB.id)?.probableDuplicate).toBe(true)
    expect(byId.get(mixed.id)?.probableDuplicate).toBe(false)
    // Peers are orders created in the last 48 h: the recent one ignores the 3-day-old order,
    // while the old order sees the recent one.
    expect(byId.get(recentAlone.id)?.probableDuplicate).toBe(false)
    expect(byId.get(oldPeer.id)?.probableDuplicate).toBe(true)
  })
})
