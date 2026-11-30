import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'PackReady!2026Aa'
const ownerEmail = `pr.owner.${stamp}@example.com`
const barcode = `PR${stamp}`

describe('Validated packing hands the order to shipping', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let token = ''
  let orderId = ''

  async function call(method: string, path: string, body?: unknown) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: (text ? JSON.parse(text) : {}) as Record<string, unknown> }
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

    const tenant = await prisma.tenant.create({ data: { name: `PR ${stamp}`, slug: `pr-${stamp}` } })
    tenantId = tenant.id
    await prisma.tenantInventorySettings.create({
      data: { tenantId, wmsEnabled: true, wmsPackVerify: true },
    })
    const user = await prisma.user.create({
      data: {
        email: ownerEmail,
        passwordHash: await bcrypt.hash(password, 4),
        status: UserStatus.ACTIVE,
        tenantId,
      },
    })
    await prisma.membership.create({ data: { userId: user.id, tenantId, role: MembershipRole.OWNER } })

    const warehouse = await prisma.warehouse.create({
      data: { tenantId, name: 'Entrepôt PR', code: `PR-${stamp}`, isDefault: true },
    })
    const product = await prisma.product.create({ data: { tenantId, title: 'Mug PR' } })
    const variant = await prisma.variant.create({
      data: { tenantId, productId: product.id, title: 'Default Title', sku: `PR-${stamp}`, barcode },
    })
    orderId = (
      await prisma.order.create({
        data: {
          tenantId,
          source: 'manual',
          externalId: `pr-${stamp}`,
          externalNumber: `#PR${stamp.slice(-4)}`,
          status: OrderStatus.PACKING,
          currency: 'TND',
          total: 25,
          shippingFee: 7,
          isCod: true,
          customerName: 'Client PR',
          customerPhone: '+21690000001',
          shippingCity: 'La Marsa',
          shippingAddress: '1 rue test',
          shippingGov: 'Tunis',
          warehouseId: warehouse.id,
          lines: [
            { title: 'Mug PR', quantity: 1, unitPrice: 18, variantId: variant.id, productId: product.id },
          ],
        },
      })
    ).id

    const login = await call('POST', '/auth/login', { email: ownerEmail, password, cfTurnstileToken: 'test' })
    expect(login.status).toBeLessThan(400)
    token = String(login.body.access_token)
  })

  afterAll(async () => {
    await prisma.packVerificationLine.deleteMany({ where: { verification: { tenantId } } })
    await prisma.packVerification.deleteMany({ where: { tenantId } })
    await prisma.pickTask.deleteMany({ where: { tenantId } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { email: ownerEmail } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('scan + validate moves the order to Prêt à expédier and lists it outside any manifest', async () => {
    expect((await call('POST', `/inventory/wms/pack/${orderId}/start`)).status).toBeLessThan(300)
    const scan = await call('POST', `/inventory/wms/pack/${orderId}/scan`, { code: barcode })
    expect(scan.body.code).toBe('OK')

    const done = await call('POST', `/inventory/wms/pack/${orderId}/complete`)
    expect(done.status).toBeLessThan(300)
    expect(done.body.status).toBe('PASSED')

    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } })
    expect(order.status).toBe(OrderStatus.READY_TO_SHIP)

    const queue = await call('GET', '/inventory/wms/pack/queue')
    expect((queue.body.items as Array<{ id: string }>).map((o) => o.id)).not.toContain(orderId)

    const unassigned = await call('GET', '/shipping/manifests/unassigned-orders')
    expect(unassigned.status).toBe(200)
    expect((unassigned.body.items as Array<{ id: string }>).map((o) => o.id)).toContain(orderId)
  })

  it('validating again is idempotent', async () => {
    const again = await call('POST', `/inventory/wms/pack/${orderId}/complete`)
    expect(again.status).toBeLessThan(300)
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } })
    expect(order.status).toBe(OrderStatus.READY_TO_SHIP)
  })
})
