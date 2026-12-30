import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus, WarehouseZoneType } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'PermAlign!2026Aa'
const emails = {
  returns: `pa.returns.${stamp}@example.com`,
  returnsView: `pa.returnsview.${stamp}@example.com`,
  finance: `pa.finance.${stamp}@example.com`,
  labels: `pa.labels.${stamp}@example.com`,
}

/**
 * Permissions alignées entre l’écran et l’API : chaque rôle peut utiliser
 * l’écran qu’on lui montre, sans rien de plus.
 */
describe('Permission alignment (returns scan, payables, labels)', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let warehouseId = ''
  const tokens: Record<keyof typeof emails, string> = { returns: '', returnsView: '', finance: '', labels: '' }

  async function call(method: string, path: string, body: unknown, token: string) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: (text ? JSON.parse(text) : {}) as Record<string, unknown> }
  }

  async function member(email: string, permissions: string[]) {
    const hash = await bcrypt.hash(password, 4)
    const user = await prisma.user.create({
      data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId },
    })
    await prisma.membership.create({ data: { userId: user.id, tenantId, role: MembershipRole.AGENT } })
    const team = await prisma.workTeam.create({ data: { tenantId, name: `Team ${email}`, permissions } })
    await prisma.workTeamMember.create({ data: { teamId: team.id, userId: user.id } })
    const res = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, cfTurnstileToken: 'test' }),
    })
    const json = (await res.json()) as { access_token: string }
    return json.access_token
  }

  async function returnInTransit(n: string) {
    const order = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        externalId: `pa-${stamp}-${n}`,
        externalNumber: `#PA${stamp.slice(-4)}${n}`,
        status: OrderStatus.RETURN_IN_TRANSIT,
        currency: 'TND',
        total: 50,
        isCod: true,
        customerName: 'Client Test',
        customerPhone: '+21690000001',
        shippingCity: 'La Marsa',
        shippingGov: 'Tunis',
        shippingAddress: '1 rue test',
        lines: [],
      },
    })
    return order.id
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

    const tenant = await prisma.tenant.create({ data: { name: `PA ${stamp}`, slug: `pa-${stamp}` } })
    tenantId = tenant.id
    await prisma.tenantInventorySettings.create({ data: { tenantId, wmsEnabled: true } })
    const wh = await prisma.warehouse.create({ data: { tenantId, name: 'Principal', isDefault: true, code: `PA-${stamp}` } })
    warehouseId = wh.id
    await prisma.warehouseZone.create({
      data: { tenantId, warehouseId, type: WarehouseZoneType.STORAGE, name: 'Stock' },
    })

    tokens.returns = await member(emails.returns, ['returns.view', 'returns.manage'])
    tokens.returnsView = await member(emails.returnsView, ['returns.view'])
    tokens.finance = await member(emails.finance, ['finance.payables'])
    tokens.labels = await member(emails.labels, ['shipping.print', 'warehouse.prep.view'])
  })

  afterAll(async () => {
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId } })
    await prisma.workTeamMember.deleteMany({ where: { team: { tenantId } } })
    await prisma.workTeam.deleteMany({ where: { tenantId } })
    const users = await prisma.user.findMany({ where: { email: { in: Object.values(emails) } }, select: { id: true } })
    const ids = users.map((u) => u.id)
    await prisma.authSession.deleteMany({ where: { userId: { in: ids } } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { id: { in: ids } } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('« Retours › Gérer » can verify and receive returns at the scan station', async () => {
    const orderId = await returnInTransit('1')
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    const verify = await call('POST', '/shipping/scan/returns/verify', { raw: order.externalNumber }, tokens.returns)
    expect(verify.status).toBe(200)

    const received = await call('POST', '/shipping/scan/returns/receive', { orderIds: [orderId] }, tokens.returns)
    expect(received.status).toBe(201)
    expect((received.body.ok as unknown[]).length).toBe(1)
    const after = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } })
    expect(after.status).toBe(OrderStatus.RETURNED)
  })

  it('« Retours › Gérer » gets no other scan action', async () => {
    const orderId = await returnInTransit('2')
    const batch = await call('POST', '/shipping/scan/batch', { action: 'mark_ready', orderIds: [orderId] }, tokens.returns)
    expect(batch.status).toBe(403)
    const verify = await call('POST', '/shipping/scan/verify', { raw: 'x', context: 'pack' }, tokens.returns)
    expect(verify.status).toBe(403)
  })

  it('« Retours › Voir » alone cannot receive returns', async () => {
    const orderId = await returnInTransit('3')
    const res = await call('POST', '/shipping/scan/returns/receive', { orderIds: [orderId] }, tokens.returnsView)
    expect(res.status).toBe(403)
  })

  it('« Finance › Voir » can read supplier payables', async () => {
    expect((await call('GET', '/finance/payables', undefined, tokens.finance)).status).toBe(200)
    expect((await call('GET', '/finance/payables', undefined, tokens.returnsView)).status).toBe(403)
  })

  it('« WMS › Étiquettes » can load what the labels page needs', async () => {
    expect((await call('GET', '/inventory/wms/my-warehouses', undefined, tokens.labels)).status).toBe(200)
    expect(
      (await call('GET', `/inventory/wms/warehouses/${warehouseId}/tree`, undefined, tokens.labels)).status,
    ).toBe(200)
    expect((await call('GET', '/inventory/wms/my-warehouses', undefined, tokens.returnsView)).status).toBe(403)
  })
})
