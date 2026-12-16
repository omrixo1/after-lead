import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'OrdersE2E!2026Aa'
const emailA = `orders.a.${stamp}@example.com`
const emailB = `orders.b.${stamp}@example.com`

describe('Orders API', () => {
  let app: INestApplication
  let base = ''
  let tokenA = ''
  let tokenB = ''
  let tenantA = ''
  let tenantB = ''
  let orderA = ''

  async function call(
    method: string,
    path: string,
    body?: unknown,
    token?: string,
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {} }
  }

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
    await app.listen(0)
    const address = app.getHttpServer().address()
    if (!address || typeof address === 'string') throw new Error('Port de test introuvable')
    base = `http://127.0.0.1:${address.port}`

    const hash = await bcrypt.hash(password, 12)
    const tA = await prisma.tenant.create({ data: { name: `OA ${stamp}`, slug: `oa-${stamp}` } })
    const tB = await prisma.tenant.create({ data: { name: `OB ${stamp}`, slug: `ob-${stamp}` } })
    tenantA = tA.id
    tenantB = tB.id

    const uA = await prisma.user.create({
      data: { email: emailA, passwordHash: hash, status: UserStatus.ACTIVE, tenantId: tenantA },
    })
    const uB = await prisma.user.create({
      data: { email: emailB, passwordHash: hash, status: UserStatus.ACTIVE, tenantId: tenantB },
    })
    await prisma.membership.create({
      data: { userId: uA.id, tenantId: tenantA, role: MembershipRole.OWNER },
    })
    await prisma.membership.create({
      data: { userId: uB.id, tenantId: tenantB, role: MembershipRole.OWNER },
    })

    const created = await prisma.order.create({
      data: {
        tenantId: tenantA,
        source: 'manual',
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 56,
        shippingFee: 7,
        isCod: true,
        customerName: 'Hanen Test',
        customerPhone: '+21622100187',
        shippingCity: 'La Marsa',
        shippingAddress: 'Centre',
        shippingGov: 'Tunis',
        // CUSTOM = hors catalogue — confirmation sans mapping (test transition, pas stock).
        lines: [
          {
            title: 'Sérum',
            quantity: 1,
            unitPrice: 56,
            mappingStatus: 'CUSTOM',
            lineType: 'CUSTOM',
          },
        ],
      },
    })
    orderA = created.id
    await prisma.order.create({
      data: {
        tenantId: tenantB,
        source: 'manual',
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 10,
        customerName: 'Other',
        customerPhone: '+21699888777',
        shippingCity: 'Sfax',
        shippingAddress: 'x',
        lines: [
          {
            title: 'X',
            quantity: 1,
            unitPrice: 10,
            mappingStatus: 'CUSTOM',
            lineType: 'CUSTOM',
          },
        ],
      },
    })

    const loginA = await call('POST', '/auth/login', {
      email: emailA,
      password,
      cfTurnstileToken: 'test',
    })
    const loginB = await call('POST', '/auth/login', {
      email: emailB,
      password,
      cfTurnstileToken: 'test',
    })
    expect(loginA.status).toBe(201)
    expect(loginB.status).toBe(201)
    tokenA = loginA.body.access_token as string
    tokenB = loginB.body.access_token as string
  })

  afterAll(async () => {
    await prisma.orderStatusHistory.deleteMany({
      where: { order: { tenantId: { in: [tenantA, tenantB] } } },
    })
    await prisma.order.deleteMany({ where: { tenantId: { in: [tenantA, tenantB] } } })
    const users = await prisma.user.findMany({
      where: { email: { in: [emailA, emailB] } },
      select: { id: true },
    })
    const ids = users.map((u) => u.id)
    await prisma.membership.deleteMany({ where: { userId: { in: ids } } })
    await prisma.authSession.deleteMany({ where: { userId: { in: ids } } })
    await prisma.user.deleteMany({ where: { id: { in: ids } } })
    await prisma.tenant.deleteMany({ where: { id: { in: [tenantA, tenantB] } } })
    await app?.close()
    await prisma.$disconnect()
  })

  it('tenant isolation: A cannot list/get/patch B', async () => {
    const listA = await call('GET', '/orders', undefined, tokenA)
    expect(listA.status).toBe(200)
    const items = (listA.body.items as Array<{ id: string; phoneE164?: string }>) ?? []
    expect(items.some((o) => o.id === orderA)).toBe(true)
    expect(items.some((o) => o.phoneE164 === '+21699888777')).toBe(false)

    const getB = await call('GET', `/orders/${orderA}`, undefined, tokenB)
    expect(getB.status).toBe(404)
    const patchB = await call('PATCH', `/orders/${orderA}/status`, { status: 'CONFIRMED' }, tokenB)
    expect(patchB.status).toBe(404)
  })

  it('invalid transition rejected', async () => {
    const res = await call('PATCH', `/orders/${orderA}/status`, { status: 'DELIVERED' }, tokenA)
    expect(res.status).toBe(400)
  })

  it('counts match list; phone search with/without spaces/+216', async () => {
    const counts = await call('GET', '/orders/counts', undefined, tokenA)
    const list = await call('GET', '/orders?status=PENDING', undefined, tokenA)
    expect(counts.status).toBe(200)
    expect(list.status).toBe(200)
    const byStatus = counts.body.byStatus as Record<string, number>
    expect(byStatus.PENDING).toBe(list.body.total)

    for (const q of ['22 100 187', '+21622100187', '22100187']) {
      const res = await call('GET', `/orders?q=${encodeURIComponent(q)}`, undefined, tokenA)
      expect(res.status).toBe(200)
      const items = res.body.items as Array<{ id: string }>
      expect(items.some((o) => o.id === orderA)).toBe(true)
    }
  })

  it('counts: terminal statuses only over the last 30 days, whole history on demand (exact=)', async () => {
    const day = 86_400_000
    const base = { tenantId: tenantA, source: 'manual', total: 10, customerName: 'Old', customerPhone: '22000000', lines: [] }
    const recent = await prisma.order.create({ data: { ...base, status: OrderStatus.DELIVERED, createdAt: new Date(Date.now() - 2 * day) } })
    const old = await prisma.order.create({ data: { ...base, status: OrderStatus.DELIVERED, createdAt: new Date(Date.now() - 90 * day) } })
    const oldCancelled = await prisma.order.create({ data: { ...base, status: OrderStatus.CANCELLED, createdAt: new Date(Date.now() - 90 * day) } })
    try {
      const windowed = await call('GET', '/orders/counts', undefined, tokenA)
      expect(windowed.status).toBe(200)
      expect(windowed.body.terminalWindowDays).toBe(30)
      const w = windowed.body.byStatus as Record<string, number>
      const before = w.DELIVERED
      expect(w.CANCELLED).toBe(0)
      // The active tabs are untouched by the window.
      expect(w.PENDING).toBeGreaterThanOrEqual(1)

      const exact = await call('GET', '/orders/counts?exact=DELIVERED,CANCELLED', undefined, tokenA)
      const e = exact.body.byStatus as Record<string, number>
      expect(e.DELIVERED).toBe(before + 1)
      expect(e.CANCELLED).toBe(1)
      expect(exact.body.exactStatuses).toEqual(['DELIVERED', 'CANCELLED'])
      // `all` stays the windowed total; an active status in `exact=` is ignored.
      expect(exact.body.all).toBe(windowed.body.all)
      const ignored = await call('GET', '/orders/counts?exact=PENDING', undefined, tokenA)
      expect(ignored.body.exactStatuses).toEqual([])
    } finally {
      await prisma.order.deleteMany({ where: { id: { in: [recent.id, old.id, oldCancelled.id] } } })
    }
  })

  it('valid transition + history; never returns raw', async () => {
    const patched = await call(
      'PATCH',
      `/orders/${orderA}/status`,
      { status: 'CONFIRMED', reason: 'OK' },
      tokenA,
    )
    expect(patched.status).toBe(200)
    expect(patched.body.status).toBe('CONFIRMED')

    const detail = await call('GET', `/orders/${orderA}`, undefined, tokenA)
    expect(detail.status).toBe(200)
    expect(detail.body).not.toHaveProperty('raw')
    expect((detail.body.allowedNextStatuses as string[]) ?? []).not.toContain('PACKING')
    expect((detail.body.allowedNextStatuses as string[]) ?? []).not.toContain('READY_TO_SHIP')
    expect((detail.body.allowedNextStatuses as string[]) ?? []).not.toContain('SHIPPED')
    expect((detail.body.allowedNextStatuses as string[]) ?? []).toContain('AWAITING_STOCK')
    const history = detail.body.statusHistory as Array<{ toStatus: string }>
    expect(history[0]?.toStatus).toBe('CONFIRMED')
  })

  it('PATCH status POSTPONED without callbackAt gets a default callbackAt', async () => {
    const pending = await prisma.order.create({
      data: {
        tenantId: tenantA,
        source: 'manual',
        status: OrderStatus.PENDING,
        total: 10,
        customerName: 'Postpone',
        customerPhone: '22111999',
        lines: [],
      },
    })
    try {
      const res = await call(
        'PATCH',
        `/orders/${pending.id}/status`,
        { status: 'POSTPONED' },
        tokenA,
      )
      expect(res.status).toBe(200)
      const row = await prisma.order.findUniqueOrThrow({ where: { id: pending.id } })
      expect(row.status).toBe(OrderStatus.POSTPONED)
      expect(row.callbackAt).not.toBeNull()
      expect(row.callbackAt!.getTime()).toBeGreaterThan(Date.now() - 60_000)
    } finally {
      await prisma.order.delete({ where: { id: pending.id } }).catch(() => undefined)
    }
  })

  it('PATCH status POSTPONED with callbackAt keeps clamped time', async () => {
    const pending = await prisma.order.create({
      data: {
        tenantId: tenantA,
        source: 'manual',
        status: OrderStatus.PENDING,
        total: 10,
        customerName: 'PostponeCustom',
        customerPhone: '22111998',
        lines: [],
      },
    })
    // Pick a wall-clock inside typical Tunis call hours (not Date.now()+2h — evenings
    // clamp to the next morning and blow a ±3h slack).
    const target = new Date()
    target.setUTCDate(target.getUTCDate() + 1)
    target.setUTCHours(9, 30, 0, 0) // ~10:30 Africa/Tunis in winter
    try {
      const res = await call(
        'PATCH',
        `/orders/${pending.id}/status`,
        { status: 'POSTPONED', callbackAt: target.toISOString() },
        tokenA,
      )
      expect(res.status).toBe(200)
      const row = await prisma.order.findUniqueOrThrow({ where: { id: pending.id } })
      expect(row.callbackAt).not.toBeNull()
      // Clamped into call hours — still near the requested window (±3h slack).
      expect(Math.abs(row.callbackAt!.getTime() - target.getTime())).toBeLessThan(3 * 60 * 60_000)
    } finally {
      await prisma.order.delete({ where: { id: pending.id } }).catch(() => undefined)
    }
  })

  it('address: délégation of the gouvernorat + details saved and read back; wrong pair and bad zip refused', async () => {
    const bad = await call('PATCH', `/orders/${orderA}/address`, { shippingGov: 'Ariana', shippingCity: 'La Marsa' }, tokenA)
    expect(bad.status).toBe(400)
    expect(bad.body.code).toBe('DELEGATION_GOVERNORATE_MISMATCH')
    const badZip = await call('PATCH', `/orders/${orderA}/address`, { shippingZip: '20' }, tokenA)
    expect(badZip.status).toBe(400)

    const ok = await call(
      'PATCH',
      `/orders/${orderA}/address`,
      {
        shippingGov: 'Tunis',
        shippingCity: 'La Marsa',
        shippingAddress: '12 rue de Marseille',
        shippingLocality: 'Marsa Plage',
        shippingLandmark: 'face à la poste',
        shippingZip: '2070',
      },
      tokenA,
    )
    expect(ok.status).toBe(200)
    const detail = await call('GET', `/orders/${orderA}`, undefined, tokenA)
    expect(detail.body).toMatchObject({
      shippingLocality: 'Marsa Plage',
      shippingLandmark: 'face à la poste',
      shippingZip: '2070',
    })
    const cleared = await call('PATCH', `/orders/${orderA}/address`, { shippingLandmark: '' }, tokenA)
    expect(cleared.status).toBe(200)
    const again = await call('GET', `/orders/${orderA}`, undefined, tokenA)
    expect(again.body.shippingLandmark).toBeNull()
    expect(again.body.shippingZip).toBe('2070')
  })
})
