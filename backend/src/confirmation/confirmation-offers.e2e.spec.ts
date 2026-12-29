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
import { TurnstileService } from '../auth/turnstile.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}-off`
const password = 'ConfirmQ!2026Aa'
const ownerEmail = `cqo.owner.${stamp}@example.com`
const agentAEmail = `cqo.agenta.${stamp}@example.com`
const agentBEmail = `cqo.agentb.${stamp}@example.com`
const otherOwnerEmail = `cqo.other.${stamp}@example.com`

describe('Confirmation quantity offers and line edits', () => {
  let app: INestApplication
  let base = ''
  let ownerToken = ''
  let agentAToken = ''
  let agentBToken = ''
  let otherToken = ''
  let tenantId = ''
  let otherTenantId = ''
  let ownerId = ''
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
      data: { name: `CQO ${stamp}`, slug: `cqo-${stamp}` },
    })
    tenantId = tenant.id
    // Offers exist only where configured: these suites exercise ×2 / ×3 offers, so the workspace sets them explicitly.
    await prisma.tenantOfferDefault.createMany({
      data: [
        { tenantId, units: 2, discountPct: 20 },
        { tenantId, units: 3, discountPct: 30 },
      ],
    })
    ownerId = owner.id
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
      data: { name: `CQO Other ${stamp}`, slug: `cqo-other-${stamp}` },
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

  it('an agent lowers the delivery fee from the call queue: saved, history with actor, counted in Suivi des agents', async () => {
    const order = await prisma.order.create({
      data: {
        tenantId,
        source: 'shopify',
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 46.92,
        shippingFee: 7,
        isCod: true,
        customerName: 'Frais Agent',
        customerPhone: `+2169${String(77000000 + orderIds.length).padStart(8, '0')}`,
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue frais',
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
    const tooHigh = await call('PATCH', `/confirmation/order/${order.id}`, { shippingFee: 101 }, agentAToken)
    expect(tooHigh.status).toBe(400)
    const res = await call(
      'PATCH',
      `/confirmation/order/${order.id}`,
      { shippingFee: 0, shippingFeeWaiveReason: 'commercial' },
      agentAToken,
    )
    expect(res.status).toBe(200)
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect([Number(stored.shippingFee), Number(stored.total)]).toEqual([0, 39.92])
    const history = await prisma.orderStatusHistory.findMany({
      where: { orderId: order.id, reasonCode: { in: ['shippingFeeChanged', 'shippingFeeChangedNote'] } },
    })
    expect(history).toHaveLength(1)
    expect(history[0]?.actorUserId).toBe(agentAId)
    expect(history[0]?.reason).toContain('7,000 → 0,000')
    expect(history[0]?.reason).toContain('Geste commercial')
    const board = await call('GET', '/confirmation/supervisor/board', undefined, ownerToken)
    expect(board.status).toBe(200)
    const agentRow = ((board.body.agents as Array<{ userId: string; waivedOrderCount: number; waivedAmount: number }>) ?? []).find(
      (a) => a.userId === agentAId,
    )
    expect(agentRow).toMatchObject({ waivedOrderCount: 1, waivedAmount: 7 })
  })

  it('admin removes the delivery line before confirming: fee 0, total follows, history entry', async () => {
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
    await call('POST', '/confirmation/session/start', undefined, ownerToken)
    const sess = await prisma.confirmationSession.findFirstOrThrow({ where: { agentUserId: ownerId, endedAt: null } })
    await prisma.confirmationLock.deleteMany({ where: { agentUserId: ownerId } })
    await prisma.confirmationLock.create({
      data: {
        orderId: order.id,
        tenantId,
        agentUserId: ownerId,
        sessionId: sess.id,
        kind: ConfirmationLockKind.CURRENT,
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    })
    const fromQueue = await call('PATCH', `/confirmation/order/${order.id}`, { shippingFee: 0 }, ownerToken)
    expect(fromQueue.status).toBe(200)
    const res = await call('PATCH', `/orders/${order.id}/shipping-fee`, { shippingFee: 0 }, ownerToken)
    expect(res.status).toBe(200)
    const card = res.body as { shippingFee: number; total: number; linesSubtotal?: number }
    expect(card).toMatchObject({ shippingFee: 0, total: 39.92, linesSubtotal: 49.9 })
    const stored = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect([Number(stored.shippingFee), Number(stored.total)]).toEqual([0, 39.92])
    const history = await prisma.orderStatusHistory.findMany({
      where: { orderId: order.id, reason: { contains: 'Frais de livraison' } },
    })
    expect(history).toHaveLength(1)
  })

  it('admin sets the delivery fee to any amount (0 → 7 → 3): total follows, history logged, « Modifié » flag set', async () => {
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
    await call('POST', '/confirmation/session/start', undefined, ownerToken)
    const sess = await prisma.confirmationSession.findFirstOrThrow({ where: { agentUserId: ownerId, endedAt: null } })
    await prisma.confirmationLock.deleteMany({ where: { agentUserId: ownerId } })
    await prisma.confirmationLock.create({
      data: {
        orderId: order.id,
        tenantId,
        agentUserId: ownerId,
        sessionId: sess.id,
        kind: ConfirmationLockKind.CURRENT,
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    })
    const patch = (shippingFee: number) =>
      call('PATCH', `/orders/${order.id}/shipping-fee`, { shippingFee }, ownerToken).then(
        (r) => r.body as { shippingFee: number; total: number },
      )
    const before = await call('GET', '/confirmation/next', undefined, ownerToken)
    expect((before.body.order as { shippingFeeEdited: boolean }).shippingFeeEdited).toBe(false)
    expect(await patch(7)).toMatchObject({ shippingFee: 7, total: 46.92 })
    expect(await patch(3)).toMatchObject({ shippingFee: 3, total: 42.92 })
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).tags).toContain('shipping:edited')
    const claimed = await call('GET', '/confirmation/next', undefined, ownerToken)
    expect(claimed.body.order).toMatchObject({ shippingFee: 3, total: 42.92, shippingFeeEdited: true })
    const history = await prisma.orderStatusHistory.findMany({
      where: { orderId: order.id, reason: { contains: 'Frais de livraison' } },
      orderBy: { enteredAt: 'asc' },
    })
    expect(history.map((h) => h.reason)).toEqual([
      expect.stringContaining('0,000 → 7,000'),
      expect.stringContaining('7,000 → 3,000'),
    ])
    expect(history.every((h) => h.actorUserId === ownerId)).toBe(true)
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

  void agentAId
  void agentBId
})
