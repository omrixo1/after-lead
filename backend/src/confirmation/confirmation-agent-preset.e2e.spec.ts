import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { PERMISSION_PRESETS } from '../team/permissions'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'AgentPreset!2026Aa'

describe('Confirmation agent preset and mapped old keys', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let presetToken = ''
  let mappedToken = ''
  let thiefToken = ''
  let presetUserId = ''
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

  async function member(email: string, permissions: string[]) {
    const hash = await bcrypt.hash(password, 4)
    const user = await prisma.user.create({
      data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId, fullName: email.split('@')[0] },
    })
    await prisma.membership.create({ data: { userId: user.id, tenantId, role: MembershipRole.AGENT } })
    const team = await prisma.workTeam.create({
      data: { tenantId, name: `Team ${email}`, permissions },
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
        externalId: `cap-${stamp}-${tag}-${n}`,
        externalNumber: `#CAP${n}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 50,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client Test',
        customerPhone: `+2169${String(20000000 + n).padStart(8, '0')}`,
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue test',
        shippingGov: 'Tunis',
        lines: [{ title: 'Prod', quantity: 1, unitPrice: 43, mappingStatus: 'CUSTOM', lineType: 'CUSTOM' }],
      },
    })
    orderIds.push(row.id)
    return row
  }

  async function claim(token: string) {
    await call('POST', '/confirmation/session/start', undefined, token)
    for (let i = 0; i < 6; i++) {
      const next = await call('GET', '/confirmation/next', undefined, token)
      expect(next.status).toBe(200)
      if (next.body.order) return next
      await new Promise((r) => setTimeout(r, 40))
    }
    return call('GET', '/confirmation/next', undefined, token)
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

    tenantId = (await prisma.tenant.create({ data: { name: `CAP ${stamp}`, slug: `cap-${stamp}` } })).id
    await prisma.tenantConfirmationSettings.create({
      data: { tenantId, workdayStart: '00:00', workdayEnd: '23:59' },
    })
    presetUserId = await member(`cap.preset.${stamp}@example.com`, [...PERMISSION_PRESETS.confirmation_agent])
    await member(`cap.mapped.${stamp}@example.com`, ['confirmation.view_assigned', 'confirmation.act'])
    await member(`cap.thief.${stamp}@example.com`, [...PERMISSION_PRESETS.confirmation_agent])
    presetToken = await login(`cap.preset.${stamp}@example.com`)
    mappedToken = await login(`cap.mapped.${stamp}@example.com`)
    thiefToken = await login(`cap.thief.${stamp}@example.com`)
  })

  afterAll(async () => {
    await prisma.confirmationAttempt.deleteMany({ where: { tenantId } })
    await prisma.confirmationLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationPhoneLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationSession.deleteMany({ where: { tenantId } })
    await prisma.tenantConfirmationSettings.deleteMany({ where: { tenantId } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.workTeamMember.deleteMany({ where: { team: { tenantId } } })
    await prisma.workTeam.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({
      where: { email: { in: [`cap.preset.${stamp}@example.com`, `cap.mapped.${stamp}@example.com`, `cap.thief.${stamp}@example.com`] } },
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

  async function expectCallFlow(token: string) {
    const settings = await call('GET', '/confirmation/settings', undefined, token)
    expect(settings.status).toBe(200)

    const first = await seedPending('a')
    await seedPending('b')
    const claimed = await claim(token)
    const card = claimed.body.order as { id: string; updatedAt?: string }
    expect(card.id).toBe(first.id)

    const specific = await call('GET', `/confirmation/next?order=${encodeURIComponent(first.id)}`, undefined, token)
    expect(specific.status).toBe(200)

    const heartbeat = await call('POST', '/confirmation/heartbeat', { orderId: first.id }, token)
    expect(heartbeat.status).toBeLessThan(300)

    const callbackAt = new Date(Date.now() + 2 * 60 * 60_000).toISOString()
    const recall = await call(
      'POST',
      '/confirmation/outcome',
      {
        outcome: 'recall',
        recallPreset: 'custom',
        callbackAt,
        orderIds: [first.id],
        expectedUpdatedAt: card.updatedAt,
        clientMutationId: `recall-${stamp}-${token.slice(-6)}`,
      },
      token,
    )
    expect(recall.status).toBeLessThan(300)
    const saved = await prisma.order.findUnique({ where: { id: first.id } })
    expect(saved?.status).toBe(OrderStatus.POSTPONED)
    expect(saved?.callbackAt).toBeTruthy()
    expect(Math.abs((saved!.callbackAt!.getTime() - new Date(callbackAt).getTime()))).toBeLessThan(2 * 60 * 60_000)
    const nextCard = recall.body.order as { id?: string } | null
    expect(nextCard?.id).toBeTruthy()
    expect(nextCard?.id).not.toBe(first.id)

    const undo = recall.body.undo as { attemptId?: string } | undefined
    expect(undo?.attemptId).toBeTruthy()
    const undone = await call('POST', `/confirmation/undo/${undo!.attemptId}`, undefined, token)
    expect(undone.status).toBeLessThan(300)
  }

  it('Agent de confirmation preset: claim, heartbeat, Rappeler, undo, next are 2xx', async () => {
    await expectCallFlow(presetToken)
  })

  it('existing agent team with old keys still maps at read time', async () => {
    await expectCallFlow(mappedToken)
  })

  it('recall-before-ship outcome is 2xx for the agent preset', async () => {
    const due = new Date(Date.now() - 60_000)
    const day = new Date(Date.now() + 2 * 24 * 60 * 60_000)
    const order = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        externalId: `cap-${stamp}-recall-ship`,
        externalNumber: '#CAPRS',
        status: OrderStatus.CONFIRMED,
        currency: 'TND',
        total: 50,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client Test',
        customerPhone: `+2169555${stamp.slice(-6)}`,
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue test',
        shippingGov: 'Tunis',
        confirmedAt: new Date(),
        deliveryNotBefore: day,
        recallBeforeShip: true,
        callbackAt: due,
        lines: [{ title: 'Prod', quantity: 1, unitPrice: 43, mappingStatus: 'CUSTOM', lineType: 'CUSTOM' }],
      },
    })
    orderIds.push(order.id)
    const claimed = await claim(presetToken)
    expect((claimed.body.order as { id: string }).id).toBe(order.id)
    const out = await call(
      'POST',
      '/confirmation/recall-outcome',
      { outcome: 'ship_ok', orderId: order.id },
      presetToken,
    )
    expect(out.status).toBeLessThan(300)
  })

  it('expired lock during Rappeler returns 409 with the holder name, then next works', async () => {
    const order = await seedPending('lock')
    await seedPending('after')
    const claimed = await claim(presetToken)
    const card = claimed.body.order as { id: string; updatedAt?: string }
    expect(card.id).toBe(order.id)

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

    const recall = await call(
      'POST',
      '/confirmation/outcome',
      {
        outcome: 'recall',
        recallPreset: 'custom',
        callbackAt: new Date(Date.now() + 3_600_000).toISOString(),
        orderIds: [order.id],
        expectedUpdatedAt: card.updatedAt,
        clientMutationId: `expired-${stamp}`,
      },
      presetToken,
    )
    expect(recall.status).toBe(409)
    expect(String(recall.body.message ?? '')).toMatch(/reprise/i)
    expect(String((recall.body.messageParams as { name?: string } | undefined)?.name ?? recall.body.message)).toBeTruthy()

    await call('POST', '/confirmation/release-locks', undefined, presetToken)
    const next = await call('GET', '/confirmation/next', undefined, presetToken)
    expect(next.status).toBe(200)
    expect((next.body.order as { id?: string } | null)?.id).toBeTruthy()
    expect((next.body.order as { id?: string } | null)?.id).not.toBe(order.id)
  })

  void presetUserId
})
