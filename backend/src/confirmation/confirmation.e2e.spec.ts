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
    await prisma.confirmationAttempt.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.confirmationLock.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.confirmationSession.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.tenantConfirmationSettings.deleteMany({
      where: { tenantId: { in: [tenantId, otherTenantId] } },
    })
    if (orderIds.length) {
      await prisma.orderStatusHistory.deleteMany({ where: { orderId: { in: orderIds } } })
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } })
    }
    await prisma.workTeamMember.deleteMany({ where: { team: { tenantId: { in: [tenantId, otherTenantId] } } } })
    await prisma.workTeam.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.membership.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.user.deleteMany({
      where: { email: { in: [ownerEmail, agentAEmail, agentBEmail, otherOwnerEmail] } },
    })
    // Bag formats (Unité / ×N) are created automatically for every product: they pin the variants.
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    // Bag formats (Unité / ×N) are created automatically for every product: they pin the variants.
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId: { in: [tenantId, otherTenantId] } } })
    await prisma.tenant.deleteMany({ where: { id: { in: [tenantId, otherTenantId] } } })
    await app.close()
    await prisma.$disconnect()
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
    const res = await fetch(`${base}/confirmation/stream`, {
      headers: { authorization: `Bearer ${agentAToken}`, accept: 'text/event-stream' },
      signal: ac.signal,
    })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type') || '').toContain('text/event-stream')
    const reader = res.body!.getReader()
    const decoder = new TextDecoder()
    let buf = ''
    const got = new Promise<boolean>((resolve) => {
      const t = setTimeout(() => resolve(false), 5000)
      ;(async () => {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buf += decoder.decode(value, { stream: true })
          if (buf.includes('event: order.available')) {
            clearTimeout(t)
            resolve(true)
            break
          }
        }
      })().catch(() => resolve(false))
    })
    await new Promise((r) => setTimeout(r, 150))
    events.notifyOrderAvailable(tenantId, { reason: 'created', orderId: 'test' })
    const ok = await got
    ac.abort()
    expect(ok).toBe(true)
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
    const streamRes = await fetch(`${base}/confirmation/stream`, {
      headers: { authorization: `Bearer ${agentAToken}`, accept: 'text/event-stream' },
      signal: ac.signal,
    })
    expect(streamRes.status).toBe(200)
    const reader = streamRes.body!.getReader()
    const decoder = new TextDecoder()
    let buf = ''
    const sseReady = new Promise<boolean>((resolve) => {
      const t = setTimeout(() => resolve(false), 4000)
      ;(async () => {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buf += decoder.decode(value, { stream: true })
          if (buf.includes('event: order.available') && buf.includes('"reason":"created"')) {
            clearTimeout(t)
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
    ac.abort()
    expect(next.body.empty).toBe(false)
    expect((next.body.order as { id?: string })?.id).toBe(created.id)
    expect(elapsed).toBeLessThan(3000)

    // Multi-agent : le SSE ne verrouille pas — B ne doit pas obtenir la même commande
    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const bNext = await call('GET', '/confirmation/next', undefined, agentBToken)
    expect(bNext.body.empty).toBe(true)
    void conn
  })

  it('exposes lock TTL constant', () => {
    expect(LOCK_TTL_MS).toBe(2 * 60 * 1000)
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
      relatedOrders?: Array<{ id: string }>
      relatedCount?: number
    }
    expect([o1.id, o2.id]).toContain(card.id)
    const relatedIds = (card.relatedOrders ?? []).map((r) => r.id)
    expect(relatedIds.length + 1).toBeGreaterThanOrEqual(2)
    expect(new Set([card.id, ...relatedIds])).toEqual(new Set([o1.id, o2.id]))

    await call('POST', '/confirmation/session/start', undefined, agentBToken)
    const b = await call('GET', '/confirmation/next', undefined, agentBToken)
    // B must not get either phone-locked order
    const bId = (b.body.order as { id?: string } | null)?.id
    expect(bId).not.toBe(o1.id)
    expect(bId).not.toBe(o2.id)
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
    expect(String(out.body.message ?? '')).toMatch(/reprise/i)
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

  it('a line with no pack (custom line) keeps its quantity and its channel discount: no free quantity, no % change', async () => {
    // Even with the former « Modifier la quantité librement » permission: quantities are packs only.
    await prisma.workTeam.updateMany({
      where: { tenantId, name: 'Confirmation test' },
      data: { permissions: ['confirmation.view', 'confirmation.act', 'orders.view', 'confirmation.edit_quantity'] },
    })
    // EasySell-style order: 3 × 29 TND, 12 TND discount (13.7931 %), 7 TND shipping → 82 TND to collect.
    const order = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 82,
        shippingFee: 7,
        isCod: true,
        customerName: 'Remise Client',
        customerPhone: `+2169${String(77000000 + orderIds.length).padStart(8, '0')}`,
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue remise',
        shippingGov: 'Tunis',
        lines: [
          { title: 'Cire', quantity: 3, unitPrice: 29, channelDiscountPct: 13.7931, mappingStatus: 'CUSTOM', lineType: 'CUSTOM' },
        ],
      },
    })
    orderIds.push(order.id)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const sess = await prisma.confirmationSession.findFirstOrThrow({ where: { agentUserId: agentAId, endedAt: null } })
    await prisma.confirmationLock.deleteMany({ where: { agentUserId: agentAId } })
    await prisma.confirmationLock.create({
      data: {
        orderId: order.id,
        tenantId,
        agentUserId: agentAId,
        sessionId: sess.id,
        kind: ConfirmationLockKind.CURRENT,
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    })
    const line = (quantity: number, channelDiscountPct?: number) => ({
      title: 'Cire',
      quantity,
      unitPrice: 29,
      mappingStatus: 'CUSTOM',
      lineType: 'CUSTOM',
      ...(channelDiscountPct !== undefined ? { channelDiscountPct } : {}),
    })
    const patch = (lines: unknown[]) => call('PATCH', `/confirmation/order/${order.id}`, { lines }, agentAToken)

    for (const refused of [[line(2, 13.7931)], [line(4)], [line(3, 60)], [line(3, 0)]]) {
      const res = await patch(refused)
      expect(res.status).toBe(400)
      expect(res.body).toMatchObject({ messageCode: 'confirmation.packOnly', messageParams: { product: 'Cire' } })
    }
    const o = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(Number(o.total)).toBe(82)
    // The line kept as it is (with or without its %) still saves, nothing changes.
    expect((await patch([line(3)])).status).toBe(200)
    expect((await patch([line(3, 13.7931)])).status).toBe(200)
    expect(Number((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).total)).toBe(82)
    await prisma.workTeam.updateMany({
      where: { tenantId, name: 'Confirmation test' },
      data: { permissions: ['confirmation.view', 'confirmation.act', 'orders.view'] },
    })
  })

  it('EasySell order (qty 2, QUANTITY DISCOUNT −9.98, free shipping): the confirmation card and the COD label say 39.920', async () => {
    const { OrderIngestService } = await import('../apps/core/order-ingest.service')
    const { mapShopifyOrder } = await import('../apps/providers/shopify/shopify-mapper')
    const { orderCod } = await import('../shipping/cod-amount')
    const shop = `es-card-${stamp}.myshopify.com`
    const conn = await prisma.appConnection.create({
      data: { tenantId, provider: 'shopify', name: shop, externalAccountId: shop, credentialsEnc: 'x', status: 'CONNECTED' },
    })
    const payload = {
      id: `9100${stamp.slice(-8)}`,
      name: '#ES1056',
      created_at: new Date().toISOString(),
      currency: 'TND',
      financial_status: 'pending',
      gateway: 'Cash on Delivery (COD)',
      payment_gateway_names: ['Cash on Delivery (COD)'],
      total_line_items_price: '49.90',
      total_discounts: '9.98',
      subtotal_price: '39.92',
      total_shipping_price_set: { shop_money: { amount: '0.00', currency_code: 'TND' } },
      shipping_lines: [{ title: 'Livraison gratuite', price: '0.00' }],
      total_price: '39.92',
      discount_applications: [
        { type: 'automatic', title: 'QUANTITY DISCOUNT', value: '20.0', value_type: 'percentage', allocation_method: 'across', target_selection: 'all', target_type: 'line_item' },
      ],
      shipping_address: { first_name: 'Med', last_name: 'Test', phone: '+21692447177', address1: 'Tunis', city: 'Tunis', province: 'Ariana' },
      line_items: [
        {
          id: 1,
          product_id: 7101,
          variant_id: 71010,
          sku: 'ES-WAX2',
          title: 'Selling Plans Ski Wax',
          variant_title: 'Default Title',
          quantity: 2,
          price: '24.95',
          total_discount: '9.98',
          discount_allocations: [{ amount: '9.98', discount_application_index: 0 }],
          requires_shipping: true,
        },
      ],
    }
    const up = await app.get(OrderIngestService).upsertFromNormalized({
      tenantId,
      connectionId: conn.id,
      source: 'shopify',
      preferCreate: true,
      order: mapShopifyOrder(payload as never),
    })
    const orderId = up.order.id
    orderIds.push(orderId)

    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const sess = await prisma.confirmationSession.findFirstOrThrow({ where: { agentUserId: agentAId, endedAt: null } })
    await prisma.confirmationLock.deleteMany({ where: { agentUserId: agentAId } })
    await prisma.confirmationLock.create({
      data: {
        orderId,
        tenantId,
        agentUserId: agentAId,
        sessionId: sess.id,
        kind: ConfirmationLockKind.CURRENT,
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    })

    type Card = {
      subtotal: number
      shippingFee: number
      total: number
      discountLabel: string | null
      lines: Array<{ quantity: number; unitPrice: number; discountPct: number; discountAmount: number }>
    }
    const expectCard = (card: Card) => {
      expect(card.lines[0]).toMatchObject({ quantity: 2, unitPrice: 24.95, discountAmount: 9.98 })
      expect(card.lines[0]!.discountPct).toBeCloseTo(20, 3)
      expect(card.subtotal).toBe(49.9)
      expect(card.shippingFee).toBe(0)
      expect(card.total).toBe(39.92)
      expect(card.discountLabel).toBe('QUANTITY DISCOUNT')
    }
    // 1. the claim path (the card the agent gets from « Appels à confirmer »: held order → lean row)
    const next = await call('GET', '/confirmation/next', undefined, agentAToken)
    expect((next.body.order as { id: string }).id).toBe(orderId)
    expectCard(next.body.order as Card)
    // 2. the held card again (page reload) and 3. the full card after an unrelated PATCH (delivery note)
    const again = await call('GET', '/confirmation/next', undefined, agentAToken)
    expect((again.body.order as { id: string }).id).toBe(orderId)
    expectCard(again.body.order as Card)
    const patched = await call('PATCH', `/confirmation/order/${orderId}`, { deliveryNote: 'appeler avant' }, agentAToken)
    expectCard(patched.body.order as Card)
    // 4. the label / manifest COD amount
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    expect(orderCod(stored)).toEqual({ fee: 0, total: 39.92 })
    expect(Number(stored.total)).toBe(39.92)
  })

  it('agent removes the delivery line before confirming: fee 0, total follows, history entry', async () => {
    const order = await prisma.order.create({
      data: {
        tenantId,
        source: 'shopify',
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 46.92,
        shippingFee: 7,
        isCod: true,
        customerName: 'Livraison Client',
        customerPhone: `+2169${String(78000000 + orderIds.length).padStart(8, '0')}`,
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue livraison',
        shippingGov: 'Tunis',
        lines: [
          { title: 'Cire', quantity: 2, unitPrice: 24.95, channelDiscountPct: 20, mappingStatus: 'CUSTOM', lineType: 'CUSTOM' },
        ],
      },
    })
    orderIds.push(order.id)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const sess = await prisma.confirmationSession.findFirstOrThrow({ where: { agentUserId: agentAId, endedAt: null } })
    await prisma.confirmationLock.deleteMany({ where: { agentUserId: agentAId } })
    await prisma.confirmationLock.create({
      data: {
        orderId: order.id,
        tenantId,
        agentUserId: agentAId,
        sessionId: sess.id,
        kind: ConfirmationLockKind.CURRENT,
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    })
    const res = await call('PATCH', `/confirmation/order/${order.id}`, { shippingFee: 0 }, agentAToken)
    expect(res.status).toBe(200)
    const card = res.body.order as { shippingFee: number; total: number; subtotal: number }
    expect(card).toMatchObject({ shippingFee: 0, total: 39.92, subtotal: 49.9 })
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect([Number(stored.shippingFee), Number(stored.total)]).toEqual([0, 39.92])
    const history = await prisma.orderStatusHistory.findMany({
      where: { orderId: order.id, reason: { contains: 'Frais de livraison' } },
    })
    expect(history).toHaveLength(1)
  })

  it('agent sets the delivery fee to any amount (0 → 7 → 3): total follows, history logged, « Modifié » flag set', async () => {
    const order = await prisma.order.create({
      data: {
        tenantId,
        source: 'shopify',
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 39.92,
        shippingFee: 0,
        isCod: true,
        customerName: 'Edit Livraison',
        customerPhone: `+2169${String(79000000 + orderIds.length).padStart(8, '0')}`,
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue edit',
        shippingGov: 'Tunis',
        lines: [
          { title: 'Cire', quantity: 2, unitPrice: 24.95, channelDiscountPct: 20, mappingStatus: 'CUSTOM', lineType: 'CUSTOM' },
        ],
      },
    })
    orderIds.push(order.id)
    await call('POST', '/confirmation/session/start', undefined, agentAToken)
    const sess = await prisma.confirmationSession.findFirstOrThrow({ where: { agentUserId: agentAId, endedAt: null } })
    await prisma.confirmationLock.deleteMany({ where: { agentUserId: agentAId } })
    await prisma.confirmationLock.create({
      data: {
        orderId: order.id,
        tenantId,
        agentUserId: agentAId,
        sessionId: sess.id,
        kind: ConfirmationLockKind.CURRENT,
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    })
    const patch = (shippingFee: number) =>
      call('PATCH', `/confirmation/order/${order.id}`, { shippingFee }, agentAToken).then(
        (r) => r.body.order as { shippingFee: number; total: number; shippingFeeEdited: boolean },
      )
    const before = await call('GET', '/confirmation/next', undefined, agentAToken)
    expect((before.body.order as { shippingFeeEdited: boolean }).shippingFeeEdited).toBe(false)
    expect(await patch(7)).toMatchObject({ shippingFee: 7, total: 46.92, shippingFeeEdited: true })
    expect(await patch(3)).toMatchObject({ shippingFee: 3, total: 42.92, shippingFeeEdited: true })
    const claimed = await call('GET', '/confirmation/next', undefined, agentAToken)
    expect(claimed.body.order).toMatchObject({ shippingFee: 3, total: 42.92, shippingFeeEdited: true })
    const history = await prisma.orderStatusHistory.findMany({
      where: { orderId: order.id, reason: { contains: 'Frais de livraison' } },
      orderBy: { enteredAt: 'asc' },
    })
    expect(history.map((h) => h.reason)).toEqual([
      expect.stringContaining('0,000 → 7,000'),
      expect.stringContaining('7,000 → 3,000'),
    ])
  })

  describe('quantity offers: agents pick an offer, never type a quantity', () => {
    let waxId = ''
    let waxProductId = ''
    let gripId = ''
    let gripProductId = ''
    let n = 0

    async function lockFor(token: string, userId: string, orderId: string) {
      await call('POST', '/confirmation/session/start', undefined, token)
      const sess = await prisma.confirmationSession.findFirstOrThrow({ where: { agentUserId: userId, endedAt: null } })
      await prisma.confirmationLock.deleteMany({ where: { agentUserId: userId } })
      await prisma.confirmationLock.create({
        data: {
          orderId,
          tenantId,
          agentUserId: userId,
          sessionId: sess.id,
          kind: ConfirmationLockKind.CURRENT,
          expiresAt: new Date(Date.now() + 10 * 60_000),
        },
      })
    }

    async function easySellOrder(lines: unknown[], total: number, fee = 0) {
      n += 1
      const order = await prisma.order.create({
        data: {
          tenantId,
          source: 'shopify',
          status: OrderStatus.PENDING,
          currency: 'TND',
          total,
          shippingFee: fee,
          isCod: true,
          customerName: 'Offre Client',
          customerPhone: `+2169${String(78000000 + n * 7 + orderIds.length).padStart(8, '0')}`,
          shippingCity: 'La Marsa',
          shippingAddress: '1 rue offre',
          shippingGov: 'Tunis',
          lines: lines as never,
        },
      })
      orderIds.push(order.id)
      return order
    }

    // EasySell line: 2 × 24.95 with the channel's −20 % (−9.98) = 39.92.
    const waxLine = (extra: Record<string, unknown> = {}) => ({
      title: 'Ski Wax',
      quantity: 2,
      unitPrice: 24.95,
      channelDiscountPct: (9.98 / 49.9) * 100,
      channelDiscountLabel: 'QUANTITY DISCOUNT',
      variantId: waxId,
      productId: waxProductId,
      mappingStatus: 'MAPPED',
      ...extra,
    })
    const patch = (orderId: string, body: unknown, token = agentAToken) =>
      call('PATCH', `/confirmation/order/${orderId}`, body, token)

    beforeAll(async () => {
      waxProductId = (await prisma.product.create({ data: { tenantId, title: 'Ski Wax' } })).id
      waxId = (
        await prisma.variant.create({ data: { tenantId, productId: waxProductId, title: 'Default Title', price: 24.95 } })
      ).id
      gripProductId = (await prisma.product.create({ data: { tenantId, title: 'Grip' } })).id
      gripId = (
        await prisma.variant.create({ data: { tenantId, productId: gripProductId, title: 'Default Title', price: 10 } })
      ).id
    })

    it('switching 2 → 3 units re-prices the line and the COD total (52.390), logs history, and ×1 / back work', async () => {
      const order = await easySellOrder([waxLine()], 39.92)
      await lockFor(agentAToken, agentAId, order.id)
      const up = await patch(order.id, { offerChange: { lineIndex: 0, units: 3 } })
      expect(up.status).toBe(200)
      const card = up.body.order as {
        total: number
        subtotal: number
        lines: Array<{ quantity: number; discountAmount: number }>
      }
      // 3 × 24.95 = 74.85, −30 % (22.455 → 22.46) → 52.39; delivery stays 0.
      expect(card).toMatchObject({ total: 52.39, subtotal: 74.85 })
      expect(card.lines[0]).toMatchObject({ quantity: 3, discountAmount: 22.46 })
      const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
      expect(Number(stored.total)).toBe(52.39)
      const history = await prisma.orderStatusHistory.findMany({
        where: { orderId: order.id, reason: { startsWith: 'Pack changé' } },
      })
      expect(history).toHaveLength(1)
      expect(history[0]!.reason).toBe('Pack changé : 2 → 3 unités (39,920 → 52,390 TND) · Ski Wax')
      // Coded, so the journal shows it in EN / AR too.
      expect(history[0]!.reasonCode).toBe('packChanged')
      expect(history[0]!.reasonParams).toMatchObject({ from: '2', to: '3', before: '39,920', after: '52,390', currency: 'TND' })
      const { formatStoredReason } = await import('@afterlead/shared')
      expect(formatStoredReason(history[0]!, 'en')).toBe('Pack changed: 2 → 3 units (39,920 → 52,390 TND) · Ski Wax')

      const one = await patch(order.id, {
        offerChange: { lineIndex: 0, units: 1, reason: 'Client une unité' },
      })
      expect((one.body.order as { total: number }).total).toBe(24.95)
      const two = await patch(order.id, { offerChange: { lineIndex: 0, units: 2 } })
      expect((two.body.order as { total: number }).total).toBe(39.92)
    })

    it('offer switch keeps the delivery fee and unknown offers are refused', async () => {
      const order = await easySellOrder([waxLine()], 46.92, 7)
      await lockFor(agentAToken, agentAId, order.id)
      const res = await patch(order.id, { offerChange: { lineIndex: 0, units: 3 } })
      expect((res.body.order as { total: number }).total).toBe(59.39)
      expect((await patch(order.id, { offerChange: { lineIndex: 0, units: 9 } })).status).toBe(400)
      expect((await patch(order.id, { offerChange: { lineIndex: 5, units: 2 } })).status).toBe(404)
    })

    it('add a product with an offer (no quantity input): the workspace default applies, a product override wins', async () => {
      const order = await easySellOrder([waxLine()], 39.92)
      await lockFor(agentAToken, agentAId, order.id)
      // Grip ×2 = 20 − 20 % = 16.
      const first = await patch(order.id, { addOffer: { variantId: gripId, units: 2 } })
      expect(first.status).toBe(200)
      const card = first.body.order as { total: number; lines: Array<{ title: string; quantity: number }> }
      expect(card.lines.map((l) => [l.title, l.quantity])).toEqual([['Ski Wax', 2], ['Grip', 2]])
      expect(card.total).toBe(55.92)
      const added = await prisma.orderStatusHistory.findMany({
        where: { orderId: order.id, reason: { contains: 'Produit ajouté' } },
      })
      expect(added).toHaveLength(1)

      // Product override: Grip ×3 at a fixed 21 TND (admin sets it through the API).
      const set = await call('PUT', `/offers/variants/${gripId}`, { offers: [{ units: 3, price: 21 }] }, ownerToken)
      expect(set.status).toBe(200)
      const third = await patch(order.id, { addOffer: { variantId: gripId, units: 3 } })
      // The Grip line already exists: the ×3 offer (21) is added as a second Grip line, never merged.
      expect((third.body.order as { lines: unknown[]; total: number }).lines).toHaveLength(3)
      expect((third.body.order as { total: number }).total).toBe(76.92)
      await prisma.variantOffer.deleteMany({ where: { variantId: gripId } })
    })

    it('adding offers of a product already in the cart adds lines: 3 units + 2 units = 5, total 52.390 + 39.920', async () => {
      // EasySell ×3 line at the offer price: 74.85 − 22.46 = 52.39.
      const order = await easySellOrder([waxLine({ quantity: 3, channelDiscountPct: (22.46 / 74.85) * 100 })], 52.39)
      await lockFor(agentAToken, agentAId, order.id)
      const res = await patch(order.id, { addOffer: { variantId: waxId, units: 2 } })
      expect(res.status).toBe(200)
      const card = res.body.order as { total: number; lines: Array<{ title: string; quantity: number; discountAmount: number }> }
      expect(card.lines.map((l) => [l.title, l.quantity])).toEqual([['Ski Wax', 3], ['Ski Wax', 2]])
      expect(card.lines.reduce((s, l) => s + l.quantity, 0)).toBe(5)
      expect(card.total).toBe(92.31)
      const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
      expect(Number(stored.total)).toBe(92.31)
      expect((stored.lines as Array<{ quantity: number }>).map((l) => l.quantity)).toEqual([3, 2])
      const history = await prisma.orderStatusHistory.findMany({
        where: { orderId: order.id, reason: { contains: 'Offre ajoutée' } },
      })
      expect(history.map((h) => h.reason)).toEqual(['Offre ajoutée : 2 unités (+39,920) · Ski Wax'])

      // The same offer can be added again; removing one line keeps the other.
      const again = await patch(order.id, { addOffer: { variantId: waxId, units: 2 } })
      expect((again.body.order as { total: number; lines: unknown[] }).lines).toHaveLength(3)
      expect((again.body.order as { total: number }).total).toBe(132.23)
      const removed = await patch(order.id, { removeLine: { lineIndex: 2 } })
      expect((removed.body.order as { total: number }).total).toBe(92.31)
    })

    it('a Shopify line that matches no pack is kept as is; it can switch to a real pack, never back to its free value', async () => {
      // Shopify ×2 at 42.415 (−15 %): the ×2 pack is 39.920 (−20 %).
      const order = await easySellOrder([waxLine({ channelDiscountPct: 15 })], 42.415)
      await lockFor(agentAToken, agentAId, order.id)
      const kept = await patch(order.id, { lines: [waxLine({ channelDiscountPct: 15 })] })
      expect(kept.status).toBe(200)
      expect(kept.body.order as { total: number; lines: Array<{ quantity: number }> }).toMatchObject({
        total: 42.415,
        lines: [{ quantity: 2 }],
      })
      expect((await patch(order.id, { offerChange: { lineIndex: 0, units: 1 } })).status).toBe(400)
      expect((await patch(order.id, { offerChange: { lineIndex: 0, units: 1 } })).body).toMatchObject({
        messageCode: 'confirmation.shopifyPackLowerReasonRequired',
      })
      const res = await patch(order.id, {
        offerChange: { lineIndex: 0, units: 1, reason: 'Client veut une seule unité' },
      })
      expect(res.status).toBe(200)
      expect((res.body.order as { total: number }).total).toBe(24.95)
      const journal = await prisma.orderStatusHistory.findMany({
        where: { orderId: order.id, reason: { contains: 'Pack Shopify réduit' } },
      })
      expect(journal.map((h) => h.reason)).toEqual([
        'Pack Shopify réduit : 2 → 1 unité (42,415 → 24,950 TND) · Ski Wax — Client veut une seule unité',
      ])
      expect(journal[0]?.reasonCode).toBe('packLoweredShopifyOne')
      const back = await patch(order.id, { lines: [waxLine({ channelDiscountPct: 15 })] })
      expect(back.status).toBe(400)
      expect(back.body).toMatchObject({ messageCode: 'confirmation.packOnly' })
      // The ×2 pack is still there.
      const two = await patch(order.id, { offerChange: { lineIndex: 0, units: 2 } })
      expect((two.body.order as { total: number }).total).toBe(39.92)
      // Removing the line is still allowed.
      const removed = await patch(order.id, { lines: [] })
      expect(removed.status).toBe(200)
    })

    it('no free quantity edit: line quantity / price / discount changes are a 400 (pack only), packs and removal stay', async () => {
      const order = await easySellOrder(
        [waxLine(), { title: 'Grip', quantity: 1, unitPrice: 10, variantId: gripId, productId: gripProductId, mappingStatus: 'MAPPED' }],
        49.92,
      )
      await lockFor(agentAToken, agentAId, order.id)
      const row = (extra: Record<string, unknown>) => ({
        title: 'Ski Wax',
        quantity: 2,
        unitPrice: 24.95,
        variantId: waxId,
        productId: waxProductId,
        mappingStatus: 'MAPPED',
        channelDiscountPct: (9.98 / 49.9) * 100,
        ...extra,
      })
      const grip = { title: 'Grip', quantity: 1, unitPrice: 10, variantId: gripId, productId: gripProductId, mappingStatus: 'MAPPED' }
      const free = await patch(order.id, { lines: [row({ quantity: 5 }), grip] })
      expect(free.status).toBe(400)
      expect(free.body).toMatchObject({
        messageCode: 'confirmation.packOnly',
        messageParams: { product: 'Ski Wax', quantity: 5 },
        message: '« Ski Wax » : 5 unité(s) à ce prix ne correspond à aucun pack. Choisissez un des packs du produit.',
      })
      expect((await patch(order.id, { lines: [row({ unitPrice: 1 }), grip] })).status).toBe(400)
      expect((await patch(order.id, { lines: [row({ channelDiscountPct: 0 }), grip] })).status).toBe(400)
      expect((await patch(order.id, { lines: [row({ quantity: 3, channelDiscountPct: 5 }), grip] })).status).toBe(400)
      expect((await patch(order.id, { lines: [row({}), grip, { ...grip, variantId: undefined, title: 'Autre' }] })).status).toBe(400)
      const kept = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
      expect(Number(kept.total)).toBe(49.92)
      // A real pack sent as lines (×3 at −30 %) is accepted: the server sets the exact %, the journal says so.
      const pack = await patch(order.id, { lines: [row({ quantity: 3, channelDiscountPct: undefined }), grip] })
      expect(pack.status).toBe(200)
      expect((pack.body.order as { total: number }).total).toBe(62.39)
      const journal = await prisma.orderStatusHistory.findMany({
        where: { orderId: order.id, reason: { startsWith: 'Pack changé' } },
      })
      expect(journal.map((h) => h.reason)).toEqual(['Pack changé : 2 → 3 unités (39,920 → 52,390 TND) · Ski Wax'])
      expect((await patch(order.id, { lines: [row({}), grip] })).status).toBe(200)
      // Removing a line (same quantities on the rest) is fine.
      const removal = await patch(order.id, { lines: [row({})] })
      expect(removal.status).toBe(200)
      expect((removal.body.order as { total: number }).total).toBe(39.92)
    })

    it('remove a line, replace a line by another product (upsell) and add a legacy pack: all by offer, none by quantity', async () => {
      const order = await easySellOrder(
        [waxLine(), { title: 'Grip', quantity: 1, unitPrice: 10, variantId: gripId, productId: gripProductId, mappingStatus: 'MAPPED' }],
        49.92,
      )
      await lockFor(agentAToken, agentAId, order.id)
      // Replace Ski Wax (2 units) by Grip: keeps the quantity when it is an offered size → 2 × 10 −20 % = 16.
      const replaced = await patch(order.id, { replaceLine: { lineIndex: 0, variantId: gripId } })
      expect(replaced.status).toBe(200)
      const card = replaced.body.order as { total: number; lines: Array<{ title: string; quantity: number }> }
      expect(card.lines[0]).toMatchObject({ title: 'Grip', quantity: 2 })
      expect(card.total).toBe(26)
      // Remove the second line.
      const removed = await patch(order.id, { removeLine: { lineIndex: 1 } })
      expect((removed.body.order as { total: number; lines: unknown[] }).lines).toHaveLength(1)
      expect((removed.body.order as { total: number }).total).toBe(16)
      const history = await prisma.orderStatusHistory.findMany({
        where: { orderId: order.id, OR: [{ reason: { contains: 'Produit remplacé' } }, { reason: { contains: 'Produit retiré' } }] },
      })
      expect(history).toHaveLength(2)

      // A legacy pack (bundle / quantity-offer variant) has no offers: one unit at its price, never 2.
      const packId = (
        await prisma.variant.create({
          data: { tenantId, productId: gripProductId, title: 'Pack 3', price: 30, isBundle: true },
        })
      ).id
      expect((await patch(order.id, { addOffer: { variantId: packId, units: 2 } })).status).toBe(400)
      const pack = await patch(order.id, { addOffer: { variantId: packId, units: 1 } })
      expect((pack.body.order as { total: number }).total).toBe(46)
    })

    it('owner / admin and a team with the former free-quantity permission get the same 400: packs only', async () => {
      const order = await easySellOrder([waxLine()], 39.92)
      const ownerId = (await prisma.user.findFirstOrThrow({ where: { email: ownerEmail } })).id
      await lockFor(ownerToken, ownerId, order.id)
      const free = await patch(order.id, { lines: [waxLine({ quantity: 5 })] }, ownerToken)
      expect(free.status).toBe(400)
      expect(free.body).toMatchObject({ messageCode: 'confirmation.packOnly' })

      const order2 = await easySellOrder([waxLine()], 39.92)
      await prisma.workTeam.updateMany({
        where: { tenantId, name: 'Confirmation test' },
        data: { permissions: ['confirmation.view', 'confirmation.act', 'orders.view', 'confirmation.edit_quantity'] },
      })
      await lockFor(agentAToken, agentAId, order2.id)
      expect((await patch(order2.id, { lines: [waxLine({ quantity: 4 })] })).status).toBe(400)
      await prisma.workTeam.updateMany({
        where: { tenantId, name: 'Confirmation test' },
        data: { permissions: ['confirmation.view', 'confirmation.act', 'orders.view'] },
      })
      expect(Number((await prisma.order.findUniqueOrThrow({ where: { id: order2.id } })).total)).toBe(39.92)
    })

    it('where packs come from: the product’s own, else the workspace defaults, else ×1 at the unit price only', async () => {
      const soloProduct = (await prisma.product.create({ data: { tenantId, title: 'Solo' } })).id
      const solo = (
        await prisma.variant.create({ data: { tenantId, productId: soloProduct, title: 'Default Title', price: 49.95 } })
      ).id
      const packsOf = async () => {
        const res = await call('GET', `/offers/variants?variantIds=${solo}`, undefined, agentAToken)
        expect(res.status).toBe(200)
        const view = (res.body.items as Array<{ offers: Array<{ units: number; price: number | null; discountPct: number | null; source: string }> }>)[0]!
        return view.offers.map((o) => [o.units, o.price ?? o.discountPct, o.source])
      }
      const defaults = await prisma.tenantOfferDefault.findMany({ where: { tenantId } })
      try {
        // b. workspace defaults (×2 −20 %, ×3 −30 %).
        expect(await packsOf()).toEqual([
          [1, null, 'base'],
          [2, 20, 'default'],
          [3, 30, 'default'],
        ])
        // a. the product's own pack wins for its size.
        expect((await call('PUT', `/offers/variants/${solo}`, { offers: [{ units: 2, price: 89.9 }] }, ownerToken)).status).toBe(200)
        expect(await packsOf()).toEqual([
          [1, null, 'base'],
          [2, 89.9, 'override'],
          [3, 30, 'default'],
        ])
        // c. no own pack, no workspace default: ×1 at the unit price only (a read-only chip in the app).
        await call('PUT', `/offers/variants/${solo}`, { offers: [{ units: 2, reset: true }] }, ownerToken)
        await prisma.tenantOfferDefault.deleteMany({ where: { tenantId } })
        expect(await packsOf()).toEqual([[1, null, 'base']])
        // An order line of this product: ×1 is the only pack; ×2 at 99.900 imported from Shopify is kept, never re-sent.
        const order = await easySellOrder(
          [{ title: 'Solo', quantity: 2, unitPrice: 49.95, variantId: solo, productId: soloProduct, mappingStatus: 'MAPPED' }],
          99.9,
        )
        await lockFor(agentAToken, agentAId, order.id)
        const card = await patch(order.id, {
          lines: [{ title: 'Solo', quantity: 2, unitPrice: 49.95, variantId: solo, productId: soloProduct, mappingStatus: 'MAPPED' }],
        })
        expect(card.status).toBe(200)
        expect(card.body.order as { total: number; lines: Array<{ quantity: number; unitPrice: number }> }).toMatchObject({
          total: 99.9,
          lines: [{ quantity: 2, unitPrice: 49.95 }],
        })
        expect((await patch(order.id, { offerChange: { lineIndex: 0, units: 2 } })).status).toBe(400)
        expect((await patch(order.id, { offerChange: { lineIndex: 0, units: 1 } })).status).toBe(400)
        const one = await patch(order.id, {
          offerChange: { lineIndex: 0, units: 1, reason: 'Pas de pack ×2' },
        })
        expect((one.body.order as { total: number }).total).toBe(49.95)
      } finally {
        await prisma.variantOffer.deleteMany({ where: { variantId: solo } })
        await prisma.tenantOfferDefault.deleteMany({ where: { tenantId } })
        await prisma.tenantOfferDefault.createMany({
          data: defaults.map((d) => ({ tenantId, units: d.units, discountPct: d.discountPct })),
        })
      }
    })

    it('packs detected in past Shopify orders (same variant, quantity and total, ≥ 3 orders): suggested, never created', async () => {
      const product = (await prisma.product.create({ data: { tenantId, title: 'Detect' } })).id
      const variant = (
        await prisma.variant.create({ data: { tenantId, productId: product, title: 'Default Title', price: 49.95 } })
      ).id
      const line = (quantity: number) => ({ title: 'Detect', quantity, unitPrice: 49.95, variantId: variant, productId: product, mappingStatus: 'MAPPED' })
      const shopOrder = async (quantity: number, total: number, source = 'shopify') => {
        n += 1
        await prisma.order.create({
          data: {
            tenantId,
            source,
            status: OrderStatus.DELIVERED,
            currency: 'TND',
            total,
            shippingFee: 7,
            isCod: true,
            customerName: 'Detect',
            customerPhone: `+2169${String(76000000 + n * 7).padStart(8, '0')}`,
            shippingCity: 'La Marsa',
            shippingAddress: '1 rue detect',
            shippingGov: 'Tunis',
            lines: [line(quantity)] as never,
            originalLines: [line(quantity)] as never,
          },
        })
      }
      // ×2 at 89.900 on 3 Shopify orders (+ 7 delivery) → suggested; ×3 at 120 on 2 orders → not enough;
      // ×2 at 89.900 on manual orders do not count; ×2 at the workspace default (−20 % = 79.920) is already a pack.
      for (let i = 0; i < 3; i += 1) await shopOrder(2, 96.9)
      for (let i = 0; i < 2; i += 1) await shopOrder(3, 127)
      for (let i = 0; i < 3; i += 1) await shopOrder(2, 96.9, 'manual')
      for (let i = 0; i < 3; i += 1) await shopOrder(2, 86.92)

      const res = await call('GET', `/offers/detected?productId=${product}`, undefined, ownerToken)
      expect(res.status).toBe(200)
      expect(res.body.items).toEqual([{ variantId: variant, units: 2, price: 89.9, orders: 3 }])
      expect(await prisma.variantOffer.count({ where: { variantId: variant } })).toBe(0)
      expect((await call('GET', `/offers/detected?productId=${product}`, undefined, agentAToken)).status).toBe(403)

      // « Ajouter » = the owner saves it as the product's own pack; it is no longer suggested.
      expect((await call('PUT', `/offers/variants/${variant}`, { offers: [{ units: 2, price: 89.9 }] }, ownerToken)).status).toBe(200)
      const after = await call('GET', `/offers/detected?productId=${product}`, undefined, ownerToken)
      expect(after.body.items).toEqual([])
      await prisma.variantOffer.deleteMany({ where: { variantId: variant } })
    })

    it('offers API: specs per variant (sizes, default %, override), workspace defaults editable, agents cannot write', async () => {
      const specs = await call('GET', `/offers/variants?variantIds=${waxId}`, undefined, agentAToken)
      expect(specs.status).toBe(200)
      const wax = (specs.body.items as Array<{ unitPrice: number; offers: Array<{ units: number; discountPct: number | null; source: string }> }>)[0]!
      expect(wax.unitPrice).toBe(24.95)
      expect(wax.offers.map((o) => [o.units, o.discountPct, o.source])).toEqual([
        [1, null, 'base'],
        [2, 20, 'default'],
        [3, 30, 'default'],
      ])
      expect((await call('PUT', `/offers/variants/${waxId}`, { offers: [{ units: 2, discountPct: 10 }] }, agentAToken)).status).toBe(403)
      expect((await call('PUT', '/offers/defaults', { items: [{ units: 2, discountPct: 25 }, { units: 3, discountPct: 35 }] }, agentAToken)).status).toBe(403)

      expect((await call('PUT', '/offers/defaults', { items: [{ units: 2, discountPct: 25 }, { units: 3, discountPct: 35 }] }, ownerToken)).status).toBe(200)
      const after = await call('GET', `/offers/variants?variantIds=${waxId}`, undefined, agentAToken)
      expect((after.body.items as Array<{ offers: Array<{ units: number; discountPct: number | null }> }>)[0]!.offers.map((o) => o.discountPct)).toEqual([null, 25, 35])
      await call('PUT', `/offers/variants/${waxId}`, { offers: [{ units: 2, discountPct: 10 }] }, ownerToken)
      const over = await call('GET', `/offers/variants?variantIds=${waxId}`, undefined, agentAToken)
      expect((over.body.items as Array<{ offers: Array<{ units: number; discountPct: number | null; source: string }> }>)[0]!.offers[1]).toMatchObject({ units: 2, discountPct: 10, source: 'override' })
      await call('PUT', `/offers/variants/${waxId}`, { offers: [{ units: 2, reset: true }] }, ownerToken)
      await prisma.tenantOfferDefault.deleteMany({ where: { tenantId } })
      await prisma.tenantOfferDefault.createMany({
        data: [
          { tenantId, units: 2, discountPct: 20 },
          { tenantId, units: 3, discountPct: 30 },
        ],
      })
    })

    it('lines added in « + Ajouter » are tagged (same product = upsell, other product = cross_sell); points and analytics follow the tags', async () => {
      const order = await easySellOrder([waxLine()], 39.92)
      await prisma.order.update({ where: { id: order.id }, data: { originalLines: [waxLine()] as never } })
      await lockFor(agentAToken, agentAId, order.id)
      const up = await patch(order.id, { addOffer: { variantId: waxId, units: 1 } })
      expect(up.status).toBe(200)
      const both = await patch(order.id, { addOffer: { variantId: gripId, units: 2 } })
      const card = both.body.order as { lines: Array<{ title: string; source?: string }> }
      expect(card.lines.map((l) => [l.title, l.source ?? null])).toEqual([
        ['Ski Wax', null], // the customer's own line carries no tag
        ['Ski Wax', 'upsell'],
        ['Grip', 'cross_sell'],
      ])
      const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
      expect((stored.lines as Array<{ source?: string }>).map((l) => l.source ?? null)).toEqual([null, 'upsell', 'cross_sell'])
      // Added revenue per kind (catalog prices, before the offer discount): wax ×1 = 24.95, grip ×2 = 20.
      expect(Number(stored.upsellAmount)).toBe(24.95)
      expect(Number(stored.crossSellAmount)).toBe(20)
      expect(stored.sellChangeAgentId).toBe(agentAId)

      // Analytics › agents: added revenue per agent (upsell + cross-sell), one row per agent.
      const report = await call('GET', '/analytics/reports/agents?preset=last30d', undefined, ownerToken)
      expect(report.status).toBe(200)
      const rows = report.body.agents as Array<{ userId: string; upsellAmount?: number; crossSellAmount?: number; addedRevenue?: number }>
      const mine = rows.find((r) => r.userId === agentAId)
      expect(mine).toBeDefined()
      expect(mine!.upsellAmount).toBeGreaterThanOrEqual(24.95)
      expect(mine!.crossSellAmount).toBeGreaterThanOrEqual(20)
      expect(mine!.addedRevenue).toBeGreaterThanOrEqual(44.95)

      // Swapping the offer of a line keeps its tag; removing the line before it shifts nothing else.
      const switched = await patch(order.id, { offerChange: { lineIndex: 2, units: 3 } })
      expect((switched.body.order as { lines: Array<{ source?: string }> }).lines[2]!.source).toBe('cross_sell')
      const removed = await patch(order.id, { removeLine: { lineIndex: 1 } })
      expect((removed.body.order as { lines: Array<{ source?: string }> }).lines.map((l) => l.source ?? null)).toEqual([null, 'cross_sell'])
    })

    describe('cross-sell suggestions of « + Ajouter »', () => {
      let freeA = ''
      let freeAProduct = ''
      let freeB = ''
      let freeBProduct = ''
      let outProduct = ''
      let hitProduct = ''
      let hitVariant = ''
      const soldIds: string[] = []

      beforeAll(async () => {
        const mk = async (title: string, extra: Record<string, unknown> = {}, tracked = false) => {
          const product = await prisma.product.create({ data: { tenantId, title, ...extra } })
          const variant = await prisma.variant.create({
            data: { tenantId, productId: product.id, title: 'Default Title', price: 12, inventoryTracked: tracked },
          })
          return { product: product.id, variant: variant.id }
        }
        const a = await mk('Cross A')
        const b = await mk('Cross B')
        const out = await mk('Cross Out', {}, true) // tracked, no stock at all → out of stock
        const hit = await mk('Cross Hit')
        ;[freeA, freeAProduct, freeB, freeBProduct, outProduct, hitProduct, hitVariant] = [a.variant, a.product, b.variant, b.product, out.product, hit.product, hit.variant]
        // Last-30-days sellers: the out-of-stock one sells most, then Cross Hit, then Cross A, then Cross B.
        // Delivered orders kept out of `orderIds`: the per-test reset cancels those.
        const sold = async (variantId: string, productId: string, quantity: number) => {
          n += 1
          const o = await prisma.order.create({
            data: {
              tenantId,
              source: 'manual',
              status: OrderStatus.DELIVERED,
              currency: 'TND',
              total: quantity * 12,
              shippingFee: 0,
              isCod: true,
              customerName: 'Vendu',
              customerPhone: `+2169${String(79000000 + n * 7 + orderIds.length).padStart(8, '0')}`,
              shippingCity: 'La Marsa',
              shippingAddress: '1 rue vendu',
              shippingGov: 'Tunis',
              lines: [{ title: 'x', quantity, unitPrice: 12, variantId, productId, mappingStatus: 'MAPPED' }] as never,
            },
          })
          soldIds.push(o.id)
        }
        await sold(out.variant, out.product, 900)
        await sold(hit.variant, hit.product, 800)
        await sold(a.variant, a.product, 700)
        await sold(b.variant, b.product, 600)
      })

      afterAll(async () => {
        await prisma.order.deleteMany({ where: { id: { in: soldIds } } })
      })

      const suggest = async (productIds: string[], token = agentAToken) => {
        const res = await call('GET', `/offers/suggestions?productIds=${productIds.join(',')}`, undefined, token)
        expect(res.status).toBe(200)
        return res.body as { source: string; items: Array<{ productId: string; variantId: string; title: string; price: number }> }
      }

      it('without the admin\'s picks: the top sellers of the last 30 days, minus products already in the order and out-of-stock ones', async () => {
        const res = await suggest([waxProductId])
        expect(res.source).toBe('topSellers')
        expect(res.items.map((i) => i.productId)).toEqual([hitProduct, freeAProduct, freeBProduct]) // « Cross Out » (900) is skipped: no stock
        expect(res.items[0]).toMatchObject({ variantId: hitVariant, title: 'Cross Hit', price: 12 })
        // A product already in the order never comes back as a suggestion.
        const inOrder = await suggest([waxProductId, hitProduct])
        expect(inOrder.items.map((i) => i.productId)).not.toContain(hitProduct)
        expect(inOrder.items.map((i) => i.productId).slice(0, 2)).toEqual([freeAProduct, freeBProduct])
      })

      it('fewer than 3 top sellers left: the list is completed with in-stock catalogue products (never one in the order, never out of stock)', async () => {
        const res = await suggest([waxProductId, hitProduct, freeAProduct])
        const ids = res.items.map((i) => i.productId)
        expect(ids[0]).toBe(freeBProduct)
        expect(ids.length).toBeLessThanOrEqual(3)
        for (const id of [waxProductId, hitProduct, freeAProduct, outProduct]) expect(ids).not.toContain(id)
        expect(new Set(ids).size).toBe(ids.length)
      })

      it('the admin\'s « Produits suggérés » come first (max 3, never itself, active products only)', async () => {
        expect((await call('PATCH', `/inventory/products/${waxProductId}`, { suggestedProductIds: [freeBProduct, outProduct, freeAProduct] }, agentAToken)).status).toBe(403)
        const set = await call('PATCH', `/inventory/products/${waxProductId}`, { suggestedProductIds: [freeBProduct, outProduct, freeAProduct] }, ownerToken)
        expect(set.status).toBe(200)
        expect(set.body.suggestedProductIds).toEqual([freeBProduct, outProduct, freeAProduct])
        const res = await suggest([waxProductId])
        expect(res.source).toBe('manual')
        // Their order is kept; the out-of-stock pick is left out.
        expect(res.items.map((i) => i.productId)).toEqual([freeBProduct, freeAProduct])

        expect((await call('PATCH', `/inventory/products/${waxProductId}`, { suggestedProductIds: [freeAProduct, freeBProduct, hitProduct, outProduct] }, ownerToken)).status).toBe(400)
        expect((await call('PATCH', `/inventory/products/${waxProductId}`, { suggestedProductIds: ['nope'] }, ownerToken)).status).toBe(400)
        // Itself is silently dropped.
        const self = await call('PATCH', `/inventory/products/${waxProductId}`, { suggestedProductIds: [waxProductId, hitProduct] }, ownerToken)
        expect(self.body.suggestedProductIds).toEqual([hitProduct])

        // Every pick already in the order (or out of stock) → back to the top sellers.
        await call('PATCH', `/inventory/products/${waxProductId}`, { suggestedProductIds: [outProduct] }, ownerToken)
        expect((await suggest([waxProductId])).source).toBe('topSellers')
        await call('PATCH', `/inventory/products/${waxProductId}`, { suggestedProductIds: [] }, ownerToken)
        expect((await prisma.product.findUniqueOrThrow({ where: { id: waxProductId } })).suggestedProductIds).toEqual([])
      })
    })
  })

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

  // silence unused if tree-shaken
  void agentAId
  void agentBId
})
