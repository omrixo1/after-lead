import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { phoneNormalizedOf } from '../orders/phone-normalized'
import { PERMISSION_PRESETS } from '../team/permissions'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'SamePhone!2026Aa'
const email = `sph.agent.${stamp}@example.com`
const otherEmail = `sph.other.${stamp}@example.com`

describe('No-contact outcome applies to every open order of the same phone', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let token = ''
  let otherToken = ''
  let userId = ''
  const orderIds: string[] = []

  async function call(method: string, path: string, body?: unknown, auth = token) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${auth}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {} }
  }

  async function login(loginEmail: string) {
    const res = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: loginEmail, password, cfTurnstileToken: 'test' }),
    })
    const json = (await res.json()) as { access_token?: string }
    return String(json.access_token)
  }

  async function seedOrder(tag: string, phone: string) {
    const n = orderIds.length
    const row = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        externalId: `sph-${stamp}-${tag}-${n}`,
        externalNumber: `#SPH${n}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 50,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client Test',
        customerPhone: phone,
        phoneNormalized: phoneNormalizedOf(phone),
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue test',
        shippingGov: 'Tunis',
        assignedUserId: userId,
        lines: [
          {
            title: 'Prod',
            quantity: 1,
            unitPrice: 43,
            mappingStatus: 'CUSTOM',
            lineType: 'CUSTOM',
          },
        ],
      },
    })
    orderIds.push(row.id)
    return row
  }

  async function claim(orderId: string) {
    const start = await call('POST', '/confirmation/session/start')
    expect(start.status).toBeLessThan(300)
    const next = await call('GET', `/confirmation/next?order=${encodeURIComponent(orderId)}`)
    expect(next.status).toBe(200)
    expect((next.body.order as { id?: string } | null)?.id).toBe(orderId)
    return next.body.order as { id: string; updatedAt?: string }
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

    tenantId = (await prisma.tenant.create({ data: { name: `SPH ${stamp}`, slug: `sph-${stamp}` } })).id
    await prisma.tenantConfirmationSettings.create({
      data: { tenantId, workdayStart: '00:00', workdayEnd: '23:59' },
    })
    await prisma.tenantOfferDefault.createMany({
      data: [
        { tenantId, units: 2, discountPct: 0 },
        { tenantId, units: 3, discountPct: 0 },
      ],
    })
    const hash = await bcrypt.hash(password, 4)
    const user = await prisma.user.create({
      data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId, fullName: 'sph.agent' },
    })
    userId = user.id
    await prisma.membership.create({ data: { userId, tenantId, role: MembershipRole.AGENT } })
    const other = await prisma.user.create({
      data: {
        email: otherEmail,
        passwordHash: hash,
        status: UserStatus.ACTIVE,
        tenantId,
        fullName: 'sph.other',
      },
    })
    await prisma.membership.create({ data: { userId: other.id, tenantId, role: MembershipRole.AGENT } })
    const team = await prisma.workTeam.create({
      data: { tenantId, name: 'Confirm', permissions: [...PERMISSION_PRESETS.confirmation_agent] },
    })
    await prisma.workTeamMember.createMany({
      data: [
        { teamId: team.id, userId },
        { teamId: team.id, userId: other.id },
      ],
    })
    token = await login(email)
    otherToken = await login(otherEmail)
  })

  afterAll(async () => {
    await prisma.confirmationAttempt.deleteMany({ where: { tenantId } })
    await prisma.confirmationLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationPhoneLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationSession.deleteMany({ where: { tenantId } })
    await prisma.tenantConfirmationSettings.deleteMany({ where: { tenantId } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.tenantOfferDefault.deleteMany({ where: { tenantId } })
    await prisma.workTeamMember.deleteMany({ where: { team: { tenantId } } })
    await prisma.workTeam.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  beforeEach(async () => {
    await prisma.confirmationLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationPhoneLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationSession.deleteMany({ where: { tenantId } })
    await prisma.confirmationAttempt.deleteMany({ where: { tenantId } })
    if (orderIds.length) {
      await prisma.order.updateMany({
        where: { id: { in: orderIds }, tenantId },
        data: { unreachableAt: new Date(), status: OrderStatus.CANCELLED, callbackAt: null },
      })
    }
  })

  it('Occupé on one order postpones every open same-phone order and next card is another phone', async () => {
    const shared = `+21698${stamp.slice(-6)}`
    const otherPhone = `+21697${stamp.slice(-6)}`
    const first = await seedOrder('a', shared)
    const sibling = await seedOrder('b', shared)
    const other = await seedOrder('c', otherPhone)

    const card = await claim(first.id)
    const out = await call('POST', '/confirmation/outcome', {
      outcome: 'busy',
      orderIds: [first.id],
      skipNext: true,
      clientMutationId: `sph-busy-${stamp}-${first.id}`,
      expectedUpdatedAt: card.updatedAt,
    })
    expect(out.status).toBeLessThan(300)

    const savedFirst = await prisma.order.findUniqueOrThrow({ where: { id: first.id } })
    const savedSibling = await prisma.order.findUniqueOrThrow({ where: { id: sibling.id } })
    expect(savedFirst.status).toBe(OrderStatus.POSTPONED)
    expect(savedSibling.status).toBe(OrderStatus.POSTPONED)
    expect(savedFirst.callbackAt).toBeTruthy()
    expect(savedSibling.callbackAt?.getTime()).toBe(savedFirst.callbackAt?.getTime())
    expect(savedSibling.attemptCount).toBe(savedFirst.attemptCount)

    const siblingHistory = await prisma.orderStatusHistory.findFirst({
      where: { orderId: sibling.id, toStatus: OrderStatus.POSTPONED },
      orderBy: { createdAt: 'desc' },
    })
    expect(siblingHistory?.reason).toMatch(/appliqué aux commandes du même numéro/)

    const next = await call('GET', '/confirmation/next')
    expect(next.status).toBe(200)
    expect((next.body.order as { id?: string } | null)?.id).toBe(other.id)

    await prisma.order.update({
      where: { id: sibling.id },
      data: { status: OrderStatus.PENDING, callbackAt: null, unreachableAt: null },
    })
    await call('POST', '/confirmation/session/start', undefined, otherToken)
    const otherNext = await call('GET', '/confirmation/next', undefined, otherToken)
    expect((otherNext.body.order as { id?: string } | null)?.id).not.toBe(sibling.id)
    expect((otherNext.body.order as { id?: string } | null)?.id).not.toBe(first.id)
  })

  it('Confirmé with Appliquer à toutes off changes only the current order', async () => {
    const shared = `+21696${stamp.slice(-6)}`
    const first = await seedOrder('d', shared)
    const sibling = await seedOrder('e', shared)

    const card = await claim(first.id)
    const out = await call('POST', '/confirmation/outcome', {
      outcome: 'confirmed',
      orderIds: [first.id],
      skipNext: true,
      clientMutationId: `sph-ok-${stamp}-${first.id}`,
      expectedUpdatedAt: card.updatedAt,
    })
    expect(out.status).toBeLessThan(300)

    const savedFirst = await prisma.order.findUniqueOrThrow({ where: { id: first.id } })
    const savedSibling = await prisma.order.findUniqueOrThrow({ where: { id: sibling.id } })
    expect(['CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL']).toContain(savedFirst.status)
    expect(savedSibling.status).toBe(OrderStatus.PENDING)
    expect(savedSibling.confirmedAt).toBeNull()
  })
})
