import cookieParser from 'cookie-parser'
import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { seedTenantDefaults } from '../tenant/tenant-seed'
import { TurnstileService } from './turnstile.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'WsSwitch!2026Aa'
const email = `e2e.wsswitch.${stamp}@example.com`

describe('workspace switch isolation', () => {
  let app: INestApplication
  let base = ''
  let userId = ''
  let tenantA = ''
  let tenantB = ''
  let tokenA = ''
  let tokenB = ''
  let productA = ''
  let productB = ''
  let orderA = ''
  let orderB = ''

  async function call(
    method: string,
    path: string,
    opts?: { body?: unknown; token?: string },
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-device-id': 'jest-e2e-device',
        ...(opts?.token ? { authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts?.body === undefined ? undefined : JSON.stringify(opts.body),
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
    app.use(cookieParser())
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    )
    await app.init()
    await app.listen(0)
    const address = app.getHttpServer().address()
    if (!address || typeof address === 'string') throw new Error('missing test port')
    base = `http://127.0.0.1:${address.port}`

    const hash = await bcrypt.hash(password, 12)
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: hash,
        status: UserStatus.ACTIVE,
        platformRole: null,
        isSuperAdmin: false,
        fullName: 'WS Switch E2E',
      },
    })
    userId = user.id

    const a = await prisma.tenant.create({
      data: { name: `WS A ${stamp}`, slug: `ws-a-${stamp}` },
    })
    const b = await prisma.tenant.create({
      data: { name: `WS B ${stamp}`, slug: `ws-b-${stamp}` },
    })
    tenantA = a.id
    tenantB = b.id
    await seedTenantDefaults(prisma as never, tenantA)
    await seedTenantDefaults(prisma as never, tenantB)

    await prisma.membership.create({
      data: { userId, tenantId: tenantA, role: MembershipRole.OWNER },
    })
    await prisma.membership.create({
      data: { userId, tenantId: tenantB, role: MembershipRole.OWNER },
    })
    await prisma.user.update({ where: { id: userId }, data: { tenantId: tenantA } })

    const prodA = await prisma.product.create({
      data: { tenantId: tenantA, title: `Product A ${stamp}`, status: 'ACTIVE' },
    })
    const prodB = await prisma.product.create({
      data: { tenantId: tenantB, title: `Product B ${stamp}`, status: 'ACTIVE' },
    })
    productA = prodA.id
    productB = prodB.id

    const boutiqueA = await prisma.boutique.findFirst({ where: { tenantId: tenantA } })
    const boutiqueB = await prisma.boutique.findFirst({ where: { tenantId: tenantB } })
    const ordA = await prisma.order.create({
      data: {
        tenantId: tenantA,
        boutiqueId: boutiqueA?.id,
        source: 'manual',
        externalId: `ws-a-${stamp}`,
        externalNumber: `A-${stamp}`,
        status: 'PENDING',
        currency: 'TND',
        total: 10,
        shippingFee: 7,
        isCod: true,
        customerName: 'Cust A',
        customerPhone: '+21620000001',
        shippingCity: 'Tunis',
        shippingAddress: '1 rue A',
        shippingGov: 'Tunis',
        lines: [{ title: 'Item A', quantity: 1, unitPrice: 10 }],
      } as never,
    })
    const ordB = await prisma.order.create({
      data: {
        tenantId: tenantB,
        boutiqueId: boutiqueB?.id,
        source: 'manual',
        externalId: `ws-b-${stamp}`,
        externalNumber: `B-${stamp}`,
        status: 'PENDING',
        currency: 'TND',
        total: 20,
        shippingFee: 7,
        isCod: true,
        customerName: 'Cust B',
        customerPhone: '+21620000002',
        shippingCity: 'Sfax',
        shippingAddress: '1 rue B',
        shippingGov: 'Sfax',
        lines: [{ title: 'Item B', quantity: 1, unitPrice: 20 }],
      } as never,
    })
    orderA = ordA.id
    orderB = ordB.id

    const login = await call('POST', '/auth/login', {
      body: { email, password, cfTurnstileToken: 'test' },
    })
    expect(login.status).toBe(201)
    tokenA = String(login.body.access_token)
    expect((login.body.user as { tenantId?: string })?.tenantId).toBe(tenantA)
  })

  afterAll(async () => {
    await app?.close()
    await prisma.order.deleteMany({ where: { id: { in: [orderA, orderB].filter(Boolean) } } }).catch(() => undefined)
    await prisma.product.deleteMany({ where: { id: { in: [productA, productB].filter(Boolean) } } }).catch(() => undefined)
    await prisma.membership.deleteMany({ where: { userId } }).catch(() => undefined)
    await prisma.authSession.deleteMany({ where: { userId } }).catch(() => undefined)
    await prisma.user.deleteMany({ where: { id: userId } }).catch(() => undefined)
    // Best-effort tenant cleanup (FK-heavy); leave orphans if seed rows block.
    await prisma.tenant.deleteMany({ where: { id: { in: [tenantA, tenantB] } } }).catch(() => undefined)
    await prisma.$disconnect()
  })

  it('lists both workspaces and remembers last on login', async () => {
    const list = await call('GET', '/auth/workspaces', { token: tokenA })
    expect(list.status).toBe(200)
    const ws = list.body.workspaces as Array<{ tenantId: string }>
    expect(ws.map((w) => w.tenantId).sort()).toEqual([tenantA, tenantB].sort())
    expect(list.body.activeTenantId).toBe(tenantA)
  })

  it('switches to B and returns only B data; A token cannot read B', async () => {
    const switched = await call('POST', '/auth/switch-workspace', {
      token: tokenA,
      body: { tenantId: tenantB },
    })
    expect(switched.status).toBe(201)
    tokenB = String(switched.body.access_token)
    expect((switched.body.user as { tenantId?: string })?.tenantId).toBe(tenantB)
    expect(switched.body.refresh_token).toBeTruthy()

    // Old A access token must not see B’s order.
    const leak = await call('GET', `/orders/${orderB}`, { token: tokenA })
    expect([401, 403, 404]).toContain(leak.status)

    const ordersB = await call('GET', '/orders?limit=50', { token: tokenB })
    expect(ordersB.status).toBe(200)
    const orderIds = JSON.stringify(ordersB.body)
    expect(orderIds).toContain(orderB)
    expect(orderIds).not.toContain(orderA)

    const productsB = await call('GET', '/inventory/products?limit=50', { token: tokenB })
    expect(productsB.status).toBe(200)
    const productsRaw = JSON.stringify(productsB.body)
    expect(productsRaw).toContain(productB)
    expect(productsRaw).not.toContain(productA)

    const settingsB = await call('GET', '/inventory/settings', { token: tokenB })
    expect([200, 404]).toContain(settingsB.status)

    const carriersB = await call('GET', '/shipping/accounts', { token: tokenB })
    expect([200, 404]).toContain(carriersB.status)

    const aiB = await call('GET', '/ai/quota', { token: tokenB })
    expect([200, 403, 404]).toContain(aiB.status)

    // Token for A cannot read B’s order by id.
    const crossOrder = await call('GET', `/orders/${orderB}`, { token: tokenA })
    expect([401, 403, 404]).toContain(crossOrder.status)
  })

  it('login lands on last workspace (B)', async () => {
    const login = await call('POST', '/auth/login', {
      body: { email, password, cfTurnstileToken: 'test' },
    })
    expect(login.status).toBe(201)
    expect((login.body.user as { tenantId?: string })?.tenantId).toBe(tenantB)
  })

  it('two sessions: switch in one leaves the other on its own workspace', async () => {
    const login1 = await call('POST', '/auth/login', {
      body: { email, password, cfTurnstileToken: 'test' },
    })
    expect(login1.status).toBe(201)
    const pin1 = await call('POST', '/auth/switch-workspace', {
      token: String(login1.body.access_token),
      body: { tenantId: tenantA },
    })
    expect(pin1.status).toBe(201)
    const token1 = String(pin1.body.access_token)

    const login2 = await call('POST', '/auth/login', {
      body: { email, password, cfTurnstileToken: 'test' },
    })
    expect(login2.status).toBe(201)
    const pin2 = await call('POST', '/auth/switch-workspace', {
      token: String(login2.body.access_token),
      body: { tenantId: tenantA },
    })
    expect(pin2.status).toBe(201)
    const token2 = String(pin2.body.access_token)
    const refresh2 = String(pin2.body.refresh_token)

    // Session 1 switches to B → User.tenantId becomes B, but session 2 stays on A.
    const switched = await call('POST', '/auth/switch-workspace', {
      token: token1,
      body: { tenantId: tenantB },
    })
    expect(switched.status).toBe(201)
    expect((switched.body.user as { tenantId?: string })?.tenantId).toBe(tenantB)
    expect((switched.body.user as { tenantName?: string })?.tenantName).toContain('WS B')

    const me2 = await call('GET', '/auth/me', { token: token2 })
    expect(me2.status).toBe(200)
    expect((me2.body as { tenantId?: string }).tenantId).toBe(tenantA)
    expect((me2.body as { tenantName?: string }).tenantName).toContain('WS A')

    const ws2 = await call('GET', '/auth/workspaces', { token: token2 })
    expect(ws2.status).toBe(200)
    expect(ws2.body.activeTenantId).toBe(tenantA)
    expect(
      (ws2.body.workspaces as Array<{ tenantId: string; active: boolean }>).find((w) => w.active)
        ?.tenantId,
    ).toBe(tenantA)

    const refreshed = await call('POST', '/auth/refresh', {
      body: { refreshToken: refresh2 },
    })
    expect(refreshed.status).toBe(201)
    expect((refreshed.body.user as { tenantId?: string })?.tenantId).toBe(tenantA)

    const me1 = await call('GET', '/auth/me', { token: String(switched.body.access_token) })
    expect(me1.status).toBe(200)
    expect((me1.body as { tenantId?: string }).tenantId).toBe(tenantB)
  })
})
