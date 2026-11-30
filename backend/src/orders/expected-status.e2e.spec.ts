import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'ExpectedStatus!2026Aa'
const email = `expected.status.${stamp}@example.com`

type Skipped = { orderId: string; reason: string; expectedStatus: string; currentStatus: string | null }

describe('Bulk actions skip orders whose status changed (expectedStatus)', () => {
  let app: INestApplication
  let base = ''
  let token = ''
  let tenantId = ''
  let otherTenantId = ''

  async function call(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {} }
  }

  async function createOrder(status: OrderStatus, tenant = tenantId) {
    const order = await prisma.order.create({
      data: {
        tenantId: tenant,
        source: 'manual',
        status,
        currency: 'TND',
        total: 20,
        shippingFee: 7,
        isCod: true,
        customerName: 'Guard Test',
        customerPhone: '+21622100999',
        shippingCity: 'La Marsa',
        shippingAddress: 'Centre',
        shippingGov: 'Tunis',
        lines: [{ title: 'Article', quantity: 1, unitPrice: 20, mappingStatus: 'CUSTOM', lineType: 'CUSTOM' }],
      },
    })
    return order.id
  }

  async function statusOf(id: string) {
    const row = await prisma.order.findUnique({ where: { id }, select: { status: true } })
    return row?.status ?? null
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
    await app.init()
    await app.listen(0)
    const address = app.getHttpServer().address()
    if (!address || typeof address === 'string') throw new Error('Port de test introuvable')
    base = `http://127.0.0.1:${address.port}`

    const tenant = await prisma.tenant.create({ data: { name: `ES ${stamp}`, slug: `es-${stamp}` } })
    const other = await prisma.tenant.create({ data: { name: `ES2 ${stamp}`, slug: `es2-${stamp}` } })
    tenantId = tenant.id
    otherTenantId = other.id
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 12),
        status: UserStatus.ACTIVE,
        tenantId,
      },
    })
    await prisma.membership.create({ data: { userId: user.id, tenantId, role: MembershipRole.OWNER } })

    const login = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, cfTurnstileToken: 'test' }),
    })
    expect(login.status).toBe(201)
    token = ((await login.json()) as { access_token: string }).access_token
  })

  afterAll(async () => {
    const tenants = [tenantId, otherTenantId].filter(Boolean)
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId: { in: tenants } } } })
    await prisma.order.deleteMany({ where: { tenantId: { in: tenants } } })
    const users = await prisma.user.findMany({ where: { email }, select: { id: true } })
    const ids = users.map((u) => u.id)
    await prisma.membership.deleteMany({ where: { userId: { in: ids } } })
    await prisma.authSession.deleteMany({ where: { userId: { in: ids } } })
    await prisma.user.deleteMany({ where: { id: { in: ids } } })
    await prisma.tenant.deleteMany({ where: { id: { in: tenants } } })
    await app?.close()
    await prisma.$disconnect()
  })

  it('bulk prepare skips an order whose status changed instead of processing it', async () => {
    // Seen under "En attente de stock", confirmed meanwhile: prepare would accept it without the guard.
    const moved = await createOrder(OrderStatus.CONFIRMED)
    // Seen under "Confirmée", sent back to "En attente" meanwhile.
    const reverted = await createOrder(OrderStatus.PENDING)

    const res = await call('POST', '/shipping/prepare', {
      orderIds: [moved, reverted],
      expectedStatus: { [moved]: 'AWAITING_STOCK', [reverted]: 'CONFIRMED' },
    })

    expect(res.status).toBe(201)
    expect(res.body.ok).toEqual([])
    expect(res.body.total).toBe(2)
    const skipped = res.body.skipped as Skipped[]
    expect(skipped).toEqual([
      expect.objectContaining({
        orderId: moved,
        reason: 'STATUS_CHANGED',
        expectedStatus: 'AWAITING_STOCK',
        currentStatus: 'CONFIRMED',
      }),
      expect.objectContaining({
        orderId: reverted,
        reason: 'STATUS_CHANGED',
        expectedStatus: 'CONFIRMED',
        currentStatus: 'PENDING',
      }),
    ])
    expect(await statusOf(moved)).toBe(OrderStatus.CONFIRMED)
    expect(await statusOf(reverted)).toBe(OrderStatus.PENDING)
  })

  it('mark packed skips orders that left "En préparation"', async () => {
    const id = await createOrder(OrderStatus.CONFIRMED)
    const res = await call('POST', '/shipping/mark-packed', {
      orderIds: [id],
      expectedStatus: { [id]: 'PACKING' },
    })
    expect(res.status).toBe(201)
    expect(res.body.ok).toEqual([])
    expect((res.body.skipped as Skipped[]).map((s) => s.orderId)).toEqual([id])
    expect(await statusOf(id)).toBe(OrderStatus.CONFIRMED)
  })

  it('status change answers 409 STATUS_CHANGED when the order moved, and applies when it did not', async () => {
    const id = await createOrder(OrderStatus.CONFIRMED)

    const stale = await call('PATCH', `/orders/${id}/status`, {
      status: 'CANCELLED',
      expectedStatus: 'PENDING',
      source: 'bulk',
    })
    expect(stale.status).toBe(409)
    expect(stale.body.code).toBe('STATUS_CHANGED')
    expect(stale.body.messageCode).toBe('orders.statusChanged')
    expect(stale.body.skipped).toEqual([
      expect.objectContaining({ orderId: id, expectedStatus: 'PENDING', currentStatus: 'CONFIRMED' }),
    ])
    expect(await statusOf(id)).toBe(OrderStatus.CONFIRMED)

    const fresh = await call('PATCH', `/orders/${id}/status`, {
      status: 'CANCELLED',
      expectedStatus: 'CONFIRMED',
      source: 'bulk',
    })
    expect(fresh.status).toBe(200)
    expect(await statusOf(id)).toBe(OrderStatus.CANCELLED)
  })

  it('cancel shipment and delete answer 409 when the order moved', async () => {
    const id = await createOrder(OrderStatus.CONFIRMED)

    const cancel = await call('POST', `/shipping/cancel/${id}`, { expectedStatus: 'READY_TO_SHIP' })
    expect(cancel.status).toBe(409)
    expect(cancel.body.code).toBe('STATUS_CHANGED')

    const del = await call('DELETE', `/orders/${id}?expectedStatus=PENDING`)
    expect(del.status).toBe(409)
    expect(await statusOf(id)).toBe(OrderStatus.CONFIRMED)
  })

  it('rejects an unknown expected status', async () => {
    const id = await createOrder(OrderStatus.CONFIRMED)
    const res = await call('POST', '/shipping/prepare', {
      orderIds: [id],
      expectedStatus: { [id]: 'NOT_A_STATUS' },
    })
    expect(res.status).toBe(400)
    expect(await statusOf(id)).toBe(OrderStatus.CONFIRMED)
  })

  it("never reveals another workspace's order status", async () => {
    const foreign = await createOrder(OrderStatus.CONFIRMED, otherTenantId)
    const res = await call('POST', '/shipping/mark-packed', {
      orderIds: [foreign],
      expectedStatus: { [foreign]: 'PACKING' },
    })
    expect(res.status).toBe(201)
    expect(res.body.skipped).toEqual([
      expect.objectContaining({ orderId: foreign, currentStatus: null, externalNumber: null }),
    ])
    expect(await statusOf(foreign)).toBe(OrderStatus.CONFIRMED)
  })
})
