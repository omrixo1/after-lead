import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import {
  MembershipRole,
  OrderStatus,
  PrismaClient,
  ReservationMode,
  UpsellPointStatus,
  UserStatus,
} from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { TenantMetaCacheService } from '../common/tenant/tenant-meta-cache.service'
import { PERMISSION_PRESETS } from '../team/permissions'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'Counted!2026Aa'
const email = `cnt.agent.${stamp}@example.com`

describe('Counted confirmations include Attente colis and Attente stock', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let token = ''
  let userId = ''
  let warehouseId = ''
  let productId = ''
  let variantId = ''
  let metaCache: TenantMetaCacheService
  const orderIds: string[] = []

  async function call(method: string, path: string, body?: unknown) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {} }
  }

  async function seedOrder(tag: string) {
    const n = orderIds.length
    const line = {
      title: 'Prod',
      quantity: 1,
      unitPrice: 43,
      variantId,
      productId,
      mappingStatus: 'MAPPED',
    }
    const row = await prisma.order.create({
      data: {
        tenantId,
        warehouseId,
        source: 'manual',
        externalId: `cnt-${stamp}-${tag}-${n}`,
        externalNumber: `#CNT${n}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 50,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client Test',
        customerPhone: `+2166${String(50000000 + n).padStart(8, '0')}`,
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue test',
        shippingGov: 'Tunis',
        assignedUserId: userId,
        lines: [line],
        originalLines: [line],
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

  async function upsellThenConfirm(orderId: string, confirmStatus?: string) {
    const patched = await call('PATCH', `/confirmation/order/${orderId}`, {
      offerChange: { lineIndex: 0, units: 2 },
    })
    expect({ status: patched.status, message: patched.body.message }).toEqual({
      status: patched.status === 200 ? 200 : patched.status,
      message: patched.body.message,
    })
    expect(patched.status).toBe(200)
    const fresh = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    return call('POST', '/confirmation/outcome', {
      outcome: 'confirmed',
      ...(confirmStatus ? { confirmStatus } : {}),
      orderIds: [orderId],
      expectedUpdatedAt: fresh.updatedAt.toISOString(),
      clientMutationId: `cnt-${stamp}-${orderId}-${confirmStatus ?? 'CONFIRMED'}`,
      skipNext: true,
    })
  }

  async function waitPendingPoints(orderId: string) {
    for (let i = 0; i < 20; i++) {
      const rows = await prisma.upsellPointLedger.findMany({
        where: { orderId, status: UpsellPointStatus.PENDING },
      })
      if (rows.length) return rows
      await new Promise((r) => setTimeout(r, 50))
    }
    return prisma.upsellPointLedger.findMany({ where: { orderId, status: UpsellPointStatus.PENDING } })
  }

  async function setReservation(mode: ReservationMode, allowWithoutParcel: boolean) {
    await prisma.tenantInventorySettings.upsert({
      where: { tenantId },
      create: {
        tenantId,
        reservationMode: mode,
        allowConfirmWithoutParcel: allowWithoutParcel,
        wmsEnabled: mode === ReservationMode.PARCEL_ONLY,
      },
      update: {
        reservationMode: mode,
        allowConfirmWithoutParcel: allowWithoutParcel,
        wmsEnabled: mode === ReservationMode.PARCEL_ONLY,
      },
    })
    metaCache.invalidatePrefix(`settings:${tenantId}`)
  }

  async function sessionCounts() {
    const session = await prisma.confirmationSession.findFirst({
      where: { tenantId, agentUserId: userId, endedAt: null },
      orderBy: { startedAt: 'desc' },
    })
    const stats = await call('GET', '/confirmation/stats')
    expect(stats.status).toBe(200)
    return {
      confirmedCount: session?.confirmedCount ?? 0,
      confirmedToday: Number(stats.body.confirmedToday ?? 0),
      confirmedInSession: Number(stats.body.confirmedInSession ?? 0),
    }
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    metaCache = moduleRef.get(TenantMetaCacheService)
    app = moduleRef.createNestApplication()
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
    await app.init()
    await app.listen(0)
    const address = app.getHttpServer().address()
    if (!address || typeof address === 'string') throw new Error('Port de test introuvable')
    base = `http://127.0.0.1:${address.port}`

    tenantId = (await prisma.tenant.create({ data: { name: `CNT ${stamp}`, slug: `cnt-${stamp}` } })).id
    await prisma.tenantConfirmationSettings.create({
      data: { tenantId, workdayStart: '00:00', workdayEnd: '23:59' },
    })
    await prisma.tenantOfferDefault.createMany({
      data: [
        { tenantId, units: 2, discountPct: 0 },
        { tenantId, units: 3, discountPct: 0 },
      ],
    })
    warehouseId = (
      await prisma.warehouse.create({
        data: { tenantId, name: 'Principal', code: `CNT-${stamp}`, isDefault: true },
      })
    ).id
    const hash = await bcrypt.hash(password, 4)
    const user = await prisma.user.create({
      data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId, fullName: 'cnt.agent' },
    })
    userId = user.id
    await prisma.membership.create({ data: { userId, tenantId, role: MembershipRole.AGENT } })
    const team = await prisma.workTeam.create({
      data: { tenantId, name: 'Confirm', permissions: [...PERMISSION_PRESETS.confirmation_agent] },
    })
    await prisma.workTeamMember.create({ data: { teamId: team.id, userId } })
    productId = (await prisma.product.create({ data: { tenantId, title: 'Prod' } })).id
    variantId = (
      await prisma.variant.create({ data: { tenantId, productId, title: 'Default Title', price: 43 } })
    ).id
    const login = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, cfTurnstileToken: 'test' }),
    })
    const json = (await login.json()) as { access_token?: string }
    token = String(json.access_token)
  })

  afterAll(async () => {
    await prisma.upsellPointLedger.deleteMany({ where: { tenantId } })
    await prisma.upsellPointsRuleSet.deleteMany({ where: { tenantId } })
    await prisma.confirmationAttempt.deleteMany({ where: { tenantId } })
    await prisma.confirmationLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationPhoneLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationSession.deleteMany({ where: { tenantId } })
    await prisma.tenantConfirmationSettings.deleteMany({ where: { tenantId } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId } } })
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.tenantOfferDefault.deleteMany({ where: { tenantId } })
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.workTeamMember.deleteMany({ where: { team: { tenantId } } })
    await prisma.workTeam.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { email } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  beforeEach(async () => {
    await prisma.upsellPointLedger.deleteMany({ where: { tenantId } })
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

  it('confirm with no ready bag lands in Attente colis and counts as confirmed', async () => {
    await setReservation(ReservationMode.PARCEL_ONLY, true)
    const order = await seedOrder('parcel')
    await claim(order.id)
    const before = await sessionCounts()
    const out = await upsellThenConfirm(order.id)
    expect({ status: out.status, message: out.body.message }).toEqual({
      status: out.status < 300 ? out.status : 200,
      message: out.body.message,
    })
    expect(out.status).toBeLessThan(300)
    const saved = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(saved.status).toBe(OrderStatus.AWAITING_PARCEL)
    expect(saved.confirmedAt).toBeTruthy()
    const after = await sessionCounts()
    expect(after.confirmedCount).toBe(before.confirmedCount + 1)
    expect(after.confirmedToday).toBe(before.confirmedToday + 1)
    expect(after.confirmedInSession).toBe(before.confirmedInSession + 1)
    expect((await waitPendingPoints(order.id)).length).toBeGreaterThan(0)
  })

  it('confirm with no stock lands in Attente stock and counts as confirmed', async () => {
    await setReservation(ReservationMode.SHELF, false)
    const order = await seedOrder('stock')
    await claim(order.id)
    const before = await sessionCounts()
    const out = await upsellThenConfirm(order.id)
    expect({ status: out.status, message: out.body.message }).toEqual({
      status: out.status < 300 ? out.status : 200,
      message: out.body.message,
    })
    expect(out.status).toBeLessThan(300)
    const saved = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(saved.status).toBe(OrderStatus.AWAITING_STOCK)
    expect(saved.confirmedAt).toBeTruthy()
    const after = await sessionCounts()
    expect(after.confirmedCount).toBe(before.confirmedCount + 1)
    expect(after.confirmedToday).toBe(before.confirmedToday + 1)
    expect((await waitPendingPoints(order.id)).length).toBeGreaterThan(0)
  })

  it('POSTPONED confirm is not counted as a confirmation', async () => {
    await setReservation(ReservationMode.SHELF, false)
    const order = await seedOrder('postponed')
    await claim(order.id)
    const before = await sessionCounts()
    const out = await upsellThenConfirm(order.id, 'POSTPONED')
    expect(out.status).toBeLessThan(300)
    const saved = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(saved.status).toBe(OrderStatus.POSTPONED)
    expect(saved.confirmedAt).toBeNull()
    const after = await sessionCounts()
    expect(after.confirmedCount).toBe(before.confirmedCount)
    expect(after.confirmedToday).toBe(before.confirmedToday)
    expect(await prisma.upsellPointLedger.count({ where: { orderId: order.id } })).toBe(0)
  })

  it('undo of Attente colis decrements session, today, confirmedAt and pending points', async () => {
    await setReservation(ReservationMode.PARCEL_ONLY, true)
    const order = await seedOrder('undo')
    await claim(order.id)
    const before = await sessionCounts()
    const out = await upsellThenConfirm(order.id)
    expect(out.status).toBeLessThan(300)
    const undo = out.body.undo as { attemptId?: string } | undefined
    expect(undo?.attemptId).toBeTruthy()
    const undone = await call('POST', `/confirmation/undo/${undo!.attemptId}`)
    expect({ status: undone.status, message: undone.body.message }).toEqual({
      status: undone.status < 300 ? undone.status : 200,
      message: undone.body.message,
    })
    expect(undone.status).toBeLessThan(300)
    const saved = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(saved.status).toBe(OrderStatus.PENDING)
    expect(saved.confirmedAt).toBeNull()
    const after = await sessionCounts()
    expect(after.confirmedCount).toBe(before.confirmedCount)
    expect(after.confirmedToday).toBe(before.confirmedToday)
    await new Promise((r) => setTimeout(r, 200))
    expect(await prisma.upsellPointLedger.count({ where: { orderId: order.id, status: UpsellPointStatus.PENDING } })).toBe(0)
  })
})
