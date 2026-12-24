process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'Unrel!2026Aa'
const email = `unrel.owner.${stamp}@example.com`

type Body = Record<string, unknown>

describe('Confirmed orders not transmitted', () => {
  let app: INestApplication
  let base = ''
  let token = ''
  let tenantId = ''

  async function call(method: string, path: string, body?: unknown) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: (text ? JSON.parse(text) : {}) as Body }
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

    tenantId = (await prisma.tenant.create({ data: { name: `UR ${stamp}`, slug: `ur-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({ data: { tenantId, allowConfirmUnmapped: true } })
    const owner = await prisma.user.create({
      data: { email, passwordHash: await bcrypt.hash(password, 4), status: UserStatus.ACTIVE, tenantId, fullName: 'Owner UR' },
    })
    await prisma.membership.create({ data: { userId: owner.id, tenantId, role: MembershipRole.OWNER } })
    const login = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, cfTurnstileToken: 'test' }),
    })
    token = String(((await login.json()) as Body).access_token)
  })

  afterAll(async () => {
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } }).catch(() => undefined)
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  async function confirmed(data: { city: string; gov: string | null; lastError?: string | null; status?: OrderStatus }) {
    return prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        status: data.status ?? OrderStatus.CONFIRMED,
        currency: 'TND',
        total: 20,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client UR',
        customerPhone: '+21690111999',
        shippingCity: data.city,
        shippingAddress: '1 rue UR',
        shippingGov: data.gov,
        shipmentLastError: data.lastError ?? null,
        confirmedAt: new Date(),
        lines: [{ title: 'Article', quantity: 1, unitPrice: 20, mappingStatus: 'CUSTOM', lineType: 'CUSTOM' }],
      },
    })
  }

  it('lists confirmed unreleased orders with address / carrier / stock reasons', async () => {
    const address = await confirmed({ city: '', gov: 'Tunis' })
    const carrier = await confirmed({ city: 'La Marsa', gov: 'Tunis' })
    const stock = await confirmed({ city: 'La Marsa', gov: 'Tunis', status: OrderStatus.AWAITING_STOCK })
    const listed = await call('GET', '/orders?status=CONFIRMED,AWAITING_STOCK,AWAITING_PARCEL&released=0')
    expect(listed.status).toBe(200)
    const items = (listed.body.items as Array<{ id: string; unreleasedReason: string | null }>) ?? []
    const reason = (id: string) => items.find((row) => row.id === id)?.unreleasedReason
    expect(reason(address.id)).toBe('address')
    expect(reason(carrier.id)).toBe('carrier')
    expect(reason(stock.id)).toBe('stock')
    const counts = await call('GET', '/orders/counts')
    expect(Number(counts.body.confirmedUnreleased)).toBeGreaterThanOrEqual(2)
    expect((counts.body.byStatus as Record<string, number>).AWAITING_STOCK).toBeGreaterThanOrEqual(1)
  })

  it('list/drawer confirm uses the same zone checks as the call screen', async () => {
    const pending = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 20,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client UR',
        customerPhone: '+21690111888',
        shippingCity: '',
        shippingAddress: '1 rue UR',
        shippingGov: 'Tunis',
        lines: [{ title: 'Article', quantity: 1, unitPrice: 20, mappingStatus: 'CUSTOM', lineType: 'CUSTOM' }],
      },
    })
    const refused = await call('PATCH', `/orders/${pending.id}/status`, { status: 'CONFIRMED', source: 'table' })
    expect(refused.status).toBe(400)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: pending.id } })).status).toBe(OrderStatus.PENDING)

    const drawer = await call('PATCH', `/orders/${pending.id}/status`, { status: 'CONFIRMED', source: 'drawer' })
    expect(drawer.status).toBe(400)

    await prisma.order.update({ where: { id: pending.id }, data: { shippingCity: 'La Marsa' } })
    const ok = await call('PATCH', `/orders/${pending.id}/status`, { status: 'CONFIRMED', source: 'table' })
    expect(ok.status).toBeLessThan(300)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: pending.id } })).status).toBe(OrderStatus.CONFIRMED)
  })
})
