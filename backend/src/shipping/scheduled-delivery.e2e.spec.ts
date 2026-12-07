import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { TenantMetaCacheService } from '../common/tenant/tenant-meta-cache.service'
import { DashboardService } from '../dashboard/dashboard.service'
import { addDays, dayOf, scheduleToday, validateScheduleDay } from '../orders/scheduled-delivery'
import { ScanDispatchService } from './scan-dispatch.service'
import { ScheduledDeliveryService } from './scheduled-delivery.service'
import { WarehouseReleaseService } from './warehouse-release.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'SchedDel!2026Aa'
const ownerEmail = `sd.owner.${stamp}@example.com`
const agentEmail = `sd.agent.${stamp}@example.com`

/** First valid delivery day at least `minAhead` days out (skips Sundays). */
function deliveryDay(minAhead: number): string {
  const today = scheduleToday()
  for (let n = minAhead; n < minAhead + 7; n++) {
    const day = addDays(today, n)
    if (!validateScheduleDay(day, today)) return day
  }
  throw new Error('no valid delivery day')
}

describe('Scheduled delivery (« Confirmer · livrer plus tard »)', () => {
  let app: INestApplication
  let base = ''
  let ownerToken = ''
  let agentToken = ''
  let tenantId = ''
  let agentId = ''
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

  async function nextCard() {
    for (let i = 0; i < 5; i++) {
      const res = await call('GET', '/confirmation/next', undefined, agentToken)
      if (res.status < 300 && res.body.order) return res
      await new Promise((r) => setTimeout(r, 50))
    }
    return call('GET', '/confirmation/next', undefined, agentToken)
  }

  async function seedOrder() {
    const n = orderIds.length
    const row = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        externalId: `sd-${stamp}-${n}`,
        externalNumber: `#SD${n}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 50,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client Programmé',
        customerPhone: `+2169${String(30000000 + n).padStart(8, '0')}`,
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue test',
        shippingGov: 'Tunis',
        lines: [{ title: 'Prod', quantity: 1, unitPrice: 43, mappingStatus: 'CUSTOM', lineType: 'CUSTOM' }],
      },
    })
    orderIds.push(row.id)
    return row
  }

  /** Agent claims the order and confirms it for `day`. */
  async function confirmScheduled(orderId: string, day: string) {
    await call('POST', '/confirmation/session/start', undefined, agentToken)
    const next = await nextCard()
    const card = next.body.order as { id: string; updatedAt?: string } | null
    expect(card?.id).toBe(orderId)
    const out = await call(
      'POST',
      '/confirmation/outcome',
      {
        outcome: 'confirmed',
        expectedUpdatedAt: card?.updatedAt,
        clientMutationId: `sd-${orderId}`,
        skipNext: true,
        deliverySchedule: { date: day, recallBeforeShip: true, note: 'Client en voyage' },
      },
      agentToken,
    )
    expect(out.status).toBeLessThan(300)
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

    const hash = await bcrypt.hash(password, 12)
    const tenant = await prisma.tenant.create({ data: { name: `SD ${stamp}`, slug: `sd-${stamp}` } })
    tenantId = tenant.id
    const owner = await prisma.user.create({
      data: { email: ownerEmail, passwordHash: hash, status: UserStatus.ACTIVE, tenantId },
    })
    await prisma.membership.create({ data: { userId: owner.id, tenantId, role: MembershipRole.OWNER } })
    const agent = await prisma.user.create({
      data: { email: agentEmail, passwordHash: hash, status: UserStatus.ACTIVE, tenantId },
    })
    agentId = agent.id
    await prisma.membership.create({ data: { userId: agentId, tenantId, role: MembershipRole.AGENT } })
    const team = await prisma.workTeam.create({
      data: {
        tenantId,
        name: 'Confirmation test',
        permissions: ['confirmation.view', 'confirmation.act', 'orders.view'],
      },
    })
    await prisma.workTeamMember.create({ data: { teamId: team.id, userId: agentId } })
    await prisma.tenantConfirmationSettings.create({
      data: { tenantId, workdayStart: '00:00', workdayEnd: '23:59' },
    })
    await prisma.tenantShippingSettings.upsert({
      where: { tenantId },
      create: { tenantId, scheduledPrepLeadDays: 1, updatedAt: new Date() },
      update: { scheduledPrepLeadDays: 1 },
    })

    ownerToken = await login(ownerEmail)
    agentToken = await login(agentEmail)
  })

  afterAll(async () => {
    await prisma.confirmationAttempt.deleteMany({ where: { tenantId } })
    await prisma.confirmationLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationPhoneLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationSession.deleteMany({ where: { tenantId } })
    await prisma.tenantConfirmationSettings.deleteMany({ where: { tenantId } })
    await prisma.tenantShippingSettings.deleteMany({ where: { tenantId } })
    if (orderIds.length) {
      await prisma.orderStatusHistory.deleteMany({ where: { orderId: { in: orderIds } } })
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } })
    }
    await prisma.workTeamMember.deleteMany({ where: { team: { tenantId } } })
    await prisma.workTeam.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { email: { in: [ownerEmail, agentEmail] } } })
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  beforeEach(async () => {
    await prisma.confirmationLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationPhoneLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationSession.deleteMany({ where: { tenantId } })
    if (orderIds.length) {
      await prisma.order.updateMany({
        where: { id: { in: orderIds } },
        data: { status: OrderStatus.CANCELLED, callbackAt: null },
      })
    }
  })

  it('confirming with a date: CONFIRMED at once, no stock, not handed to Préparation; the job releases it at D−N', async () => {
    const order = await seedOrder()
    const day = deliveryDay(4)
    await confirmScheduled(order.id, day)

    const held = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(held.status).toBe(OrderStatus.CONFIRMED)
    expect(dayOf(held.deliveryNotBefore)).toBe(day)
    expect(held.recallBeforeShip).toBe(true)
    expect(held.scheduleReleasedAt).toBeNull()
    expect(held.releasedToWarehouseAt).toBeNull()
    expect(held.internalNote ?? '').toContain('Client en voyage')

    // Neither the « à transmettre » list nor a manual release picks a held order.
    const release = app.get(WarehouseReleaseService)
    expect(await release.listUnreleasedIds(tenantId)).not.toContain(order.id)
    await release.releaseOrders(tenantId, [order.id], { actorUserId: agentId, source: 'manual' })
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).releasedToWarehouseAt).toBeNull()

    const scheduled = app.get(ScheduledDeliveryService)
    // Two days before (N = 1): still held.
    const early = await scheduled.releaseDue({ now: new Date(`${addDays(day, -2)}T10:00:00Z`), tenantId })
    expect(early.released).toBe(0)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).scheduleReleasedAt).toBeNull()

    // D − 1: released and back in the normal flow.
    const due = await scheduled.releaseDue({ now: new Date(`${addDays(day, -1)}T10:00:00Z`), tenantId })
    expect(due.released).toBe(1)
    const released = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(released.scheduleReleasedAt).not.toBeNull()
    expect(released.callbackAt).toBeNull()
    expect(released.status).toBe(OrderStatus.CONFIRMED)
    const log = await prisma.auditLog.findFirst({ where: { tenantId, entityId: order.id, action: 'order.schedule.released' } })
    expect(log).not.toBeNull()
  })

  it('recall before shipping: a callback task the day before release, served by /next as a recall card; « OK, envoyer » closes it', async () => {
    const order = await seedOrder()
    const day = deliveryDay(4)
    await confirmScheduled(order.id, day)

    const held = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(held.callbackAt).not.toBeNull()
    // The task is due the day before the release day (Tunis time).
    expect(scheduleToday(held.callbackAt!)).toBe(addDays(day, -2))

    // Time passes: the task is due.
    await prisma.order.update({ where: { id: order.id }, data: { callbackAt: new Date(Date.now() - 60_000) } })
    await prisma.confirmationLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationPhoneLock.deleteMany({ where: { tenantId } })
    const next = await nextCard()
    const card = next.body.order as { id: string; recallTask?: boolean; deliveryNotBefore?: string } | null
    expect(card?.id).toBe(order.id)
    expect(card?.recallTask).toBe(true)
    expect(card?.deliveryNotBefore).toBe(day)

    // Ordinary call outcomes do not apply to a recall card.
    const plain = await call(
      'POST',
      '/confirmation/outcome',
      { outcome: 'no_answer', clientMutationId: `sd-plain-${order.id}`, skipNext: true },
      agentToken,
    )
    expect(plain.status).toBe(400)

    const ok = await call('POST', '/confirmation/recall-outcome', { outcome: 'ship_ok' }, agentToken)
    expect(ok.status).toBeLessThan(300)
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(after.callbackAt).toBeNull()
    expect(after.status).toBe(OrderStatus.CONFIRMED)
    // Release stays on its scheduled date.
    expect(after.scheduleReleasedAt).toBeNull()
  })

  it('recall outcomes « Décaler la date » and « Annuler »', async () => {
    const dueRecall = async (orderId: string) => {
      await prisma.order.update({ where: { id: orderId }, data: { callbackAt: new Date(Date.now() - 60_000) } })
      await prisma.confirmationLock.deleteMany({ where: { tenantId } })
      await prisma.confirmationPhoneLock.deleteMany({ where: { tenantId } })
      const next = await nextCard()
      expect((next.body.order as { id: string } | null)?.id).toBe(orderId)
    }

    const moved = await seedOrder()
    await confirmScheduled(moved.id, deliveryDay(4))
    await dueRecall(moved.id)
    const later = deliveryDay(9)
    const res = await call('POST', '/confirmation/recall-outcome', { outcome: 'reschedule', date: later }, agentToken)
    expect(res.status).toBeLessThan(300)
    const afterMove = await prisma.order.findUniqueOrThrow({ where: { id: moved.id } })
    expect(dayOf(afterMove.deliveryNotBefore)).toBe(later)
    expect(afterMove.callbackAt!.getTime()).toBeGreaterThan(Date.now())

    await prisma.order.update({ where: { id: moved.id }, data: { status: OrderStatus.CANCELLED, callbackAt: null } })
    const cancelled = await seedOrder()
    await confirmScheduled(cancelled.id, deliveryDay(4))
    await dueRecall(cancelled.id)
    const cancel = await call('POST', '/confirmation/recall-outcome', { outcome: 'cancel' }, agentToken)
    expect(cancel.status).toBeLessThan(300)
    const afterCancel = await prisma.order.findUniqueOrThrow({ where: { id: cancelled.id } })
    expect(afterCancel.status).toBe(OrderStatus.CANCELLED)
  })

  it('held orders are listed under « Programmées » with their date, out of « Non transmises », and counted on Home', async () => {
    const soon = await seedOrder()
    const soonDay = deliveryDay(4)
    await confirmScheduled(soon.id, soonDay)
    const far = await seedOrder()
    await confirmScheduled(far.id, deliveryDay(10))

    const scheduledList = await call('GET', '/orders?status=CONFIRMED&scheduled=1', undefined, ownerToken)
    const rows = scheduledList.body.items as Array<{ id: string; deliveryNotBefore: string | null; scheduleHeld: boolean }>
    expect(rows.map((r) => r.id).sort()).toEqual([soon.id, far.id].sort())
    expect(rows.find((r) => r.id === soon.id)).toMatchObject({ deliveryNotBefore: soonDay, scheduleHeld: true })

    const notReleased = await call('GET', '/orders?status=CONFIRMED&released=0', undefined, ownerToken)
    expect((notReleased.body.items as Array<{ id: string }>).map((r) => r.id)).not.toContain(soon.id)

    const counts = await call('GET', '/orders/counts', undefined, ownerToken)
    expect(counts.body).toMatchObject({ scheduled: 2, confirmedUnreleased: 0 })

    const home = await app.get(DashboardService).getAttention({
      tenantId,
      filters: { preset: '7d', from: new Date(), to: new Date(), dateBase: 'created', memberIds: [], connectionId: null, provider: null },
      actorUserId: 'u',
      actorRole: 'OWNER',
    })
    expect(home.attention.counts).toMatchObject({ scheduled: 2, scheduledThisWeek: 1, confirmedUnreleased: 0 })

    // Parcel-only « Expédier »: no label printed for a held order before its release day.
    await prisma.tenantInventorySettings.upsert({
      where: { tenantId },
      create: { tenantId, reservationMode: 'PARCEL_ONLY' },
      update: { reservationMode: 'PARCEL_ONLY' },
    })
    const metaCache = app.get(TenantMetaCacheService)
    metaCache.invalidatePrefix(TenantMetaCacheService.settingsKey(tenantId))
    try {
      const toPrint = await app.get(ScanDispatchService).toPrint(tenantId)
      expect(toPrint.orderIds).not.toContain(soon.id)
      expect(toPrint.orderIds).not.toContain(far.id)
    } finally {
      await prisma.tenantInventorySettings.deleteMany({ where: { tenantId } })
      metaCache.invalidatePrefix(TenantMetaCacheService.settingsKey(tenantId))
    }
  })

  it('changing the date is logged in the journal; past or Sunday dates are refused', async () => {
    const order = await seedOrder()
    const day = deliveryDay(4)
    await confirmScheduled(order.id, day)

    const later = deliveryDay(8)
    const res = await call('PATCH', `/shipping/orders/${order.id}/delivery-date`, { date: later }, ownerToken)
    expect(res.status).toBeLessThan(300)
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(dayOf(after.deliveryNotBefore)).toBe(later)
    expect(after.scheduleReleasedAt).toBeNull()
    const log = await prisma.auditLog.findFirst({ where: { tenantId, entityId: order.id, action: 'order.schedule.changed' } })
    expect(log).not.toBeNull()

    const past = await call('PATCH', `/shipping/orders/${order.id}/delivery-date`, { date: scheduleToday() }, ownerToken)
    expect(past.status).toBe(400)
    const today = scheduleToday()
    let sunday = addDays(today, 1)
    while (new Date(`${sunday}T12:00:00Z`).getUTCDay() !== 0) sunday = addDays(sunday, 1)
    const onSunday = await call('PATCH', `/shipping/orders/${order.id}/delivery-date`, { date: sunday }, ownerToken)
    expect(onSunday.status).toBe(400)
  })
})
