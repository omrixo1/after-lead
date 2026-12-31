import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { PERMISSION_PRESETS } from '../team/permissions'
import { HEARTBEAT_INTERVAL_MS } from './confirmation.types'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'SearchOpen!2026Aa'

describe('Confirmation search-open keeps future callback / retry orders editable', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let agentToken = ''
  let otherToken = ''
  let supervisorToken = ''
  let agentUserId = ''
  let productId = ''
  let variantId = ''
  const orderIds: string[] = []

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

  async function login(email: string) {
    const res = await call('POST', '/auth/login', { email, password, cfTurnstileToken: 'test' })
    expect(res.status).toBeLessThan(400)
    return String(res.body.access_token)
  }

  async function member(email: string, preset: keyof typeof PERMISSION_PRESETS, role: MembershipRole) {
    const hash = await bcrypt.hash(password, 4)
    const user = await prisma.user.create({
      data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId, fullName: email.split('@')[0] },
    })
    await prisma.membership.create({ data: { userId: user.id, tenantId, role } })
    const team = await prisma.workTeam.create({
      data: { tenantId, name: `Team ${email}`, permissions: [...PERMISSION_PRESETS[preset]] },
    })
    await prisma.workTeamMember.create({ data: { teamId: team.id, userId: user.id } })
    return user.id
  }

  async function seedOrder(
    tag: string,
    data: {
      status?: OrderStatus
      callbackAt?: Date | null
      attemptCount?: number
      unreachableAt?: Date | null
      assignedUserId?: string
    } = {},
  ) {
    const n = orderIds.length
    const row = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        externalId: `cso-${stamp}-${tag}-${n}`,
        externalNumber: `#CSO${n}`,
        status: data.status ?? OrderStatus.PENDING,
        currency: 'TND',
        total: 50,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client Test',
        customerPhone: `+2167${String(40000000 + n).padStart(8, '0')}`,
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue test',
        shippingGov: 'Tunis',
        assignedUserId: data.assignedUserId ?? agentUserId,
        callbackAt: data.callbackAt ?? null,
        attemptCount: data.attemptCount ?? 0,
        unreachableAt: data.unreachableAt ?? null,
        lines: [
          {
            title: 'Prod',
            quantity: 1,
            unitPrice: 43,
            variantId,
            productId,
            mappingStatus: 'MAPPED',
          },
        ],
      },
    })
    orderIds.push(row.id)
    return row
  }

  async function startSession(token: string) {
    const start = await call('POST', '/confirmation/session/start', undefined, token)
    expect(start.status).toBeLessThan(300)
  }

  async function patchCallScreen(token: string, orderId: string, tag: string) {
    const patchedLines = await call(
      'PATCH',
      `/confirmation/order/${orderId}`,
      { offerChange: { lineIndex: 0, units: 2 } },
      token,
    )
    expect({ tag, step: 'lines', status: patchedLines.status, message: patchedLines.body.message }).toEqual({
      tag,
      step: 'lines',
      status: 200,
      message: patchedLines.body.message,
    })
    expect((await call('PATCH', `/confirmation/order/${orderId}`, { shippingAddress: '2 rue rappel', shippingCity: 'La Marsa', shippingGov: 'Tunis' }, token)).status).toBe(200)
    expect((await call('PATCH', `/confirmation/order/${orderId}`, { shippingFee: 8 }, token)).status).toBe(200)
    expect((await call('PATCH', `/confirmation/order/${orderId}`, { internalNote: `note-${tag}`, deliveryNote: `livrer-${tag}` }, token)).status).toBe(200)
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    expect(Number(stored.shippingFee)).toBe(8)
    expect(stored.shippingAddress).toBe('2 rue rappel')
    expect(stored.internalNote).toBe(`note-${tag}`)
    return stored
  }

  async function keepLockThroughHeartbeats(token: string, orderId: string) {
    const beats = Math.ceil((5 * 60 * 1000) / HEARTBEAT_INTERVAL_MS)
    for (let i = 0; i < beats; i++) {
      const beat = await call('POST', '/confirmation/heartbeat', { orderId }, token)
      expect({ i, status: beat.status, dropped: beat.body.dropped, current: beat.body.current }).toEqual({
        i,
        status: beat.status < 300 ? beat.status : 200,
        dropped: beat.body.dropped,
        current: beat.body.current,
      })
      expect(beat.status).toBeLessThan(300)
      expect(beat.body.dropped).toBeFalsy()
      const current = beat.body.current as { status?: string } | null
      expect(current?.status).not.toBe('lost')
    }
    const live = await prisma.$queryRawUnsafe<Array<{ live: boolean; agentUserId: string }>>(
      `SELECT ("expiresAt" > NOW()) AS live, "agentUserId" FROM "ConfirmationLock" WHERE "orderId" = $1`,
      orderId,
    )
    expect(live[0]?.agentUserId).toBe(agentUserId)
    expect(live[0]?.live).toBe(true)
    const session = await call('GET', '/confirmation/session', undefined, token)
    expect(session.status).toBe(200)
    expect(session.body.currentOrderId).toBe(orderId)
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

    tenantId = (await prisma.tenant.create({ data: { name: `CSO ${stamp}`, slug: `cso-${stamp}` } })).id
    await prisma.tenantConfirmationSettings.create({
      data: { tenantId, workdayStart: '00:00', workdayEnd: '23:59' },
    })
    await prisma.tenantOfferDefault.createMany({
      data: [
        { tenantId, units: 2, discountPct: 0 },
        { tenantId, units: 3, discountPct: 0 },
      ],
    })
    agentUserId = await member(`cso.agent.${stamp}@example.com`, 'confirmation_agent', MembershipRole.AGENT)
    await member(`cso.other.${stamp}@example.com`, 'confirmation_supervisor', MembershipRole.AGENT)
    await member(`cso.super.${stamp}@example.com`, 'confirmation_supervisor', MembershipRole.AGENT)
    productId = (await prisma.product.create({ data: { tenantId, title: 'Prod' } })).id
    variantId = (
      await prisma.variant.create({ data: { tenantId, productId, title: 'Default Title', price: 43 } })
    ).id
    agentToken = await login(`cso.agent.${stamp}@example.com`)
    otherToken = await login(`cso.other.${stamp}@example.com`)
    supervisorToken = await login(`cso.super.${stamp}@example.com`)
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
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.workTeamMember.deleteMany({ where: { team: { tenantId } } })
    await prisma.workTeam.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({
      where: {
        email: {
          in: [
            `cso.agent.${stamp}@example.com`,
            `cso.other.${stamp}@example.com`,
            `cso.super.${stamp}@example.com`,
          ],
        },
      },
    })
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

  it('À rappeler for tomorrow, opened via search, is editable and keeps the lock through 5 min of heartbeats', async () => {
    const order = await seedOrder('tomorrow', {
      status: OrderStatus.POSTPONED,
      callbackAt: new Date(Date.now() + 24 * 60 * 60_000),
      attemptCount: 1,
    })
    await startSession(agentToken)
    const opened = await call('POST', '/confirmation/search/open', { orderId: order.id }, agentToken)
    expect({ status: opened.status, readOnly: opened.body.readOnly, message: opened.body.message }).toEqual({
      status: opened.status < 300 ? opened.status : 200,
      readOnly: false,
      message: opened.body.message,
    })
    expect(opened.status).toBeLessThan(300)
    expect(opened.body.readOnly).toBe(false)
    const afterOpen = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(afterOpen.callbackAt).toBeNull()
    expect(afterOpen.attemptCount).toBe(1)
    const lock = await prisma.confirmationLock.findUnique({ where: { orderId: order.id } })
    expect(lock?.agentUserId).toBe(agentUserId)

    await keepLockThroughHeartbeats(agentToken, order.id)
    const stored = await patchCallScreen(agentToken, order.id, 'tomorrow')
    const confirmed = await call(
      'POST',
      '/confirmation/outcome',
      {
        outcome: 'confirmed',
        orderIds: [order.id],
        expectedUpdatedAt: stored.updatedAt.toISOString(),
        clientMutationId: `cso-${stamp}-tomorrow`,
        skipNext: true,
      },
      agentToken,
    )
    expect({ status: confirmed.status, message: confirmed.body.message }).toEqual({
      status: confirmed.status < 300 ? confirmed.status : 200,
      message: confirmed.body.message,
    })
    expect(confirmed.status).toBeLessThan(300)
    const saved = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(['CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'PACKING']).toContain(saved.status)
    expect(saved.attemptCount).toBe(1)
  })

  it('Injoignable with the next retry in 2 h, opened via search, is editable and keeps the lock', async () => {
    const order = await seedOrder('retry', {
      status: OrderStatus.POSTPONED,
      callbackAt: new Date(Date.now() + 2 * 60 * 60_000),
      attemptCount: 2,
    })
    await startSession(agentToken)
    const opened = await call('POST', '/confirmation/search/open', { orderId: order.id }, agentToken)
    expect(opened.status).toBeLessThan(300)
    expect(opened.body.readOnly).toBe(false)
    const afterOpen = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(afterOpen.callbackAt).toBeNull()
    expect(afterOpen.attemptCount).toBe(2)

    await keepLockThroughHeartbeats(agentToken, order.id)
    const stored = await patchCallScreen(agentToken, order.id, 'retry')
    const callbackAt = new Date(Date.now() + 3 * 60 * 60_000).toISOString()
    const recall = await call(
      'POST',
      '/confirmation/outcome',
      {
        outcome: 'recall',
        recallPreset: 'custom',
        callbackAt,
        orderIds: [order.id],
        expectedUpdatedAt: stored.updatedAt.toISOString(),
        clientMutationId: `cso-${stamp}-retry`,
        skipNext: true,
      },
      agentToken,
    )
    expect({ status: recall.status, message: recall.body.message }).toEqual({
      status: recall.status < 300 ? recall.status : 200,
      message: recall.body.message,
    })
    expect(recall.status).toBeLessThan(300)
    const saved = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(saved.status).toBe(OrderStatus.POSTPONED)
    expect(saved.callbackAt).toBeTruthy()
    expect(saved.attemptCount).toBe(2)
  })

  it('a confirmed order opened via search stays read-only; confirmed-edit still applies', async () => {
    const order = await seedOrder('confirmed', { status: OrderStatus.CONFIRMED })
    await prisma.order.update({
      where: { id: order.id },
      data: { confirmedAt: new Date(), assignedUserId: agentUserId },
    })
    await startSession(agentToken)
    const opened = await call('POST', '/confirmation/search/open', { orderId: order.id }, agentToken)
    expect(opened.status).toBeLessThan(300)
    expect(opened.body.readOnly).toBe(true)
    expect(opened.body.heldBy).toBeNull()
    const lock = await prisma.confirmationLock.findUnique({ where: { orderId: order.id } })
    expect(lock).toBeNull()

    const callPatch = await call(
      'PATCH',
      `/confirmation/order/${order.id}`,
      { internalNote: 'should-not-write' },
      agentToken,
    )
    expect(callPatch.status).toBeGreaterThanOrEqual(400)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).internalNote).toBeNull()

    const edited = await call(
      'PATCH',
      `/orders/${order.id}/address`,
      { shippingAddress: '9 rue confirmée', shippingCity: 'La Marsa', shippingGov: 'Tunis' },
      supervisorToken,
    )
    expect({ status: edited.status, message: edited.body.message }).toEqual({
      status: edited.status < 300 ? edited.status : 200,
      message: edited.body.message,
    })
    expect(edited.status).toBeLessThan(300)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).shippingAddress).toBe('9 rue confirmée')
  })

  it('an order held by another agent opens read-only with the holder name', async () => {
    const order = await seedOrder('held', {
      status: OrderStatus.POSTPONED,
      callbackAt: new Date(Date.now() + 24 * 60 * 60_000),
    })
    await startSession(agentToken)
    const first = await call('POST', '/confirmation/search/open', { orderId: order.id }, agentToken)
    expect(first.status).toBeLessThan(300)
    expect(first.body.readOnly).toBe(false)

    await startSession(otherToken)
    const opened = await call('POST', '/confirmation/search/open', { orderId: order.id }, otherToken)
    expect(opened.status).toBeLessThan(300)
    expect(opened.body.readOnly).toBe(true)
    expect(String(opened.body.heldBy ?? '')).toMatch(/cso\.agent/i)
    const lock = await prisma.confirmationLock.findUnique({ where: { orderId: order.id } })
    expect(lock?.agentUserId).toBe(agentUserId)
  })

  it('a due Rappeler / Injoignable order served by the queue is fully editable', async () => {
    const order = await seedOrder('due', {
      status: OrderStatus.POSTPONED,
      callbackAt: new Date(Date.now() - 60_000),
      attemptCount: 1,
    })
    await startSession(agentToken)
    let claimed: { status: number; body: Record<string, unknown> } | null = null
    for (let i = 0; i < 8; i++) {
      claimed = await call('GET', '/confirmation/next', undefined, agentToken)
      expect(claimed.status).toBe(200)
      if (claimed.body.order) break
      await new Promise((r) => setTimeout(r, 40))
    }
    expect((claimed?.body.order as { id?: string } | null)?.id).toBe(order.id)
    await patchCallScreen(agentToken, order.id, 'due')
  })
})
