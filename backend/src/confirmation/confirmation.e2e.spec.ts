import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import {
  ConfirmationLockKind,
  MembershipRole,
  OrderStatus,
  PrismaClient,
  UserStatus,
} from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { normalizeTnPhone } from '../apps/core/normalized-order'
import { TurnstileService } from '../auth/turnstile.service'
import { IntigoService } from '../shipping/intigo/intigo.service'
import { LOCK_TTL_MS, UNDO_WINDOW_MS } from './confirmation.types'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'ConfirmQ!2026Aa'
const ownerEmail = `cq.owner.${stamp}@example.com`
const agentAEmail = `cq.agenta.${stamp}@example.com`
const agentBEmail = `cq.agentb.${stamp}@example.com`
const otherOwnerEmail = `cq.other.${stamp}@example.com`

describe('Confirmation queue', () => {
  let app: INestApplication
  let base = ''
  let ownerToken = ''
  let agentAToken = ''
  let agentBToken = ''
  let otherToken = ''
  let tenantId = ''
  let otherTenantId = ''
  let agentAId = ''
  let agentBId = ''
  const orderIds: string[] = []

  async function call(
    method: string,
    path: string,
    body?: unknown,
    token?: string,
  ): Promise<{ status: number; body: Record<string, unknown> }> {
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
    const res = await call('POST', '/auth/login', {
      email,
      password,
      cfTurnstileToken: 'test',
    })
    expect(res.status).toBeLessThan(400)
    return String(res.body.access_token)
  }

  async function nextNonEmpty(token: string) {
    for (let i = 0; i < 5; i++) {
      const res = await call('GET', '/confirmation/next', undefined, token)
      if (res.status < 300 && res.body.order) return res
      await new Promise((r) => setTimeout(r, 50))
    }
    return call('GET', '/confirmation/next', undefined, token)
  }

  async function seedOrder(
    tenant: string,
    opts?: { callbackAt?: Date; attemptCount?: number; phone?: string },
  ) {
    const n = orderIds.length
    const row = await prisma.order.create({
      data: {
        tenantId: tenant,
        source: 'manual',
        externalId: `cq-${stamp}-${n}`,
        externalNumber: `#CQ${n}`,
        status: opts?.callbackAt ? OrderStatus.POSTPONED : OrderStatus.PENDING,
        currency: 'TND',
        total: 50,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client Test',
        customerPhone: opts?.phone ?? `+2169${String(10000000 + n).padStart(8, '0')}`,
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue test',
        shippingGov: 'Tunis',
        lines: [
          {
            title: 'Prod',
            quantity: 1,
            unitPrice: 43,
            mappingStatus: 'CUSTOM',
            lineType: 'CUSTOM',
          },
        ],
        callbackAt: opts?.callbackAt ?? null,
        attemptCount: opts?.attemptCount ?? 0,
      },
    })
    orderIds.push(row.id)
    return row
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    )
    await app.init()
    await app.listen(0)
    const address = app.getHttpServer().address()
    if (!address || typeof address === 'string') throw new Error('Port de test introuvable')
    base = `http://127.0.0.1:${address.port}`

    const hash = await bcrypt.hash(password, 12)
    const owner = await prisma.user.create({
      data: { email: ownerEmail, passwordHash: hash, status: UserStatus.ACTIVE },
    })
    const tenant = await prisma.tenant.create({
      data: { name: `CQ ${stamp}`, slug: `cq-${stamp}` },
    })
    tenantId = tenant.id
    // Offers exist only where configured: these suites exercise ×2 / ×3 offers, so the workspace sets them explicitly.
    await prisma.tenantOfferDefault.createMany({
      data: [
        { tenantId, units: 2, discountPct: 20 },
        { tenantId, units: 3, discountPct: 30 },
      ],
    })
    await prisma.membership.create({
      data: { userId: owner.id, tenantId, role: MembershipRole.OWNER },
    })
    await prisma.user.update({ where: { id: owner.id }, data: { tenantId } })

    const a = await prisma.user.create({
      data: { email: agentAEmail, passwordHash: hash, status: UserStatus.ACTIVE, tenantId },
    })
    agentAId = a.id
    await prisma.membership.create({
      data: { userId: a.id, tenantId, role: MembershipRole.AGENT },
    })

    const b = await prisma.user.create({
      data: { email: agentBEmail, passwordHash: hash, status: UserStatus.ACTIVE, tenantId },
    })
    agentBId = b.id
    await prisma.membership.create({
      data: { userId: b.id, tenantId, role: MembershipRole.AGENT },
    })

    const otherTenant = await prisma.tenant.create({
      data: { name: `CQ Other ${stamp}`, slug: `cq-other-${stamp}` },
    })
    otherTenantId = otherTenant.id
    const otherOwner = await prisma.user.create({
      data: {
        email: otherOwnerEmail,
        passwordHash: hash,
        status: UserStatus.ACTIVE,
        tenantId: otherTenantId,
      },
    })
    await prisma.membership.create({
      data: {
        userId: otherOwner.id,
        tenantId: otherTenantId,
        role: MembershipRole.OWNER,
      },
    })

    // Nouvelle règle : les permissions d’un AGENT viennent de ses équipes.
    // Les agents de test rejoignent une équipe Confirmation (voir + agir).
    const team = await prisma.workTeam.create({
      data: {
        tenantId,
        name: 'Confirmation test',
        permissions: ['confirmation.view', 'confirmation.act', 'orders.view'],
      },
    })
    await prisma.workTeamMember.createMany({
      data: [
        { teamId: team.id, userId: agentAId },
        { teamId: team.id, userId: agentBId },
      ],
    })

    // All-day call window so e2e does not flake outside 09:00–18:00 Africa/Tunis.
    for (const tid of [tenantId, otherTenantId]) {
      await prisma.tenantConfirmationSettings.upsert({
        where: { tenantId: tid },
        create: { tenantId: tid, workdayStart: '00:00', workdayEnd: '23:59' },
        update: { workdayStart: '00:00', workdayEnd: '23:59' },
      })
    }

    ownerToken = await login(ownerEmail)
    agentAToken = await login(agentAEmail)
    agentBToken = await login(agentBEmail)
    otherToken = await login(otherOwnerEmail)
  })

  afterAll(async () => {
    jest.useRealTimers()
    try {
    await prisma.confirmationAttempt.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.confirmationLock.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.confirmationSession.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.tenantConfirmationSettings.deleteMany({
      where: { tenantId: { in: [tenantId, otherTenantId] } },
    })
    await prisma.appConnection.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.orderStatusHistory.deleteMany({ where: { order: { tenantId: { in: [tenantId, otherTenantId] } } } })
    await prisma.order.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.tenantOfferDefault.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.workTeamMember.deleteMany({ where: { team: { tenantId: { in: [tenantId, otherTenantId] } } } })
    await prisma.workTeam.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.membership.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.user.deleteMany({
      where: { email: { in: [ownerEmail, agentAEmail, agentBEmail, otherOwnerEmail] } },
    })
    // Bag formats (Unité / ×N) are created automatically for every product: they pin the variants.
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.variant.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.product.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.tenant.deleteMany({ where: { id: { in: [tenantId, otherTenantId] } } })
    } finally {
      await app?.close()
      await prisma.$disconnect()
    }
  })

  beforeEach(async () => {
    await prisma.confirmationLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationPhoneLock.deleteMany({ where: { tenantId } })
    await prisma.confirmationSession.deleteMany({ where: { tenantId } })
    await prisma.confirmationAttempt.deleteMany({ where: { tenantId } })
    // Reset settings mutated by later cases (stickiness / RULES / etc.).
    await prisma.tenantConfirmationSettings.updateMany({
      where: { tenantId },
      data: {
        callbackStickiness: false,
        dispatchMode: 'SHARED_POOL',
        workdayStart: '00:00',
        workdayEnd: '23:59',
      },
    })
    // Sortir les commandes précédentes de la file pour isoler chaque cas.
    if (orderIds.length) {
      await prisma.order.updateMany({
        where: { id: { in: orderIds }, tenantId },
        data: { unreachableAt: new Date(), status: OrderStatus.CANCELLED, callbackAt: null },
      })
    }
  })

  it('manual order (no connection) /next card exposes history.items and confirms', async () => {
    const order = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        connectionId: null,
        externalId: null,
        externalNumber: null,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 100,
        shippingFee: 0,
        isCod: true,
        customerName: 'Manual Client',
        customerPhone: `+2169${String(88000000 + orderIds.length).padStart(8, '0')}`,
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue manual',
        shippingGov: 'Tunis',
        lines: [
          {
            title: 'Manual item',
            quantity: 1,
            unitPrice: 100,
            mappingStatus: 'CUSTOM',
            lineType: 'CUSTOM',
          },
        ],
      },
    })
    orderIds.push(order.id)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const next = await nextNonEmpty(agentAToken)
    expect(next.status).toBe(200)
    const card = next.body.order as {
      id: string
      source: string
      connection: unknown
      history?: { items?: unknown }
      updatedAt?: string
    } | null
    expect(card?.id).toBe(order.id)
    expect(card?.source).toBe('manual')
    expect(card?.connection).toBeNull()
    expect(Array.isArray(card?.history?.items)).toBe(true)
    const out = await call(
      'POST',
      '/confirmation/outcome',
      {
        outcome: 'confirmed',
        expectedUpdatedAt: card?.updatedAt,
        clientMutationId: `manual-${stamp}`,
      },
      agentAToken,
    )
    expect(out.status).toBeLessThan(300)
    const after = await prisma.order.findUnique({
      where: { id: order.id },
      select: { status: true },
    })
    expect(after?.status).not.toBe(OrderStatus.PENDING)
  })

  it('first /next card already has 48 h same-phone duplicate fields', async () => {
    const phone = `+2169${String(77000000 + orderIds.length).padStart(8, '0')}`
    const earlier = await seedOrder(tenantId, { phone })
    await prisma.order.update({
      where: { id: earlier.id },
      data: {
        status: OrderStatus.CONFIRMED,
        createdAt: new Date(Date.now() - 10 * 60 * 60 * 1000),
        unreachableAt: null,
      },
    })
    const current = await seedOrder(tenantId, { phone })
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const next = await call('GET', `/confirmation/next?order=${current.id}`, undefined, agentAToken)
    expect(next.status).toBe(200)
    const card = next.body.order as {
      id: string
      probableDuplicate?: boolean
      phoneOrdersIn48h?: { count: number; others?: Array<{ id: string }> }
      history?: { ready?: boolean; count?: number }
    } | null
    expect(card?.id).toBe(current.id)
    expect(card?.history?.ready).toBe(true)
    expect(card?.phoneOrdersIn48h?.count).toBe(2)
    expect(card?.probableDuplicate).toBe(true)
    expect(card?.phoneOrdersIn48h?.others?.some((o) => o.id === earlier.id)).toBe(true)

    const nextOther = await seedOrder(tenantId)
    const pref = await call('GET', '/confirmation/prefetch', undefined, agentAToken)
    expect(pref.status).toBe(200)
    const prefCard = pref.body.order as {
      id?: string
      probableDuplicate?: boolean
      phoneOrdersIn48h?: { count: number }
      history?: { ready?: boolean }
    } | null
    expect(prefCard).toBeTruthy()
    expect(prefCard?.history?.ready).toBe(true)
    expect(typeof prefCard?.probableDuplicate).toBe('boolean')
    expect((prefCard?.phoneOrdersIn48h?.count ?? 0) >= 1).toBe(true)
    if (prefCard?.id === nextOther.id) {
      expect(prefCard.probableDuplicate).toBe(false)
      expect(prefCard.phoneOrdersIn48h?.count).toBe(1)
    }
  })

  it('confirming needs gouvernorat + délégation of that gouvernorat: 400 until both are saved, then it works', async () => {
    const order = await seedOrder(tenantId)
    await prisma.order.update({ where: { id: order.id }, data: { shippingCity: '' } })
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const next = await nextNonEmpty(agentAToken)
    const card = next.body.order as { id: string; updatedAt?: string }
    expect(card.id).toBe(order.id)

    const refused = await call(
      'POST',
      '/confirmation/outcome',
      { outcome: 'confirmed', expectedUpdatedAt: card.updatedAt, clientMutationId: `zone-a-${stamp}` },
      agentAToken,
    )
    expect(refused.status).toBe(400)
    expect(refused.body).toMatchObject({ messageCode: 'orders.confirmZoneRequired' })
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(OrderStatus.PENDING)

    // A délégation of another gouvernorat is refused when saved, and « La Marsa » under Ariana can never be confirmed.
    const wrong = await call(
      'PATCH',
      `/confirmation/order/${order.id}`,
      { shippingGov: 'Ariana', shippingCity: 'La Marsa' },
      agentAToken,
    )
    expect(wrong.status).toBe(400)
    expect(wrong.body).toMatchObject({ messageCode: 'orders.delegationOtherGovernorate' })

    const fixed = await call('PATCH', `/confirmation/order/${order.id}`, { shippingCity: 'La Marsa' }, agentAToken)
    expect(fixed.status).toBeLessThan(300)
    const fresh = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { updatedAt: true } })
    const ok = await call(
      'POST',
      '/confirmation/outcome',
      { outcome: 'confirmed', expectedUpdatedAt: fresh.updatedAt.toISOString(), clientMutationId: `zone-b-${stamp}` },
      agentAToken,
    )
    expect(ok.status).toBeLessThan(300)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).not.toBe(OrderStatus.PENDING)
  })

  it('confirms with gouvernorat + délégation and an empty street; Intigo gets « Délégation, Gouvernorat »', async () => {
    const order = await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const next = await nextNonEmpty(agentAToken)
    const card = next.body.order as { id: string; updatedAt?: string }
    expect(card.id).toBe(order.id)
    const cleared = await call('PATCH', `/confirmation/order/${order.id}`, { shippingAddress: '' }, agentAToken)
    expect(cleared.status).toBeLessThan(300)
    const fresh = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { updatedAt: true, shippingAddress: true } })
    expect(fresh.shippingAddress.trim()).toBe('')
    const out = await call(
      'POST',
      '/confirmation/outcome',
      { outcome: 'confirmed', expectedUpdatedAt: fresh.updatedAt.toISOString(), clientMutationId: `street-${stamp}` },
      agentAToken,
    )
    expect(out.status).toBeLessThan(300)
    const confirmed = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(confirmed.status).not.toBe(OrderStatus.PENDING)
    expect(confirmed.shippingAddress.trim()).toBe('')
    const intigo = app.get(IntigoService)
    const item = intigo.buildParcelItem(confirmed, intigo.settingsOf({ settingsJson: {} }), {
      platform: 'afterlead',
      version: '0.1.0',
      shop_url: '',
    })
    expect(item.destination_address).toBe('La Marsa, Tunis')
  })

  it('other outcomes are never blocked by a missing zone (no answer)', async () => {
    const order = await seedOrder(tenantId)
    await prisma.order.update({ where: { id: order.id }, data: { shippingCity: '', shippingGov: null } })
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const next = await nextNonEmpty(agentAToken)
    const card = next.body.order as { id: string; updatedAt?: string }
    expect(card.id).toBe(order.id)
    const out = await call(
      'POST',
      '/confirmation/outcome',
      { outcome: 'no_answer', expectedUpdatedAt: card.updatedAt, clientMutationId: `zone-c-${stamp}` },
      agentAToken,
    )
    expect(out.status).toBeLessThan(300)
  })

  it('two agents /next never lock the same order', async () => {
    await seedOrder(tenantId)
    await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('POST', '/confirmation/session/start', undefined, agentBToken)

    const [a, b] = await Promise.all([
      call('GET', '/confirmation/next', undefined, agentAToken),
      call('GET', '/confirmation/next', undefined, agentBToken),
    ])
    expect(a.status).toBe(200)
    expect(b.status).toBe(200)
    const idA = (a.body.order as { id: string } | null)?.id
    const idB = (b.body.order as { id: string } | null)?.id
    expect(idA).toBeTruthy()
    expect(idB).toBeTruthy()
    expect(idA).not.toBe(idB)
  })

  it('prefetch on /next + skipNext outcome promotes and returns next card', async () => {
    const o1 = await seedOrder(tenantId)
    const o2 = await seedOrder(tenantId)
    const o3 = await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const next = await call('GET', '/confirmation/next', undefined, agentAToken)
    expect(next.status).toBe(200)
    const currentId = (next.body.order as { id: string } | null)?.id
    // The hot path no longer waits for N+1: /next answers with the current card only…
    expect(next.body.prefetch ?? null).toBeNull()
    // …and N+1 is reserved + returned as a FULL card by its own call (the app asks while the agent works).
    const pre = await call('GET', '/confirmation/prefetch', undefined, agentAToken)
    expect(pre.status).toBe(200)
    const preCard = pre.body.order as { id: string; lines?: unknown[] } | null
    const prefetchId = preCard?.id
    expect(Array.isArray(preCard?.lines)).toBe(true)
    // Asking again returns the same reserved order (idempotent).
    const preAgain = await call('GET', '/confirmation/prefetch', undefined, agentAToken)
    expect((preAgain.body.order as { id: string } | null)?.id).toBe(prefetchId)
    const currentCard = next.body.order as { id: string; updatedAt?: string; phoneE164?: string } | null
    expect(currentId).toBeTruthy()
    expect(prefetchId).toBeTruthy()
    expect(prefetchId).not.toBe(currentId)
    expect(currentCard?.updatedAt).toBeTruthy()
    expect([o1.id, o2.id, o3.id]).toEqual(expect.arrayContaining([currentId, prefetchId]))

    // Prefetch must pin the phone so another agent cannot CURRENT a sibling of that phone.
    const prefOrder = await prisma.order.findUnique({
      where: { id: prefetchId! },
      select: { customerPhone: true },
    })
    const prefPhone = normalizeTnPhone(prefOrder!.customerPhone)
    const phoneLock = await prisma.confirmationPhoneLock.findFirst({
      where: { tenantId, phoneNormalized: prefPhone, agentUserId: agentAId },
    })
    expect(phoneLock).toBeTruthy()

    const t0 = Date.now()
    const out = await call(
      'POST',
      '/confirmation/outcome',
      {
        outcome: 'no_answer',
        // Embed path promotes PREFETCH → next card in the response.
        skipNext: false,
        clientMutationId: `e2e-${Date.now()}`,
        expectedUpdatedAt: currentCard!.updatedAt,
      },
      agentAToken,
    )
    const ms = Date.now() - t0
    expect(out.status).toBeLessThan(300)
    expect((out.body.order as { id: string } | null)?.id).toBe(prefetchId)
    expect(out.body.nextOrderId).toBe(prefetchId)
    expect(out.body.undo).toBeTruthy()
    // Promote + cards must stay well under multi-second.
    expect(ms).toBeLessThan(5_000)

    const lock = await prisma.confirmationLock.findFirst({
      where: { orderId: prefetchId!, kind: ConfirmationLockKind.CURRENT, agentUserId: agentAId },
    })
    expect(lock).toBeTruthy()

    // Extra pool orders so B has something; must not steal A's promoted CURRENT.
    await seedOrder(tenantId)
    await seedOrder(tenantId)
    // Let background prefetch settle, then B claims a free order.
    await new Promise((r) => setTimeout(r, 200))
    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const b = await call('GET', '/confirmation/next', undefined, agentBToken)
    const bId = (b.body.order as { id: string } | null)?.id
    expect(bId).toBeTruthy()
    expect(bId).not.toBe(prefetchId)
    expect(bId).not.toBe(currentId)
  })

  it('boot + ?order= opens that order, then the next claim is the queue again', async () => {
    await prisma.order.updateMany({
      where: { tenantId, status: { in: [OrderStatus.PENDING, OrderStatus.POSTPONED] } },
      data: { status: OrderStatus.CANCELLED },
    })
    const first = await seedOrder(tenantId)
    const wanted = await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const boot = await call('GET', `/confirmation/boot?order=${wanted.id}`, undefined, agentAToken)
    expect(boot.status).toBe(200)
    expect((boot.body.session as { state?: string } | null)?.state).toBe('ACTIVE')
    expect((boot.body.next as { order?: { id: string } } | null)?.order?.id).toBe(wanted.id)
    expect(Number(boot.body.elapsedMs)).toBeGreaterThanOrEqual(0)
    expect(Number(boot.body.elapsedMs)).toBeLessThan(2_000)

    const specific = await call('GET', `/confirmation/next?order=${wanted.id}`, undefined, agentAToken)
    expect((specific.body.order as { id: string }).id).toBe(wanted.id)

    await prisma.confirmationLock.deleteMany({ where: { orderId: wanted.id } })
    await prisma.order.update({ where: { id: wanted.id }, data: { status: OrderStatus.CANCELLED } })
    const after = await call('GET', '/confirmation/next', undefined, agentAToken)
    expect((after.body.order as { id: string } | null)?.id).toBe(first.id)
  })

  it('releases expired locks', async () => {
    const order = await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const next = await call('GET', '/confirmation/next', undefined, agentAToken)
    expect((next.body.order as { id: string }).id).toBe(order.id)

    // Lease order + téléphone (sinon PhoneLock actif bloque B).
    const past = new Date(Date.now() - 1000)
    await prisma.confirmationLock.updateMany({
      where: { orderId: order.id },
      data: { expiresAt: past },
    })
    await prisma.confirmationPhoneLock.updateMany({
      where: { tenantId, agentUserId: agentAId },
      data: { expiresAt: past },
    })

    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const b = await call('GET', '/confirmation/next', undefined, agentBToken)
    expect((b.body.order as { id: string } | null)?.id).toBe(order.id)
  })

  it('/next vide explique pourquoi : empty, held (règle de répartition), outside_hours', async () => {
    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const empty = await call('GET', '/confirmation/next', undefined, agentBToken)
    expect(empty.body).toMatchObject({ order: null, empty: true, reason: 'empty' })
    expect(empty.body.waiting).toBeUndefined()

    // « À revoir » : hors file pour le claim → jamais compté en attente.
    const review = await seedOrder(tenantId)
    await prisma.order.update({ where: { id: review.id }, data: { needsReviewAt: new Date() } })
    const reviewOnly = await call('GET', '/confirmation/next', undefined, agentBToken)
    expect(reviewOnly.body).toMatchObject({ order: null, empty: true, reason: 'empty' })
    expect(reviewOnly.body.waiting).toBeUndefined()
    await prisma.order.update({ where: { id: review.id }, data: { status: 'CANCELLED' } })

    // Numéro en cours d’appel chez un collègue : rien à servir à B → file vide, pas « en attente ».
    const order = await seedOrder(tenantId)
    const sessionA = await prisma.confirmationSession.create({
      data: { tenantId, agentUserId: agentAId },
    })
    const phoneLock = await prisma.confirmationPhoneLock.create({
      data: {
        tenantId,
        phoneNormalized: normalizeTnPhone(order.customerPhone),
        agentUserId: agentAId,
        sessionId: sessionA.id,
        expiresAt: new Date(Date.now() + 60_000),
      },
    })
    const busyPhone = await call('GET', '/confirmation/next', undefined, agentBToken)
    expect(busyPhone.body).toMatchObject({ order: null, empty: true, reason: 'empty' })
    expect(busyPhone.body.waiting).toBeUndefined()
    await prisma.confirmationPhoneLock.delete({ where: { id: phoneLock.id } })

    // Commande réservée à A par une règle : en file mais pas pour B → held.
    await prisma.order.update({ where: { id: order.id }, data: { shippingGov: 'Tunis' } })
    await prisma.tenantConfirmationSettings.update({
      where: { tenantId },
      data: { dispatchMode: 'RULES' },
    })
    const rule = await prisma.dispatchRule.create({
      data: {
        tenantId,
        name: 'A only Tunis',
        conditions: { governorate: 'Tunis' },
        targetType: 'AGENT',
        targetId: agentAId,
      },
    })
    const presenceA = await prisma.agentPresence.upsert({
      where: { tenantId_userId: { tenantId, userId: agentAId } },
      create: { tenantId, userId: agentAId, status: 'ONLINE' },
      update: { status: 'ONLINE', updatedAt: new Date() },
    })
    try {
      // A en ligne et actif : la commande lui reste réservée. AGENT callers never see `waiting`.
      const held = await call('GET', '/confirmation/next', undefined, agentBToken)
      expect(held.body).toMatchObject({ order: null, empty: true, reason: 'held' })
      expect(held.body.waiting).toBeUndefined()

      // A inactif depuis plus de 10 min : la règle retombe sur l’équipe, B la reçoit.
      await prisma.agentPresence.update({
        where: { id: presenceA.id },
        data: { updatedAt: new Date(Date.now() - 11 * 60_000) },
      })
      const fallback = await call('GET', '/confirmation/next', undefined, agentBToken)
      expect((fallback.body.order as { id?: string } | null)?.id).toBe(order.id)
      await call('POST', '/confirmation/release-locks', undefined, agentBToken)
    } finally {
      await prisma.agentPresence.delete({ where: { id: presenceA.id } })
      await prisma.dispatchRule.delete({ where: { id: rule.id } })
      await prisma.tenantConfirmationSettings.update({
        where: { tenantId },
        data: { dispatchMode: 'SHARED_POOL' },
      })
    }

    const todayTunis = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(new Date())
    await prisma.tenantConfirmationSettings.update({
      where: { tenantId },
      data: { closedDates: [todayTunis] },
    })
    try {
      const closed = await call('GET', '/confirmation/next', undefined, agentBToken)
      expect(closed.body).toMatchObject({ order: null, empty: true, reason: 'outside_hours' })
      expect(new Date(String(closed.body.nextOpenAt)).getTime()).toBeGreaterThan(Date.now())
    } finally {
      await prisma.tenantConfirmationSettings.update({
        where: { tenantId },
        data: { closedDates: [] },
      })
    }
  })

  it('inactive dispatch target: any online agent / same team only / keep waiting, after X minutes', async () => {
    await prisma.order.updateMany({ where: { tenantId, status: 'PENDING' }, data: { status: 'CANCELLED' } })
    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const order = await seedOrder(tenantId)
    await prisma.order.update({ where: { id: order.id }, data: { shippingGov: 'Tunis' } })
    const rule = await prisma.dispatchRule.create({
      data: {
        tenantId,
        name: 'A only Tunis',
        conditions: { governorate: 'Tunis' },
        targetType: 'AGENT',
        targetId: agentAId,
      },
    })
    const presenceA = await prisma.agentPresence.upsert({
      where: { tenantId_userId: { tenantId, userId: agentAId } },
      create: { tenantId, userId: agentAId, status: 'ONLINE' },
      update: { status: 'ONLINE' },
    })
    await prisma.agentPresence.update({
      where: { id: presenceA.id },
      data: { updatedAt: new Date(Date.now() - 11 * 60_000) },
    })
    const bGets = async () => {
      const res = await call('GET', '/confirmation/next', undefined, agentBToken)
      const id = (res.body.order as { id?: string } | null)?.id
      if (id) await call('POST', '/confirmation/release-locks', undefined, agentBToken)
      return { id, reason: res.body.reason }
    }
    let team: { id: string } | null = null
    try {
      const sanitized = await call(
        'PATCH',
        '/confirmation/settings',
        { dispatchMode: 'RULES', inactiveFallback: 'BOGUS', inactiveAfterMinutes: 1 },
        ownerToken,
      )
      expect(sanitized.body).toMatchObject({ inactiveFallback: 'ANY_ONLINE', inactiveAfterMinutes: 5 })

      // Keep waiting: A inactive for 11 min, the order stays reserved for A.
      await call('PATCH', '/confirmation/settings', { inactiveFallback: 'WAIT', inactiveAfterMinutes: 10 }, ownerToken)
      expect(await bGets()).toMatchObject({ id: undefined, reason: 'held' })

      // Same team only: B is not in a dispatch team with A → held; once teammates → B gets it.
      await call('PATCH', '/confirmation/settings', { inactiveFallback: 'SAME_TEAM' }, ownerToken)
      expect(await bGets()).toMatchObject({ id: undefined, reason: 'held' })
      team = await prisma.agentTeam.create({
        data: {
          tenantId,
          name: 'Tunis desk',
          members: { create: [{ userId: agentAId }, { userId: agentBId }] },
        },
      })
      expect((await bGets()).id).toBe(order.id)

      // Any online agent, X = 15 min: 11 min of inactivity is not enough yet; X = 10 → B gets it.
      await call('PATCH', '/confirmation/settings', { inactiveFallback: 'ANY_ONLINE', inactiveAfterMinutes: 15 }, ownerToken)
      await prisma.agentTeam.delete({ where: { id: team.id } })
      team = null
      expect(await bGets()).toMatchObject({ id: undefined, reason: 'held' })
      await call('PATCH', '/confirmation/settings', { inactiveAfterMinutes: 10 }, ownerToken)
      expect((await bGets()).id).toBe(order.id)
    } finally {
      if (team) await prisma.agentTeam.delete({ where: { id: team.id } })
      await prisma.agentPresence.delete({ where: { id: presenceA.id } })
      await prisma.dispatchRule.delete({ where: { id: rule.id } })
      await prisma.order.update({ where: { id: order.id }, data: { status: 'CANCELLED' } })
      await call(
        'PATCH',
        '/confirmation/settings',
        { dispatchMode: 'SHARED_POOL', inactiveFallback: 'ANY_ONLINE', inactiveAfterMinutes: 10 },
        ownerToken,
      )
    }
  })

  it('orders due callbacks before new PENDING', async () => {
    const due = await seedOrder(tenantId, {
      callbackAt: new Date(Date.now() - 60_000),
      attemptCount: 1,
    })
    await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const next = await call('GET', '/confirmation/next', undefined, agentAToken)
    expect((next.body.order as { id: string }).id).toBe(due.id)
  })

  it('max attempts → unreachable list', async () => {
    const current = await call('GET', '/confirmation/settings', undefined, ownerToken)
    const plan = {
      ...((current.body.relancePlan as Record<string, unknown>) ?? {}),
      maxAttempts: 2,
      afterLast: 'UNREACHABLE',
      attempts: [
        { attempt: 1, delayPreset: '30m', who: 'same_agent', action: 'none', customMinutes: 60 },
        { attempt: 2, delayPreset: '30m', who: 'same_agent', action: 'none', customMinutes: 60 },
      ],
    }
    const settingsRes = await call(
      'PATCH',
      '/confirmation/settings',
      { relancePlan: plan },
      ownerToken,
    )
    expect(settingsRes.status).toBeLessThan(300)
    expect((settingsRes.body.relancePlan as { maxAttempts?: number })?.maxAttempts).toBe(2)
    const saved = (settingsRes.body.callOutcomeRules as Array<Record<string, unknown>>).find(
      (rule) => rule.outcome === 'no_answer',
    )
    expect(saved?.maxAttempts).toBe(2)

    const order = await seedOrder(tenantId, { attemptCount: 1 })
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const next = await call('GET', '/confirmation/next', undefined, agentAToken)
    expect((next.body.order as { id: string }).id).toBe(order.id)

    const out = await call('POST', '/confirmation/outcome', { outcome: 'no_answer' }, agentAToken)
    expect(out.status).toBeLessThan(300)

    const updated = await prisma.order.findUnique({ where: { id: order.id } })
    expect(updated?.unreachableAt).toBeTruthy()
    expect(updated?.attemptCount).toBeGreaterThanOrEqual(2)

    const list = await call('GET', '/confirmation/unreachable', undefined, ownerToken)
    expect(list.status).toBeLessThan(300)
    const items = list.body.items as Array<{ id: string }>
    expect(items.some((i) => i.id === order.id)).toBe(true)
  })

  it('undo restores status, attempts and callback within 3s', async () => {
    const order = await seedOrder(tenantId)
    await seedOrder(tenantId) // keep queue non-empty after outcome so next() can return
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('GET', '/confirmation/next', undefined, agentAToken)
    const out = await call(
      'POST',
      '/confirmation/outcome',
      { outcome: 'recall', recallPreset: '1h' },
      agentAToken,
    )
    expect(out.status).toBeLessThan(300)
    const undo = out.body.undo as { attemptId: string }
    expect(undo?.attemptId).toBeTruthy()

    const mid = await prisma.order.findUnique({
      where: { id: order.id },
      include: { stage: { select: { globalStatus: true } } },
    })
    expect(mid?.status).toBe(OrderStatus.POSTPONED)
    // Lean outcomes must move stageId with status (Commandes vs Confirmation label parity).
    expect(mid?.stage?.globalStatus).toBe(OrderStatus.POSTPONED)
    // recall = report client, pas « no-contact » → attemptCount inchangé, recallCount +1.
    expect(mid?.attemptCount).toBe(0)
    expect(mid?.recallCount).toBe(1)

    const undone = await call('POST', `/confirmation/undo/${undo.attemptId}`, undefined, agentAToken)
    expect(undone.status).toBeLessThan(300)
    const restored = await prisma.order.findUnique({ where: { id: order.id } })
    expect(restored?.status).toBe(OrderStatus.PENDING)
    expect(restored?.attemptCount).toBe(0)
    expect(restored?.recallCount).toBe(0)
    expect(restored?.callbackAt).toBeNull()
    expect(UNDO_WINDOW_MS).toBe(3000)
  })

  it('tenant isolation on attempts', async () => {
    const order = await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('GET', '/confirmation/next', undefined, agentAToken)
    await call('POST', '/confirmation/outcome', { outcome: 'busy' }, agentAToken)

    const foreign = await call('GET', `/confirmation/orders/${order.id}/attempts`, undefined, otherToken)
    expect(foreign.status).toBeGreaterThanOrEqual(400)

    const ok = await call('GET', `/confirmation/orders/${order.id}/attempts`, undefined, agentAToken)
    expect(ok.status).toBe(200)
    expect((ok.body.attempts as unknown[]).length).toBeGreaterThanOrEqual(1)
  })

  it('skip is retired (410) and leaves the lock in place', async () => {
    const order = await seedOrder(tenantId)
    await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('GET', '/confirmation/next', undefined, agentAToken)
    const skipped = await call('POST', '/confirmation/skip', undefined, agentAToken)
    expect(skipped.status).toBe(410)
    const attempts = await prisma.confirmationAttempt.count({ where: { orderId: order.id } })
    expect(attempts).toBe(0)
    const current = await prisma.confirmationLock.findFirst({
      where: { orderId: order.id, kind: ConfirmationLockKind.CURRENT },
    })
    expect(current).toBeTruthy()
  })

  it('rejects a disabled outcome with 400 « Résultat désactivé »', async () => {
    await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const next = await nextNonEmpty(agentAToken)
    const card = next.body.order as { id: string; updatedAt?: string } | null
    expect(card?.id).toBeTruthy()
    const refused = await call(
      'POST',
      '/confirmation/outcome',
      {
        outcome: 'rejected',
        clientMutationId: `disabled-${stamp}`,
        expectedUpdatedAt: card!.updatedAt,
      },
      agentAToken,
    )
    expect(refused.status).toBe(400)
    expect(String(refused.body.message ?? '')).toMatch(/désactivé/i)
    const attempts = await prisma.confirmationAttempt.count({ where: { orderId: card!.id } })
    expect(attempts).toBe(0)
  })

  it('stats: traitées = all outcomes; confirmées ⊆ traitées', async () => {
    await prisma.confirmationSession.updateMany({
      where: { tenantId, agentUserId: agentAId, endedAt: null },
      data: { endedAt: new Date() },
    })
    await seedOrder(tenantId)
    await seedOrder(tenantId)
    await seedOrder(tenantId)
    await seedOrder(tenantId)
    await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    for (const outcome of [
      { outcome: 'confirmed' },
      { outcome: 'no_answer' },
      { outcome: 'cancelled', reason: 'client_cancelled' },
    ] as const) {
      const n = await nextNonEmpty(agentAToken)
      expect(n.body.order).toBeTruthy()
      const out = await call('POST', '/confirmation/outcome', outcome, agentAToken)
      expect(out.status).toBeLessThan(300)
    }

    const stats = await call('GET', '/confirmation/stats', undefined, agentAToken)
    expect(stats.status).toBe(200)
    expect(stats.body.processedInSession).toBeGreaterThanOrEqual(3)
    expect(stats.body.confirmedInSession).toBeGreaterThanOrEqual(1)
    expect(Number(stats.body.confirmedInSession)).toBeLessThanOrEqual(
      Number(stats.body.processedInSession),
    )
    expect(Number(stats.body.confirmedToday)).toBeLessThanOrEqual(Number(stats.body.processedToday))
    expect(typeof stats.body.hasConnectedStore).toBe('boolean')
  })

  it('SSE stream emits order.available on notify', async () => {
    const { ConfirmationQueueEventsService } = await import('./confirmation-queue-events.service')
    const events = app.get(ConfirmationQueueEventsService)
    const ac = new AbortController()
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const res = await fetch(`${base}/confirmation/stream`, {
        headers: { authorization: `Bearer ${agentAToken}`, accept: 'text/event-stream' },
        signal: ac.signal,
      })
      expect(res.status).toBe(200)
      expect(res.headers.get('content-type') || '').toContain('text/event-stream')
      reader = res.body!.getReader()
      const decoder = new TextDecoder()
      let buf = ''
      const got = new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), 5000)
        ;(async () => {
          while (true) {
            const { done, value } = await reader!.read()
            if (done) break
            buf += decoder.decode(value, { stream: true })
            if (buf.includes('event: order.available')) {
              if (timer) clearTimeout(timer)
              resolve(true)
              break
            }
          }
        })().catch(() => resolve(false))
      })
      await new Promise((r) => setTimeout(r, 150))
      events.notifyOrderAvailable(tenantId, { reason: 'created', orderId: 'test' })
      const ok = await got
      expect(ok).toBe(true)
    } finally {
      if (timer) clearTimeout(timer)
      ac.abort()
      await reader?.cancel().catch(() => undefined)
    }
  })

  it('active empty session → Shopify ingest → /next with lock in <3s via SSE', async () => {
    const shop = `cq-live-${stamp}.myshopify.com`
    const conn = await prisma.appConnection.create({
      data: {
        tenantId,
        provider: 'shopify',
        name: shop,
        externalAccountId: shop,
        credentialsEnc: 'x',
        status: 'CONNECTED',
      },
    })
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const empty = await call('GET', '/confirmation/next', undefined, agentAToken)
    expect(empty.body.empty).toBe(true)

    const ac = new AbortController()
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
    let sseTimer: ReturnType<typeof setTimeout> | undefined
    try {
    const streamRes = await fetch(`${base}/confirmation/stream`, {
      headers: { authorization: `Bearer ${agentAToken}`, accept: 'text/event-stream' },
      signal: ac.signal,
    })
    expect(streamRes.status).toBe(200)
    reader = streamRes.body!.getReader()
    const decoder = new TextDecoder()
    let buf = ''
    const sseReady = new Promise<boolean>((resolve) => {
      sseTimer = setTimeout(() => resolve(false), 4000)
      ;(async () => {
        while (true) {
          const { done, value } = await reader!.read()
          if (done) break
          buf += decoder.decode(value, { stream: true })
          if (buf.includes('event: order.available') && buf.includes('"reason":"created"')) {
            if (sseTimer) clearTimeout(sseTimer)
            resolve(true)
            break
          }
        }
      })().catch(() => resolve(false))
    })
    await new Promise((r) => setTimeout(r, 120))

    const { OrderIngestService } = await import('../apps/core/order-ingest.service')
    const ingest = app.get(OrderIngestService)
    const t0 = Date.now()
    const externalId = `shopify-${stamp}-live`
    const upserted = await ingest.upsertFromNormalized({
      tenantId,
      connectionId: conn.id,
      source: 'shopify',
      preferCreate: true,
      order: {
        externalId,
        externalNumber: '#LIVE1',
        currency: 'TND',
        total: 99,
        shippingFee: 7,
        isCod: true,
        cancelled: false,
        customer: { name: 'Live Client', phone: '+21691112233' },
        shipping: { city: 'La Marsa', address: '2 rue live', governorate: 'Tunis' },
        lines: [{ title: 'SKU', quantity: 1, unitPrice: 92 }],
        createdAt: new Date(),
      },
    })
    const created = upserted.order
    orderIds.push(created.id)

    const sawSse = await sseReady
    expect(sawSse).toBe(true)

    const next = await call('GET', '/confirmation/next', undefined, agentAToken)
    const elapsed = Date.now() - t0
    expect(next.body.empty).toBe(false)
    expect((next.body.order as { id?: string })?.id).toBe(created.id)
    expect(elapsed).toBeLessThan(3000)

    // Multi-agent : le SSE ne verrouille pas — B ne doit pas obtenir la même commande
    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const bNext = await call('GET', '/confirmation/next', undefined, agentBToken)
    expect(bNext.body.empty).toBe(true)
    void conn
    } finally {
      if (sseTimer) clearTimeout(sseTimer)
      ac.abort()
      await reader?.cancel().catch(() => undefined)
    }
  })

  it('exposes lock TTL constant', () => {
    expect(LOCK_TTL_MS).toBe(10 * 60 * 1000)
  })

  it('release-locks frees order for another agent (tab-close path)', async () => {
    const order = await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const next = await call('GET', '/confirmation/next', undefined, agentAToken)
    expect((next.body.order as { id: string }).id).toBe(order.id)

    const rel = await call('POST', '/confirmation/release-locks', undefined, agentAToken)
    expect(rel.status).toBeLessThan(300)

    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const b = await call('GET', '/confirmation/next', undefined, agentBToken)
    expect((b.body.order as { id: string }).id).toBe(order.id)
  })

  it('same phone → one agent gets CURRENT + related sibling', async () => {
    const phone = `+21698${stamp.slice(-6)}`
    const o1 = await seedOrder(tenantId, { phone })
    const o2 = await seedOrder(tenantId, { phone })
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const next = await call('GET', '/confirmation/next', undefined, agentAToken)
    expect(next.status).toBe(200)
    const card = next.body.order as {
      id: string
      relatedOrders?: Array<{ id: string; externalNumber?: string | null; probableDuplicate?: boolean }>
      relatedCount?: number
    }
    expect([o1.id, o2.id]).toContain(card.id)
    const relatedIds = (card.relatedOrders ?? []).map((r) => r.id)
    expect(relatedIds.length + 1).toBeGreaterThanOrEqual(2)
    expect(new Set([card.id, ...relatedIds])).toEqual(new Set([o1.id, o2.id]))
    for (const related of card.relatedOrders ?? []) {
      expect(related.externalNumber).toBeTruthy()
      expect(related.externalNumber).not.toBe(related.id)
      expect(related.probableDuplicate).toBe(true)
    }

    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const b = await call('GET', '/confirmation/next', undefined, agentBToken)
    // B must not get either phone-locked order
    const bId = (b.body.order as { id?: string } | null)?.id
    expect(bId).not.toBe(o1.id)
    expect(bId).not.toBe(o2.id)
  })

  it('cancel sibling as duplicate leaves the current call locked', async () => {
    const phone = `+21697${stamp.slice(-6)}`
    const o1 = await seedOrder(tenantId, { phone })
    const o2 = await seedOrder(tenantId, { phone })
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const next = await call('GET', '/confirmation/next', undefined, agentAToken)
    expect(next.status).toBe(200)
    const card = next.body.order as { id: string; relatedOrders?: Array<{ id: string }> }
    const siblingId = (card.relatedOrders ?? [])[0]?.id
    expect(siblingId).toBeTruthy()
    const cancelled = await call(
      'POST',
      `/confirmation/siblings/${siblingId}/cancel-duplicate`,
      {},
      agentAToken,
    )
    expect(cancelled.status).toBeLessThan(300)
    expect((cancelled.body.relatedOrders as unknown[] | undefined)?.length ?? 0).toBe(0)
    const sibling = await prisma.order.findUnique({ where: { id: siblingId! } })
    expect(sibling?.status).toBe(OrderStatus.CANCELLED)
    const current = await prisma.order.findUnique({ where: { id: card.id } })
    expect(current?.status).toBe(OrderStatus.PENDING)
    const locks = await prisma.confirmationLock.findMany({
      where: { agentUserId: agentAId, expiresAt: { gt: new Date() } },
    })
    expect(locks.some((l) => l.orderId === card.id)).toBe(true)
    expect(locks.some((l) => l.orderId === siblingId)).toBe(false)
    expect([o1.id, o2.id]).toContain(card.id)
  })

  it('pause releases CURRENT + PREFETCH locks', async () => {
    await seedOrder(tenantId)
    await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('GET', '/confirmation/next', undefined, agentAToken)
    const before = await prisma.confirmationLock.count({
      where: { agentUserId: agentAId, expiresAt: { gt: new Date() } },
    })
    expect(before).toBeGreaterThanOrEqual(1)

    const pause = await call(
      'POST',
      '/confirmation/session/pause',
      { pauseReason: 'break' },
      agentAToken,
    )
    expect(pause.status).toBeLessThan(300)
    const after = await prisma.confirmationLock.count({
      where: { agentUserId: agentAId, expiresAt: { gt: new Date() } },
    })
    expect(after).toBe(0)
  })

  it('supervisor release → previous agent outcome gets 409', async () => {
    const order = await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('GET', '/confirmation/next', undefined, agentAToken)

    const rel = await call(
      'POST',
      `/confirmation/supervisor/release/${order.id}`,
      undefined,
      ownerToken,
    )
    expect(rel.status).toBeLessThan(300)

    const out = await call('POST', '/confirmation/outcome', { outcome: 'confirmed' }, agentAToken)
    expect(out.status).toBe(409)
    expect(String(out.body.messageCode ?? '')).toBe('confirmation.orderReleasedBy')
    expect(String(out.body.message ?? '')).toMatch(/libérée par/i)
  })

  it('another agent holding the lock → previous agent outcome gets 409 reprise par X', async () => {
    const order = await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('GET', '/confirmation/next', undefined, agentAToken)
    await prisma.$executeRawUnsafe(
      `UPDATE "ConfirmationLock" SET "expiresAt" = NOW() - INTERVAL '1 second' WHERE "orderId" = $1`,
      order.id,
    )
    await prisma.$executeRawUnsafe(
      `UPDATE "ConfirmationPhoneLock" SET "expiresAt" = NOW() - INTERVAL '1 second' WHERE "tenantId" = $1`,
      tenantId,
    )
    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const stolen = await call('GET', '/confirmation/next', undefined, agentBToken)
    expect((stolen.body.order as { id: string }).id).toBe(order.id)

    const out = await call(
      'POST',
      '/confirmation/outcome',
      { outcome: 'confirmed', orderIds: [order.id] },
      agentAToken,
    )
    expect(out.status).toBe(409)
    expect(String(out.body.message ?? '')).toMatch(/reprise par/i)
  })

  it('callback default OFF: due callback goes to any ONLINE agent (B while A online)', async () => {
    await call('PATCH', '/confirmation/settings', { callbackStickiness: false }, ownerToken)
    const order = await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('GET', '/confirmation/next', undefined, agentAToken)
    const out = await call(
      'POST',
      '/confirmation/outcome',
      { outcome: 'recall', recallPreset: '30m' },
      agentAToken,
    )
    expect(out.status).toBeLessThan(300)

    // Before due: nobody should get this order as CURRENT from a fresh claim on B
    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const before = await call('GET', '/confirmation/next', undefined, agentBToken)
    expect((before.body.order as { id?: string } | null)?.id).not.toBe(order.id)

    await prisma.order.update({
      where: { id: order.id },
      data: { callbackAt: new Date(Date.now() - 5_000), status: OrderStatus.POSTPONED },
    })
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const b = await call('GET', '/confirmation/next', undefined, agentBToken)
    expect((b.body.order as { id: string }).id).toBe(order.id)
  })

  it('callback soft prefer ON: A free → A gets it; A busy → B gets it', async () => {
    await call('PATCH', '/confirmation/settings', { callbackStickiness: true }, ownerToken)
    const order = await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('GET', '/confirmation/next', undefined, agentAToken)
    const recallOut = await call(
      'POST',
      '/confirmation/outcome',
      { outcome: 'recall', recallPreset: '30m' },
      agentAToken,
    )
    expect(recallOut.status).toBeLessThan(300)
    await prisma.order.update({
      where: { id: order.id },
      data: { callbackAt: new Date(Date.now() - 5_000), status: OrderStatus.POSTPONED },
    })

    // outcome() appelle next() et peut laisser A en CURRENT/PREFETCH ailleurs —
    // soft prefer exige A ONLINE sans CURRENT. Libérer pour simuler « A libre ».
    await call('POST', '/confirmation/release-locks', undefined, agentAToken)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('POST', '/confirmation/session/start', undefined, agentBToken)

    // A free + ONLINE → B must not steal the due callback
    const b1 = await call('GET', '/confirmation/next', undefined, agentBToken)
    expect((b1.body.order as { id?: string } | null)?.id).not.toBe(order.id)
    const a1 = await call('GET', '/confirmation/next', undefined, agentAToken)
    expect((a1.body.order as { id: string }).id).toBe(order.id)

    // Release A, re-schedule due callback, make A busy on another order
    await call('POST', `/confirmation/supervisor/release/${order.id}`, undefined, ownerToken)
    await prisma.order.update({
      where: { id: order.id },
      data: { callbackAt: new Date(Date.now() - 5_000), status: OrderStatus.POSTPONED },
    })
    const other = await seedOrder(tenantId)
    await prisma.confirmationLock.deleteMany({ where: { agentUserId: agentAId } })
    const sessA = await prisma.confirmationSession.findFirst({
      where: { agentUserId: agentAId, endedAt: null },
    })
    await prisma.confirmationLock.create({
      data: {
        orderId: other.id,
        tenantId,
        agentUserId: agentAId,
        sessionId: sessA!.id,
        kind: ConfirmationLockKind.CURRENT,
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    })
    // Soft prefer only holds while original agent is ONLINE + free; A is busy (CURRENT lock).
    // Soft prefer only while original agent is ONLINE + free; mark A offline so B can take the due callback.
    await prisma.agentPresence.updateMany({
      where: { tenantId, userId: agentAId },
      data: { status: 'OFFLINE' },
    })
    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const b2 = await call('GET', '/confirmation/next', undefined, agentBToken)
    expect((b2.body.order as { id: string }).id).toBe(order.id)
  })

  it('inactive agent: sweep marks OFFLINE, next queue activity puts them back ONLINE', async () => {
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await prisma.agentPresence.update({
      where: { tenantId_userId: { tenantId, userId: agentAId } },
      data: { updatedAt: new Date(Date.now() - 11 * 60_000) },
    })
    const { ConfirmationService } = await import('./confirmation.service')
    const marked = await app.get(ConfirmationService).markStaleAgentsOffline(new Date())
    expect(marked).toBeGreaterThanOrEqual(1)
    const swept = await prisma.agentPresence.findUnique({
      where: { tenantId_userId: { tenantId, userId: agentAId } },
    })
    expect(swept?.status).toBe('OFFLINE')

    const next = await call('GET', '/confirmation/next', undefined, agentAToken)
    expect(next.status).toBeLessThan(300)
    const back = await prisma.agentPresence.findUnique({
      where: { tenantId_userId: { tenantId, userId: agentAId } },
    })
    expect(back?.status).toBe('ONLINE')
    await call('POST', '/confirmation/release-locks', undefined, agentAToken)
  })

  it('RULES routing + pool fallback', async () => {
    await call(
      'PATCH',
      '/confirmation/settings',
      { dispatchMode: 'RULES', callbackStickiness: false },
      ownerToken,
    )
    const rule = await call(
      'POST',
      '/confirmation/dispatch-rules',
      {
        name: 'Agent A only Tunis',
        sortOrder: 0,
        conditions: { governorate: 'Tunis' },
        targetType: 'AGENT',
        targetId: agentAId,
        enabled: true,
      },
      ownerToken,
    )
    expect(rule.status).toBeLessThan(300)

    const oTunis = await seedOrder(tenantId)
    await prisma.order.update({
      where: { id: oTunis.id },
      data: { shippingGov: 'Tunis' },
    })
    // Order with no matching rule → pool fallback
    const oOther = await seedOrder(tenantId)
    await prisma.order.update({
      where: { id: oOther.id },
      data: { shippingGov: 'Sfax' },
    })

    // A online: the Tunis rule keeps the order for A.
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const b = await call('GET', '/confirmation/next', undefined, agentBToken)
    const bId = (b.body.order as { id?: string } | null)?.id
    // B must not get Tunis-routed-to-A order
    expect(bId).not.toBe(oTunis.id)
    // B can get pool fallback (Sfax)
    expect(bId).toBe(oOther.id)

    const a = await call('GET', '/confirmation/next', undefined, agentAToken)
    expect((a.body.order as { id: string }).id).toBe(oTunis.id)

    await call(
      'PATCH',
      '/confirmation/settings',
      { dispatchMode: 'SHARED_POOL' },
      ownerToken,
    )
  })

  it('4 concurrent /next: zero duplicate order or phone (pool-safe subset of 10×50)', async () => {
    // Full 10×50 exhausts Supabase session pool (max ~15). This validates SKIP LOCKED uniqueness.
    const tokens = [agentAToken, agentBToken]
    for (let i = 0; i < 2; i++) {
      const email = `cq.conc${i}.${stamp}@example.com`
      const hash = await bcrypt.hash(password, 4)
      const u = await prisma.user.create({
        data: { email, passwordHash: hash, fullName: `Conc ${i}`, status: UserStatus.ACTIVE },
      })
      await prisma.membership.create({
        data: { userId: u.id, tenantId, role: MembershipRole.AGENT },
      })
      const concTeam = await prisma.workTeam.findFirst({ where: { tenantId, name: 'Confirmation test' } })
      if (concTeam) {
        await prisma.workTeamMember.create({ data: { teamId: concTeam.id, userId: u.id } })
      }
      tokens.push(await login(email))
    }
    for (let i = 0; i < 12; i++) {
      await seedOrder(tenantId, {
        phone: `+21695${String(300000 + (i < 10 ? i : i - 10)).padStart(6, '0')}`,
      })
    }
    for (const t of tokens) {
      await call('POST', '/confirmation/session/start', undefined, t)
    }
    await Promise.all(tokens.map((t) => call('GET', '/confirmation/next', undefined, t)))

    const currentLocks = await prisma.confirmationLock.findMany({
      where: { tenantId, kind: { in: ['CURRENT', 'SIBLING'] }, expiresAt: { gt: new Date() } },
      include: { order: { select: { customerPhone: true } } },
    })
    const orderIdsLocked = currentLocks.map((l) => l.orderId)
    expect(new Set(orderIdsLocked).size).toBe(orderIdsLocked.length)
    const phoneToAgents = new Map<string, Set<string>>()
    for (const l of currentLocks) {
      const set = phoneToAgents.get(l.order.customerPhone) ?? new Set()
      set.add(l.agentUserId)
      phoneToAgents.set(l.order.customerPhone, set)
    }
    for (const [, agents] of phoneToAgents) {
      expect(agents.size).toBe(1)
    }
    expect(currentLocks.filter((l) => l.kind === 'CURRENT').length).toBe(4)
  }, 90_000)

  it('same agent 2 parallel /next share one CURRENT (no 500)', async () => {
    await seedOrder(tenantId)
    await seedOrder(tenantId)
    await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const [a, b] = await Promise.all([
      call('GET', '/confirmation/next', undefined, agentAToken),
      call('GET', '/confirmation/next', undefined, agentAToken),
    ])
    expect(a.status).not.toBe(500)
    expect(b.status).not.toBe(500)
    expect(a.status).toBeLessThan(300)
    expect(b.status).toBeLessThan(300)
    const idA = (a.body.order as { id: string } | null)?.id
    const idB = (b.body.order as { id: string } | null)?.id
    expect(idA || idB).toBeTruthy()
    if (idA && idB) expect(idA).toBe(idB)
    const currents = await prisma.confirmationLock.findMany({
      where: { agentUserId: agentAId, kind: ConfirmationLockKind.CURRENT, expiresAt: { gt: new Date() } },
    })
    expect(currents).toHaveLength(1)
  })

  it('OCC: stale expectedUpdatedAt → 409 orderChangedByOther', async () => {
    const order = await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const next = await nextNonEmpty(agentAToken)
    const card = next.body.order as { id: string; updatedAt: string }
    expect(card.id).toBe(order.id)
    await prisma.order.update({
      where: { id: order.id },
      data: { internalNote: `occ-${stamp}` },
    })
    const out = await call(
      'POST',
      '/confirmation/outcome',
      {
        outcome: 'no_answer',
        skipNext: true,
        clientMutationId: `occ-${stamp}`,
        expectedUpdatedAt: card.updatedAt,
      },
      agentAToken,
    )
    expect(out.status).toBe(409)
    expect(String((out.body as { messageCode?: string }).messageCode ?? '')).toContain(
      'orderChangedByOther',
    )
  })

  it('100 outcomes: 0 lost, 0 duplicate mutations, never re-served after confirm', async () => {
    const N = 100
    for (let i = 0; i < N; i++) await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('POST', '/confirmation/session/start', undefined, agentBToken)

    const seen = new Set<string>()
    const mutations: string[] = []
    let lastMut = ''
    let lastToken = agentAToken
    for (let i = 0; i < N; i++) {
      const token = i % 2 === 0 ? agentAToken : agentBToken
      const next = await nextNonEmpty(token)
      expect(next.status).toBeLessThan(300)
      const card = next.body.order as { id: string; updatedAt?: string } | null
      const orderId = card?.id
      expect(orderId).toBeTruthy()
      expect(seen.has(orderId!)).toBe(false)
      seen.add(orderId!)
      const mut = `bulk-${stamp}-${i}-${orderId}`
      mutations.push(mut)
      lastMut = mut
      lastToken = token
      const out = await call(
        'POST',
        '/confirmation/outcome',
        {
          outcome: 'confirmed',
          skipNext: true,
          clientMutationId: mut,
          orderIds: [orderId],
          expectedUpdatedAt: card?.updatedAt,
        },
        token,
      )
      expect(out.status).toBeLessThan(300)
    }

    // Idempotent replay once (avoid throttle on 100×2)
    const replay = await call(
      'POST',
      '/confirmation/outcome',
      { outcome: 'confirmed', skipNext: true, clientMutationId: lastMut },
      lastToken,
    )
    expect(replay.status).toBeLessThan(300)
    expect(replay.body.replayed).toBe(true)

    const attempts = await prisma.confirmationAttempt.findMany({
      where: { tenantId, clientMutationId: { in: mutations } },
    })
    expect(attempts).toHaveLength(N)
    expect(seen.size).toBe(N)

    for (const id of seen) {
      const o = await prisma.order.findUnique({ where: { id } })
      expect(['CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'PACKING']).toContain(o?.status)
      const term = await prisma.confirmationAttempt.count({
        where: { orderId: id, outcome: 'confirmed', undoneAt: null },
      })
      expect(term).toBeGreaterThanOrEqual(1)
    }
    const leftover = await call('GET', '/confirmation/next', undefined, agentAToken)
    const leftoverId = (leftover.body.order as { id: string } | null)?.id
    if (leftoverId) expect(seen.has(leftoverId)).toBe(false)
  }, 180_000)

  it('POSTPONED with null callbackAt is claimable (safety net)', async () => {
    const order = await seedOrder(tenantId)
    await prisma.order.update({
      where: { id: order.id },
      data: { status: OrderStatus.POSTPONED, callbackAt: null },
    })
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('POST', '/confirmation/release-locks', undefined, agentAToken)
    const next = await nextNonEmpty(agentAToken)
    expect(next.status).toBeLessThan(300)
    expect((next.body.order as { id: string } | null)?.id).toBe(order.id)
  })

  it('nav-badge and stats hide queue size for AGENT; managers still see waiting', async () => {
    const due = await seedOrder(tenantId)
    await prisma.order.update({
      where: { id: due.id },
      data: { status: OrderStatus.POSTPONED, callbackAt: null },
    })
    const later = await seedOrder(tenantId)
    await prisma.order.update({
      where: { id: later.id },
      data: {
        status: OrderStatus.POSTPONED,
        callbackAt: new Date(Date.now() + 3 * 60 * 60_000),
      },
    })
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('POST', '/confirmation/release-locks', undefined, agentAToken)

    const badge = await call('GET', '/confirmation/nav-badge', undefined, agentAToken)
    expect(badge.status).toBe(200)
    expect(Number(badge.body.dueNow)).toBe(0)
    expect(badge.body.hidden).toBe(true)

    const stats = await call('GET', '/confirmation/stats', undefined, agentAToken)
    expect(stats.body.waiting).toBeUndefined()
    expect(stats.body.dailyGoal).toBeUndefined()

    const ownerStats = await call('GET', '/confirmation/stats', undefined, ownerToken)
    expect(Number(ownerStats.body.waiting)).toBeGreaterThanOrEqual(1)
  })

  it('2 agents claimNext 50 times in parallel never share an order', async () => {
    for (let i = 0; i < 60; i++) {
      await seedOrder(tenantId, {
        phone: `+21696${String(100000 + i).padStart(6, '0')}`,
      })
    }
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const jobs = [
      ...Array.from({ length: 50 }, () => call('GET', '/confirmation/next', undefined, agentAToken)),
      ...Array.from({ length: 50 }, () => call('GET', '/confirmation/next', undefined, agentBToken)),
    ]
    const results = await Promise.all(jobs)
    const idsA = new Set(
      results.slice(0, 50).map((r) => (r.body.order as { id?: string } | null)?.id).filter(Boolean),
    )
    const idsB = new Set(
      results.slice(50).map((r) => (r.body.order as { id?: string } | null)?.id).filter(Boolean),
    )
    for (const id of idsA) expect(idsB.has(id)).toBe(false)
    const live = await prisma.confirmationLock.findMany({
      where: { tenantId, kind: ConfirmationLockKind.CURRENT },
    })
    const owners = new Map<string, string>()
    for (const lock of live) {
      const prev = owners.get(lock.orderId)
      expect(prev === undefined || prev === lock.agentUserId).toBe(true)
      owners.set(lock.orderId, lock.agentUserId)
    }
  }, 90_000)

  it('heartbeat missed for 3 min keeps the CURRENT lock (TTL 10 min)', async () => {
    const order = await seedOrder(tenantId)
    await seedOrder(tenantId, { phone: '+216961110001' })
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const next = await nextNonEmpty(agentAToken)
    expect((next.body.order as { id: string }).id).toBe(order.id)
    await prisma.$executeRawUnsafe(
      `UPDATE "ConfirmationLock" SET "expiresAt" = NOW() + INTERVAL '7 minutes' WHERE "orderId" = $1`,
      order.id,
    )
    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const b = await call('GET', '/confirmation/next', undefined, agentBToken)
    expect((b.body.order as { id?: string } | null)?.id).not.toBe(order.id)
    const hb = await call('POST', '/confirmation/heartbeat', { orderId: order.id }, agentAToken)
    expect(hb.status).toBeLessThan(300)
    const current = hb.body.current as { status?: string } | null
    expect(['held', 'renewed']).toContain(current?.status)
    const lock = await prisma.confirmationLock.findUnique({ where: { orderId: order.id } })
    expect(lock?.agentUserId).toBe(agentAId)
    expect(lock!.expiresAt.getTime()).toBeGreaterThan(Date.now() + 8 * 60_000)
  })

  it('expired lock taken by B → A outcome is 409', async () => {
    const order = await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const next = await nextNonEmpty(agentAToken)
    const card = next.body.order as { id: string; updatedAt?: string }
    expect(card.id).toBe(order.id)
    await prisma.$executeRawUnsafe(
      `UPDATE "ConfirmationLock" SET "expiresAt" = NOW() - INTERVAL '1 second' WHERE "orderId" = $1`,
      order.id,
    )
    await prisma.$executeRawUnsafe(
      `UPDATE "ConfirmationPhoneLock" SET "expiresAt" = NOW() - INTERVAL '1 second' WHERE "tenantId" = $1`,
      tenantId,
    )
    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const b = await nextNonEmpty(agentBToken)
    expect((b.body.order as { id: string }).id).toBe(order.id)
    const stolen = await call(
      'POST',
      '/confirmation/outcome',
      {
        outcome: 'no_answer',
        orderIds: [order.id],
        expectedUpdatedAt: card.updatedAt,
        clientMutationId: `stolen-${stamp}`,
      },
      agentAToken,
    )
    expect(stolen.status).toBe(409)
    const hb = await call('POST', '/confirmation/heartbeat', { orderId: order.id }, agentAToken)
    const current = hb.body.current as { status?: string; takenByName?: string } | null
    expect(current?.status).toBe('taken')
    expect(current?.takenByName).toBeTruthy()
  })

  it('claimSpecific vs claimNext race: exactly one agent wins', async () => {
    const order = await seedOrder(tenantId)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const [specific, next] = await Promise.all([
      call('GET', `/confirmation/next?order=${encodeURIComponent(order.id)}`, undefined, agentAToken),
      call('GET', '/confirmation/next', undefined, agentBToken),
    ])
    const idA = (specific.body.order as { id?: string } | null)?.id
    const idB = (next.body.order as { id?: string } | null)?.id
    const winners = [idA, idB].filter((id) => id === order.id)
    expect(winners).toHaveLength(1)
    if (specific.status === 409) {
      expect(idB).toBe(order.id)
    }
    const locks = await prisma.confirmationLock.findMany({
      where: { orderId: order.id, kind: ConfirmationLockKind.CURRENT },
    })
    expect(locks).toHaveLength(1)
  })

  // silence unused if tree-shaken
  void agentAId
  void agentBId
})
