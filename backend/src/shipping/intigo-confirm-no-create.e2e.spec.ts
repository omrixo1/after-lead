import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { IntigoService } from './intigo/intigo.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'IntigoConfirm!2026Aa'
const ownerEmail = `intigo.confirm.${stamp}@example.com`

describe('Confirm does not create an Intigo parcel', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let ownerToken = ''
  let orderId = ''

  async function call(method: string, path: string, body?: unknown, token?: string) {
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
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
    await app.init()
    await app.listen(0)
    const address = app.getHttpServer().address()
    if (!address || typeof address === 'string') throw new Error('Port de test introuvable')
    base = `http://127.0.0.1:${address.port}`

    tenantId = (await prisma.tenant.create({ data: { name: `Intigo confirm ${stamp}`, slug: `icf-${stamp}` } })).id
    await prisma.tenantConfirmationSettings.create({
      data: { tenantId, workdayStart: '00:00', workdayEnd: '23:59' },
    })
    await prisma.tenantInventorySettings.create({
      data: { tenantId, reservationMode: 'PARCEL_ONLY', warehouseReleaseMode: 'MANUAL' },
    })
    const warehouse = await prisma.warehouse.create({
      data: { tenantId, name: 'Principal', code: `ICF-${stamp}`, isDefault: true },
    })
    const account = await prisma.carrierAccount.create({
      data: {
        tenantId,
        carrierKey: 'intigo',
        name: 'Intigo',
        credentialsEnc: 'enc:{"apiKey":"test-key"}',
        settingsJson: { pickupByWarehouse: { [warehouse.id]: 1 } },
        isDefault: true,
        active: true,
      },
    })
    await prisma.tenantShippingSettings.create({
      data: { tenantId, defaultCarrierAccountId: account.id },
    })

    const hash = await bcrypt.hash(password, 4)
    const owner = await prisma.user.create({
      data: { email: ownerEmail, passwordHash: hash, status: UserStatus.ACTIVE, tenantId, fullName: 'Owner' },
    })
    await prisma.membership.create({ data: { userId: owner.id, tenantId, role: MembershipRole.OWNER } })

    const login = await call('POST', '/auth/login', { email: ownerEmail, password, cfTurnstileToken: 'test' })
    expect(login.status).toBeLessThan(400)
    ownerToken = String(login.body.access_token)

    const order = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        externalId: `icf-${stamp}`,
        externalNumber: `#ICF${stamp.slice(-4)}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 50,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client Test',
        customerPhone: `+2169${stamp.slice(-8)}`,
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue test',
        shippingGov: 'Tunis',
        warehouseId: warehouse.id,
        lines: [{ title: 'Prod', quantity: 1, unitPrice: 43, mappingStatus: 'CUSTOM', lineType: 'CUSTOM' }],
      },
    })
    orderId = order.id
  })

  afterAll(async () => {
    await prisma.confirmationAttempt.deleteMany({ where: { tenantId } })
    await prisma.confirmationLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationPhoneLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationSession.deleteMany({ where: { tenantId } })
    await prisma.tenantConfirmationSettings.deleteMany({ where: { tenantId } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.tenantShippingSettings.deleteMany({ where: { tenantId } })
    await prisma.carrierAccount.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { email: ownerEmail } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('confirming an order creates no parcel and does not call Intigo', async () => {
    const intigo = app.get(IntigoService)
    const createSpy = jest.spyOn(intigo, 'createParcelsForOrders')

    await call('POST', '/confirmation/session/start', undefined, ownerToken)
    const claimed = await call('GET', `/confirmation/next?order=${encodeURIComponent(orderId)}`, undefined, ownerToken)
    expect(claimed.status).toBe(200)
    const card = claimed.body.order as { id: string; updatedAt?: string } | null
    expect(card?.id).toBe(orderId)

    const confirmed = await call(
      'POST',
      '/confirmation/outcome',
      {
        outcome: 'confirmed',
        orderIds: [orderId],
        expectedUpdatedAt: card?.updatedAt,
        clientMutationId: `icf-${stamp}`,
        skipNext: true,
      },
      ownerToken,
    )
    expect(confirmed.status).toBeLessThan(300)

    await new Promise((r) => setTimeout(r, 250))

    const saved = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    expect(saved.status).toBe(OrderStatus.CONFIRMED)
    expect(saved.releasedToWarehouseAt).toBeNull()
    expect(saved.trackingNumber).toBeNull()
    expect(saved.shipmentLastError).toBeNull()
    expect(saved.carrier === 'intigo' && saved.trackingNumber).toBeFalsy()
    expect(createSpy).not.toHaveBeenCalled()
    createSpy.mockRestore()
  })
})
