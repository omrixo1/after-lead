import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { PERMISSION_PRESETS } from '../team/permissions'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'LockSess!2026Aa'

describe('Confirmation lock ownership follows the agent, not the session id', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let agentToken = ''
  let agentTokenTab2 = ''
  let thiefToken = ''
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

  async function member(email: string) {
    const hash = await bcrypt.hash(password, 4)
    const user = await prisma.user.create({
      data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId, fullName: email.split('@')[0] },
    })
    await prisma.membership.create({ data: { userId: user.id, tenantId, role: MembershipRole.AGENT } })
    const team = await prisma.workTeam.create({
      data: { tenantId, name: `Team ${email}`, permissions: [...PERMISSION_PRESETS.confirmation_agent] },
    })
    await prisma.workTeamMember.create({ data: { teamId: team.id, userId: user.id } })
    return user.id
  }

  async function seedPending(tag: string) {
    const n = orderIds.length
    const row = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        externalId: `cls-${stamp}-${tag}-${n}`,
        externalNumber: `#CLS${n}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 50,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client Test',
        customerPhone: `+2168${String(30000000 + n).padStart(8, '0')}`,
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue test',
        shippingGov: 'Tunis',
        assignedUserId: agentUserId,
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

  async function claim(token: string) {
    const start = await call('POST', '/confirmation/session/start', undefined, token)
    expect(start.status).toBeLessThan(300)
    for (let i = 0; i < 8; i++) {
      const next = await call('GET', '/confirmation/next', undefined, token)
      expect(next.status).toBe(200)
      if (next.body.order) return next
      await new Promise((r) => setTimeout(r, 40))
    }
    return call('GET', '/confirmation/next', undefined, token)
  }

  async function currentSessionId() {
    const row = await prisma.confirmationSession.findFirst({
      where: { tenantId, agentUserId, endedAt: null },
      orderBy: { startedAt: 'desc' },
    })
    expect(row?.id).toBeTruthy()
    return row!.id
  }

  async function staleLock(orderId: string) {
    await prisma.$executeRawUnsafe(
      `UPDATE "ConfirmationLock" SET "sessionId" = $2 WHERE "orderId" = $1`,
      orderId,
      `stale-${stamp}`,
    )
    await prisma.$executeRawUnsafe(
      `UPDATE "ConfirmationPhoneLock" SET "sessionId" = $2 WHERE "tenantId" = $1`,
      tenantId,
      `stale-${stamp}`,
    )
  }

  async function modifyThenRecall(token: string, orderId: string, tag: string) {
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

    const patchedAddr = await call(
      'PATCH',
      `/confirmation/order/${orderId}`,
      { shippingAddress: '2 rue rappel', shippingCity: 'La Marsa', shippingGov: 'Tunis' },
      token,
    )
    expect(patchedAddr.status).toBe(200)

    const patchedFee = await call('PATCH', `/confirmation/order/${orderId}`, { shippingFee: 8 }, token)
    expect(patchedFee.status).toBe(200)

    const patchedNotes = await call(
      'PATCH',
      `/confirmation/order/${orderId}`,
      { internalNote: `note-${tag}`, deliveryNote: `livrer-${tag}` },
      token,
    )
    expect(patchedNotes.status).toBe(200)

    const stored = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    expect(Number(stored.shippingFee)).toBe(8)
    expect(stored.shippingAddress).toBe('2 rue rappel')
    expect(stored.internalNote).toBe(`note-${tag}`)

    const lock = await prisma.confirmationLock.findUnique({ where: { orderId } })
    expect(lock?.agentUserId).toBe(agentUserId)
    expect(lock?.sessionId).toBe(await currentSessionId())

    const callbackAt = new Date(Date.now() + 2 * 60 * 60_000).toISOString()
    const recall = await call(
      'POST',
      '/confirmation/outcome',
      {
        outcome: 'recall',
        recallPreset: 'custom',
        callbackAt,
        orderIds: [orderId],
        expectedUpdatedAt: stored.updatedAt.toISOString(),
        clientMutationId: `cls-${stamp}-${tag}`,
        skipNext: true,
      },
      token,
    )
    expect({ tag, step: 'recall', status: recall.status, message: recall.body.message }).toEqual({
      tag,
      step: 'recall',
      status: recall.status < 300 ? recall.status : 200,
      message: recall.body.message,
    })
    expect(recall.status).toBeLessThan(300)
    const after = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    expect(after.status).toBe(OrderStatus.POSTPONED)
    expect(after.callbackAt).toBeTruthy()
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

    tenantId = (await prisma.tenant.create({ data: { name: `CLS ${stamp}`, slug: `cls-${stamp}` } })).id
    await prisma.tenantConfirmationSettings.create({
      data: { tenantId, workdayStart: '00:00', workdayEnd: '23:59' },
    })
    await prisma.tenantOfferDefault.createMany({
      data: [
        { tenantId, units: 2, discountPct: 0 },
        { tenantId, units: 3, discountPct: 0 },
      ],
    })
    agentUserId = await member(`cls.agent.${stamp}@example.com`)
    await member(`cls.thief.${stamp}@example.com`)
    productId = (await prisma.product.create({ data: { tenantId, title: 'Prod' } })).id
    variantId = (
      await prisma.variant.create({ data: { tenantId, productId, title: 'Default Title', price: 43 } })
    ).id
    agentToken = await login(`cls.agent.${stamp}@example.com`)
    agentTokenTab2 = await login(`cls.agent.${stamp}@example.com`)
    thiefToken = await login(`cls.thief.${stamp}@example.com`)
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
      where: { email: { in: [`cls.agent.${stamp}@example.com`, `cls.thief.${stamp}@example.com`] } },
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

  it('(a) one tab: claim, Modifier, Rappeler with a date', async () => {
    const order = await seedPending('a')
    const claimed = await claim(agentToken)
    expect((claimed.body.order as { id: string }).id).toBe(order.id)
    await modifyThenRecall(agentToken, order.id, 'a')
  })

  it('(b) two tabs: stale sessionId still lets the owner Modifier and Rappeler', async () => {
    const order = await seedPending('b')
    const claimed = await claim(agentToken)
    expect((claimed.body.order as { id: string }).id).toBe(order.id)
    const tab2 = await call('POST', '/confirmation/session/start', undefined, agentTokenTab2)
    expect(tab2.status).toBeLessThan(300)
    await staleLock(order.id)
    const opened = await call('GET', `/confirmation/next?order=${encodeURIComponent(order.id)}`, undefined, agentTokenTab2)
    expect(opened.status).toBe(200)
    const beat = await call('POST', '/confirmation/heartbeat', { orderId: order.id }, agentTokenTab2)
    expect(beat.status).toBeLessThan(300)
    await modifyThenRecall(agentTokenTab2, order.id, 'b')
  })

  it('(c) pause then resume, then Modifier and Rappeler', async () => {
    const order = await seedPending('c')
    const claimed = await claim(agentToken)
    expect((claimed.body.order as { id: string }).id).toBe(order.id)
    const paused = await call('POST', '/confirmation/session/pause', { pauseReason: 'break' }, agentToken)
    expect(paused.status).toBeLessThan(300)
    const resumed = await call('POST', '/confirmation/session/resume', undefined, agentToken)
    expect(resumed.status).toBeLessThan(300)
    const again = await claim(agentToken)
    expect((again.body.order as { id: string }).id).toBe(order.id)
    await modifyThenRecall(agentToken, order.id, 'c')
  })

  it('(d) reload mid-call with a stale lock sessionId', async () => {
    const order = await seedPending('d')
    const claimed = await claim(agentToken)
    expect((claimed.body.order as { id: string }).id).toBe(order.id)
    await staleLock(order.id)
    const session = await call('GET', '/confirmation/session', undefined, agentToken)
    expect(session.status).toBe(200)
    expect(session.body.currentOrderId).toBe(order.id)
    const opened = await call('POST', '/confirmation/search/open', { orderId: order.id }, agentToken)
    expect(opened.status).toBeLessThan(300)
    const lockAfterOpen = await prisma.confirmationLock.findUnique({ where: { orderId: order.id } })
    expect(lockAfterOpen?.sessionId).toBe(await currentSessionId())
    await modifyThenRecall(agentToken, order.id, 'd')
  })

  it('(e) session ended and restarted while holding the lock', async () => {
    const order = await seedPending('e')
    const claimed = await claim(agentToken)
    expect((claimed.body.order as { id: string }).id).toBe(order.id)
    const oldSession = await currentSessionId()
    await prisma.confirmationSession.update({
      where: { id: oldSession },
      data: { endedAt: new Date() },
    })
    const lockBefore = await prisma.confirmationLock.findUnique({ where: { orderId: order.id } })
    expect(lockBefore?.agentUserId).toBe(agentUserId)
    expect(lockBefore?.sessionId).toBe(oldSession)
    const restarted = await call('POST', '/confirmation/session/start', undefined, agentToken)
    expect(restarted.status).toBeLessThan(300)
    const newSession = await currentSessionId()
    expect(newSession).not.toBe(oldSession)
    await modifyThenRecall(agentToken, order.id, 'e')
  })

  it('an expired lock with nobody else on it is re-acquired and the write succeeds', async () => {
    const order = await seedPending('expired')
    const claimed = await claim(agentToken)
    expect((claimed.body.order as { id: string }).id).toBe(order.id)
    await prisma.$executeRawUnsafe(
      `UPDATE "ConfirmationLock" SET "expiresAt" = NOW() - INTERVAL '1 second' WHERE "orderId" = $1`,
      order.id,
    )
    await prisma.$executeRawUnsafe(
      `UPDATE "ConfirmationPhoneLock" SET "expiresAt" = NOW() - INTERVAL '1 second' WHERE "tenantId" = $1`,
      tenantId,
    )
    const patch = await call(
      'PATCH',
      `/confirmation/order/${order.id}`,
      { internalNote: 'reacquired' },
      agentToken,
    )
    expect(patch.status).toBe(200)
    const live = await prisma.$queryRawUnsafe<Array<{ live: boolean; agentUserId: string }>>(
      `SELECT ("expiresAt" > NOW()) AS live, "agentUserId" FROM "ConfirmationLock" WHERE "orderId" = $1`,
      order.id,
    )
    expect(live[0]?.agentUserId).toBe(agentUserId)
    expect(live[0]?.live).toBe(true)
  })

  it('a lock taken by another agent still returns 409 reprise par X', async () => {
    const order = await seedPending('thief')
    const claimed = await claim(agentToken)
    expect((claimed.body.order as { id: string }).id).toBe(order.id)
    await prisma.$executeRawUnsafe(
      `UPDATE "ConfirmationLock" SET "expiresAt" = NOW() - INTERVAL '1 second' WHERE "orderId" = $1`,
      order.id,
    )
    await prisma.$executeRawUnsafe(
      `UPDATE "ConfirmationPhoneLock" SET "expiresAt" = NOW() - INTERVAL '1 second' WHERE "tenantId" = $1`,
      tenantId,
    )
    await call('POST', '/confirmation/session/start', undefined, thiefToken)
    const stolen = await call('GET', '/confirmation/next', undefined, thiefToken)
    expect((stolen.body.order as { id: string }).id).toBe(order.id)

    const patch = await call(
      'PATCH',
      `/confirmation/order/${order.id}`,
      { internalNote: 'stolen' },
      agentToken,
    )
    expect(patch.status).toBe(409)
    expect(String(patch.body.messageCode ?? '')).toBe('confirmation.orderTakenBy')
    expect(String(patch.body.message ?? '')).toMatch(/reprise par/i)

    const recall = await call(
      'POST',
      '/confirmation/outcome',
      {
        outcome: 'recall',
        recallPreset: 'custom',
        callbackAt: new Date(Date.now() + 3_600_000).toISOString(),
        orderIds: [order.id],
        clientMutationId: `cls-${stamp}-stolen`,
      },
      agentToken,
    )
    expect(recall.status).toBe(409)
    expect(String(recall.body.message ?? '')).toMatch(/reprise par/i)
  })
})
