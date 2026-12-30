// Manual manifest creation is kept behind FEATURE_LEGACY_MANIFESTS (off in prod): these specs cover its stock/permission rules.
process.env.FEATURE_LEGACY_MANIFESTS = 'true'

import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../../app.module'
import { ActivityLogService } from '../../activity/activity-log.service'
import { AiToolsService } from '../../ai/ai-tools.service'
import { TurnstileService } from '../../auth/turnstile.service'
import { AssignmentService } from '../../confirmation/assignment.service'
import { FinanceService } from '../../finance/finance.service'
import { CarrierAccountsService } from '../../shipping/carrier-accounts.service'
import { ManifestShippingService } from '../../shipping/manifest-shipping.service'
import { TenantCompanyService } from '../../tenant/tenant-company.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'StoreScope!2026Aa'
const PERMS = [
  'orders.view',
  'orders.edit',
  'orders.create',
  'orders.export',
  'analytics.overview',
  'confirmation.view',
  'confirmation.act',
  'shipping.view',
  'shipping.handover',
  'shipping.transmit',
  'settings.users',
  'settings.activity',
]

describe('Store (boutique) access inside a workspace', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let otherTenantBoutique = ''
  let storeA = ''
  let storeB = ''
  let ownerUserId = ''
  let ownerToken = ''
  let restrictedToken = ''
  let restrictedUserId = ''
  let restrictedMembershipId = ''
  let freeUserId = ''
  let freeToken = ''
  const orders: Record<'a' | 'b', string> = { a: '', b: '' }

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
    let parsed: Record<string, unknown> = {}
    if (text) {
      try {
        const json = JSON.parse(text) as unknown
        parsed = Array.isArray(json) ? { items: json } : (json as Record<string, unknown>)
      } catch {
        parsed = { raw: text }
      }
    }
    return { status: response.status, body: parsed }
  }

  async function login(email: string) {
    const res = await call('POST', '/auth/login', { email, password, cfTurnstileToken: 'test' })
    expect(res.status).toBeLessThan(400)
    return String(res.body.access_token)
  }

  async function member(email: string, role: MembershipRole, withTeam: boolean) {
    const hash = await bcrypt.hash(password, 4)
    const user = await prisma.user.create({
      data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId },
    })
    const membership = await prisma.membership.create({ data: { userId: user.id, tenantId, role } })
    if (withTeam) {
      const team = await prisma.workTeam.create({ data: { tenantId, name: `Team ${email}`, permissions: PERMS } })
      await prisma.workTeamMember.create({ data: { teamId: team.id, userId: user.id } })
    }
    return { userId: user.id, membershipId: membership.id }
  }

  async function seedOrder(boutiqueId: string, tag: string, extra: Record<string, unknown> = {}) {
    return prisma.order.create({
      data: {
        tenantId,
        boutiqueId,
        source: 'manual',
        externalId: `ss-${stamp}-${tag}`,
        externalNumber: `#SS${tag}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 50,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client Test',
        customerPhone: `+2169${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}0`,
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue test',
        shippingGov: 'Tunis',
        lines: [{ title: 'Prod', quantity: 1, unitPrice: 43, mappingStatus: 'CUSTOM', lineType: 'CUSTOM' }],
        ...extra,
      },
    })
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

    const tenant = await prisma.tenant.create({ data: { name: `SS ${stamp}`, slug: `ss-${stamp}` } })
    tenantId = tenant.id
    const other = await prisma.tenant.create({ data: { name: `SS other ${stamp}`, slug: `sso-${stamp}` } })
    otherTenantBoutique = (await prisma.boutique.create({ data: { tenantId: other.id, name: 'Foreign' } })).id
    storeA = (await prisma.boutique.create({ data: { tenantId, name: 'Store A', labelName: 'Label A', color: '#336699' } })).id
    storeB = (await prisma.boutique.create({ data: { tenantId, name: 'Store B', labelName: 'Label B' } })).id

    await prisma.tenantConfirmationSettings.create({
      data: { tenantId, workdayStart: '00:00', workdayEnd: '23:59' },
    })
    const ownerMember = await member(`ss.owner.${stamp}@example.com`, MembershipRole.OWNER, false)
    ownerUserId = ownerMember.userId
    const restricted = await member(`ss.restricted.${stamp}@example.com`, MembershipRole.AGENT, true)
    restrictedUserId = restricted.userId
    restrictedMembershipId = restricted.membershipId
    const free = await member(`ss.free.${stamp}@example.com`, MembershipRole.AGENT, true)
    freeUserId = free.userId

    // Oldest first: store B would be served first if the queue were not scoped.
    orders.b = (await seedOrder(storeB, 'B', { createdAt: new Date(Date.now() - 3_600_000) })).id
    orders.a = (await seedOrder(storeA, 'A')).id

    ownerToken = await login(`ss.owner.${stamp}@example.com`)
    freeToken = await login(`ss.free.${stamp}@example.com`)
    // Owner saves the restriction through the real endpoint.
    const saved = await call(
      'PATCH',
      `/team/members/${restrictedMembershipId}/stores`,
      { restrictStores: true, boutiqueIds: [storeA] },
      ownerToken,
    )
    expect(saved.status).toBeLessThan(300)
    restrictedToken = await login(`ss.restricted.${stamp}@example.com`)
  })

  afterAll(async () => {
    await prisma.tenant.deleteMany({ where: { slug: { in: [`ss-${stamp}`, `sso-${stamp}`] } } })
    await prisma.user.deleteMany({ where: { email: { contains: `${stamp}@example.com` } } })
    await prisma.$disconnect()
    await app.close()
  })

  it('orders list, counts and ids only expose the allowed store', async () => {
    const list = await call('GET', '/orders?pageSize=50', undefined, restrictedToken)
    expect(list.status).toBe(200)
    const items = (list.body.items ?? list.body.orders ?? []) as Array<{ id: string }>
    expect(items.map((o) => o.id)).toEqual([orders.a])

    const counts = await call('GET', '/orders/counts', undefined, restrictedToken)
    expect(counts.status).toBe(200)
    expect(counts.body.all).toBe(1)
    expect((counts.body.byStatus as Record<string, number>).PENDING).toBe(1)

    const freeCounts = await call('GET', '/orders/counts', undefined, freeToken)
    expect(freeCounts.status).toBe(200)
    expect(freeCounts.body.all).toBe(2)

    const ids = await call('GET', '/orders/ids', undefined, restrictedToken)
    expect((ids.body.ids as string[]).sort()).toEqual([orders.a])

    const free = await call('GET', '/orders?pageSize=50', undefined, freeToken)
    const freeIds = ((free.body.items ?? free.body.orders ?? []) as Array<{ id: string }>).map((o) => o.id)
    expect(freeIds).toEqual(expect.arrayContaining([orders.a, orders.b]))
  })

  it('a store outside the scope is a 403 on lists and on single orders', async () => {
    expect((await call('GET', `/orders?boutiqueId=${storeB}`, undefined, restrictedToken)).status).toBe(403)
    expect((await call('GET', `/orders/${orders.b}`, undefined, restrictedToken)).status).toBe(403)
    expect((await call('GET', `/orders/${orders.a}`, undefined, restrictedToken)).status).toBe(200)
    expect(
      (await call('PATCH', `/orders/${orders.b}/label`, { internalNote: 'x' }, restrictedToken)).status,
    ).toBe(403)
    expect(
      (
        await call('POST', '/orders/bulk-status', { ids: [orders.a, orders.b], status: 'CANCELLED' }, restrictedToken)
      ).status,
    ).toBe(403)
    // Nothing was changed by the refused calls.
    expect((await prisma.order.findUnique({ where: { id: orders.b } }))?.status).toBe(OrderStatus.PENDING)
  })

  it('manual orders of a restricted member land in an allowed store only', async () => {
    const body = {
      customerName: 'Manual',
      customerPhone: '+21698111222',
      total: 20,
      lines: [{ title: 'X', quantity: 1, unitPrice: 20 }],
    }
    const foreign = await call('POST', '/orders', { ...body, boutiqueId: storeB }, restrictedToken)
    expect(foreign.status).toBe(403)
  })

  it('dashboard and analytics refuse a foreign store and accept an allowed one', async () => {
    expect((await call('GET', `/dashboard/attention?boutiqueId=${storeB}`, undefined, restrictedToken)).status).toBe(403)
    expect((await call('GET', `/dashboard/attention?boutiqueId=${storeA}`, undefined, restrictedToken)).status).toBe(200)
    expect((await call('GET', `/analytics/hub?boutiqueId=${storeB}`, undefined, restrictedToken)).status).toBe(403)
    expect((await call('GET', `/dashboard/overview?boutiqueId=${storeB}`, undefined, restrictedToken)).status).toBe(403)
  })

  it('the confirmation queue never serves an order of another store', async () => {
    expect((await call('POST', '/confirmation/session/start', undefined, restrictedToken)).status).toBeLessThan(300)
    const next = await call('GET', '/confirmation/next', undefined, restrictedToken)
    expect(next.status).toBe(200)
    const order = next.body.order as { id: string } | null
    expect(order?.id).toBe(orders.a)
    const outcome = await call(
      'POST',
      '/confirmation/outcome',
      { outcome: 'confirmed', orderIds: [orders.b] },
      restrictedToken,
    )
    expect(outcome.status).toBe(403)
  })

  it('options list only the allowed stores for a restricted member', async () => {
    const res = await call('GET', '/sales-channels/options', undefined, restrictedToken)
    const stores = (res.body.boutiques as Array<{ id: string }>).map((b) => b.id)
    expect(stores).toEqual([storeA])
    expect(res.body.restricted).toBe(true)
    const all = await call('GET', '/sales-channels/options', undefined, freeToken)
    expect((all.body.boutiques as Array<{ id: string }>).length).toBe(2)
  })

  it('the persisted store lives on the membership, must belong to the workspace and be allowed', async () => {
    const foreign = await call('PATCH', '/users/me/preferences', { selectedBoutiqueId: otherTenantBoutique }, ownerToken)
    expect(foreign.status).toBe(400)
    const forbidden = await call('PATCH', '/users/me/preferences', { selectedBoutiqueId: storeB }, restrictedToken)
    expect(forbidden.status).toBe(403)
    const ok = await call('PATCH', '/users/me/preferences', { selectedBoutiqueId: storeA }, restrictedToken)
    expect(ok.status).toBeLessThan(300)
    expect(ok.body.selectedBoutiqueId).toBe(storeA)
    const row = await prisma.membership.findUnique({ where: { id: restrictedMembershipId } })
    expect(row?.selectedBoutiqueId).toBe(storeA)
    const cleared = await call('PATCH', '/users/me/preferences', { selectedBoutiqueId: null }, restrictedToken)
    expect(cleared.body.selectedBoutiqueId).toBeNull()
  })

  it('only owners/admins edit store access, with valid input', async () => {
    const asAgent = await call(
      'PATCH',
      `/team/members/${restrictedMembershipId}/stores`,
      { restrictStores: false },
      restrictedToken,
    )
    expect(asAgent.status).toBe(403)
    expect(
      (await call('PATCH', `/team/members/${restrictedMembershipId}/stores`, { restrictStores: true, boutiqueIds: [] }, ownerToken))
        .status,
    ).toBe(400)
    expect(
      (
        await call(
          'PATCH',
          `/team/members/${restrictedMembershipId}/stores`,
          { restrictStores: true, boutiqueIds: [otherTenantBoutique] },
          ownerToken,
        )
      ).status,
    ).toBe(400)
    const rows = await prisma.membershipStoreAccess.findMany({ where: { membershipId: restrictedMembershipId } })
    expect(rows.map((r) => r.boutiqueId)).toEqual([storeA])
  })

  it('one manifest per carrier + warehouse + day holds several stores; each label keeps its own sender', async () => {
    const wh = await prisma.warehouse.create({ data: { tenantId, name: 'WH', code: `SS${stamp.slice(-6)}` } })
    const synced = {
      status: OrderStatus.READY_TO_SHIP,
      shipmentSyncedAt: new Date(),
      warehouseId: wh.id,
    }
    const oa = await seedOrder(storeA, 'MA', { ...synced, trackingNumber: `TA${stamp}` })
    const ob = await seedOrder(storeB, 'MB', { ...synced, trackingNumber: `TB${stamp}` })
    const manifests = app.get(ManifestShippingService)
    const first = await manifests.create(tenantId, { warehouseId: wh.id, orderIds: [oa.id] })
    const second = await manifests.create(tenantId, { warehouseId: wh.id, orderIds: [ob.id] })
    expect(second.id).toBe(first.id)
    const full = await manifests.get(tenantId, first.id)
    expect(full.items.map((i) => i.order.boutique?.id).sort()).toEqual([storeA, storeB].sort())

    const scoped = await manifests.get(tenantId, first.id, { boutiqueIds: [storeA] })
    expect(scoped.items.map((i) => i.order.id)).toEqual([oa.id])
    const listed = await manifests.list(tenantId, { boutiqueIds: [storeA] })
    expect(listed.find((m) => m.id === first.id)?._count.items).toBe(1)

    const company = app.get(TenantCompanyService)
    const senderA = await company.resolveSender(tenantId, wh.id, storeA)
    const senderB = await company.resolveSender(tenantId, wh.id, storeB)
    expect(senderA.name).toBe('Label A')
    expect(senderB.name).toBe('Label B')

    // Expédition is company-wide: a store-restricted member sees every brand on the shared manifest.
    const seen = await call('GET', `/shipping/manifests/${first.id}`, undefined, restrictedToken)
    expect(seen.status).toBe(200)
    const seenIds = ((seen.body.items ?? []) as Array<{ order?: { id: string }; orderId?: string }>).map(
      (i) => i.order?.id ?? i.orderId,
    )
    expect(seenIds).toEqual(expect.arrayContaining([oa.id, ob.id]))
  })

  it('ops lists ignore Membership Accès boutiques (company-wide Expédition)', async () => {
    // Soft boutique chip still filters; without it both brands appear — never a Membership 403.
    expect((await call('GET', '/shipping/manifests', undefined, restrictedToken)).status).toBe(200)
    expect((await call('GET', `/shipping/manifests?boutiqueId=${storeA}`, undefined, restrictedToken)).status).toBe(200)
    expect((await call('GET', `/shipping/manifests?boutiqueId=${storeB}`, undefined, restrictedToken)).status).toBe(200)

    // Sales surfaces stay restricted.
    expect((await call('GET', `/orders?boutiqueId=${storeB}`, undefined, restrictedToken)).status).toBe(403)
  })

  it('per-store settings: validated, and used by manual orders and carrier resolution', async () => {
    const bad = await call('PATCH', `/sales-channels/boutiques/${storeA}`, { color: 'blue' }, ownerToken)
    expect(bad.status).toBe(400)
    const foreignCarrier = await call(
      'PATCH',
      `/sales-channels/boutiques/${storeA}`,
      { defaultCarrierAccountId: 'does-not-exist' },
      ownerToken,
    )
    expect(foreignCarrier.status).toBe(400)

    const account = await prisma.carrierAccount.create({
      data: { tenantId, carrierKey: 'shipper', name: `Store carrier ${stamp}`, credentialsEnc: 'connected-placeholder' },
    })
    await prisma.salesChannel.create({
      data: { tenantId, boutiqueId: storeA, name: 'A manual', integration: 'manual', active: true },
    })
    const ok = await call(
      'PATCH',
      `/sales-channels/boutiques/${storeA}`,
      {
        color: '#AABBCC',
        defaultCarrierAccountId: account.id,
        shippingFeeOverride: 9.5,
        packageOpenDefault: false,
        confirmationScript: '  Hello  ',
      },
      ownerToken,
    )
    expect(ok.status).toBeLessThan(300)
    const row = await prisma.boutique.findUnique({ where: { id: storeA } })
    expect(row?.color).toBe('#aabbcc')
    expect(Number(row?.shippingFeeOverride)).toBe(9.5)
    expect(row?.packageOpenDefault).toBe(false)
    expect(row?.confirmationScript).toBe('Hello')

    const created = await call(
      'POST',
      '/orders',
      {
        customerName: 'Fee test',
        customerPhone: '+21698555111',
        shippingGov: 'Tunis',
        shippingCity: 'La Marsa',
        total: 30,
        boutiqueId: storeA,
        lines: [{ title: 'X', quantity: 1, unitPrice: 20 }],
      },
      ownerToken,
    )
    expect(created.status).toBeLessThan(300)
    const order = await prisma.order.findFirst({ where: { tenantId, customerName: 'Fee test' } })
    expect(order?.boutiqueId).toBe(storeA)
    expect(Number(order?.shippingFee)).toBe(9.5)

    const accounts = app.get(CarrierAccountsService)
    const resolved = await accounts.resolveForOrder(tenantId, null, null, { boutiqueId: storeA })
    expect(resolved?.id).toBe(account.id)
    const other = await accounts.resolveForOrder(tenantId, null, null, { boutiqueId: storeB })
    expect(other?.id === account.id).toBe(true) // only account in the workspace → fallback, not the store rule
    const none = await prisma.boutique.update({ where: { id: storeA }, data: { defaultCarrierAccountId: null } })
    expect(none.defaultCarrierAccountId).toBeNull()
  })

  it('enforces store access on lookup, scan/resolve, AI tools, journal, and PUSH confirmation dispatch', async () => {
    // 1. Lookup & scan/resolve refuse Store B for Store-A-restricted agent.
    expect((await call('GET', '/orders/lookup?code=%23SSB', undefined, restrictedToken)).status).toBe(403)
    const lookupA = await call('GET', '/orders/lookup?code=%23SSA', undefined, restrictedToken)
    expect(lookupA.status).toBe(200)
    expect(lookupA.body.kind).toBe('found')

    expect((await call('POST', '/scan/resolve', { raw: '#SSB' }, restrictedToken)).status).toBe(403)
    const scanA = await call('POST', '/scan/resolve', { raw: '#SSA' }, restrictedToken)
    expect(scanA.status).toBeLessThan(300)
    expect(scanA.body.kind).toBe('order')

    // 2. AI tools scope searchOrders & getOrder to allowed boutiques.
    const aiTools = app.get(AiToolsService)
    const actor = {
      tenantId,
      userId: restrictedUserId,
      role: MembershipRole.AGENT,
      permissions: PERMS,
      scopes: {
        help: true,
        orders: 'all' as const,
        clients: 'visible' as const,
        productsStock: true,
        delivery: true,
        analytics: 'all' as const,
        finance: true,
        salaries: false,
        settings: false,
        actions: false,
      },
    }
    const aiSearch = await aiTools.execute(actor, 'searchOrders', { q: 'SS', limit: 20 })
    const foundIds = ((aiSearch.data ?? []) as Array<{ id: string }>).map((r) => r.id)
    expect(foundIds).toContain(orders.a)
    expect(foundIds).not.toContain(orders.b)

    const aiForbiddenOrder = await aiTools.execute(actor, 'getOrder', { orderId: orders.b })
    expect(aiForbiddenOrder.ok).toBe(false)

    // 3. Activity journal hides Store B order events from a restricted viewer.
    const activitySvc = app.get(ActivityLogService)
    const loggedB = await activitySvc.record({
      tenantId,
      actorUserId: restrictedUserId,
      action: 'order.note_added',
      entityType: 'Order',
      entityId: orders.b,
      entityRef: '#SSB',
      description: 'Store B note',
    })
    const loggedA = await activitySvc.record({
      tenantId,
      actorUserId: restrictedUserId,
      action: 'order.note_added',
      entityType: 'Order',
      entityId: orders.a,
      entityRef: '#SSA',
      description: 'Store A note',
    })
    const journalList = await call('GET', '/activity', undefined, restrictedToken)
    expect(journalList.status).toBe(200)
    const journalIds = ((journalList.body.items ?? []) as Array<{ id: string }>).map((i) => i.id)
    expect(journalIds).toContain(loggedA.id)
    expect(journalIds).not.toContain(loggedB.id)
    expect((await call('GET', `/activity/${loggedB.id}`, undefined, restrictedToken)).status).toBe(403)

    // 4. PUSH confirmation dispatch never assigns Store B order to Store-A-restricted agent.
    const stage = await prisma.orderStage.create({
      data: {
        tenantId,
        name: 'À confirmer',
        color: '#2563eb',
        position: 1,
        globalStatus: OrderStatus.PENDING,
      },
    })
    const pushTeam = await prisma.workTeam.create({
      data: { tenantId, name: `Dispatch ${stamp}`, permissions: PERMS },
    })
    await prisma.workTeamMember.createMany({
      data: [
        { teamId: pushTeam.id, userId: restrictedUserId },
        { teamId: pushTeam.id, userId: freeUserId },
      ],
    })
    await prisma.teamStageAccess.create({
      data: { stageId: stage.id, teamId: pushTeam.id, canView: true },
    })
    await prisma.agentPresence.createMany({
      data: [
        { tenantId, userId: restrictedUserId, status: 'ONLINE' },
        { tenantId, userId: freeUserId, status: 'ONLINE' },
      ],
      skipDuplicates: true,
    })
    await prisma.tenantConfirmationSettings.update({
      where: { tenantId },
      data: {
        assignmentMode: 'PUSH',
        assignmentRouting: [],
      },
    })

    const assignments = app.get(AssignmentService)
    const dispatchB1 = await seedOrder(storeB, 'PUSH-B1', { stageId: stage.id })
    const dispatchB2 = await seedOrder(storeB, 'PUSH-B2', { stageId: stage.id })
    const assigned1 = await assignments.assignOnStageEntry(tenantId, dispatchB1.id)
    const assigned2 = await assignments.assignOnStageEntry(tenantId, dispatchB2.id)
    expect(assigned1).toBe(freeUserId)
    expect(assigned2).toBe(freeUserId)

    await expect(assignments.reassign(tenantId, dispatchB1.id, restrictedUserId)).rejects.toMatchObject({
      status: 403,
    })

    await prisma.tenantConfirmationSettings.update({
      where: { tenantId },
      data: { assignmentMode: 'SHARED_POOL', assignmentRouting: [] },
    })
  })

  it('agent commissions count every brand handled, expenses split P&L per brand, and promoting to admin clears restrictions', async () => {
    const finance = app.get(FinanceService)
    const actor = { userId: ownerUserId, role: MembershipRole.OWNER }
    const now = new Date()
    const periodIso = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`
    const emp = await finance.upsertEmployee(tenantId, actor, {
      userId: freeUserId,
      fullName: 'Free Multi-Brand Agent',
      monthlySalaryMillimes: 800_000,
      startDate: periodIso,
    })
    await finance.saveCommissionRule(tenantId, actor, {
      employeeId: emp.id,
      name: 'Rule all brands',
      perConfirmedMillimes: 500,
      perDeliveredMillimes: 1_000,
    })

    const commOrderA = await seedOrder(storeA, 'COMM-A', { status: OrderStatus.DELIVERED })
    const commOrderB = await seedOrder(storeB, 'COMM-B', { status: OrderStatus.DELIVERED })
    await prisma.orderStatusHistory.createMany({
      data: [
        { orderId: commOrderA.id, toStatus: OrderStatus.CONFIRMED, actorUserId: freeUserId },
        { orderId: commOrderB.id, toStatus: OrderStatus.CONFIRMED, actorUserId: freeUserId },
      ],
    })

    const run = await finance.buildPayrollRun(tenantId, actor, periodIso)
    const payrollLine = await prisma.financePayrollLine.findFirst({
      where: { payrollRunId: run!.id, employeeId: emp.id },
    })
    expect(payrollLine).toBeDefined()
    // 2 confirmed * 500 + 2 delivered * 1000 = 3000 millimes across both Store A and Store B!
    expect(payrollLine?.commissionsMillimes).toBe(3_000)

    // Expenses keep optional boutiqueId so P&L can be split per brand.
    const cats = await finance.listCategories(tenantId)
    await finance.createExpense(tenantId, actor, {
      date: now.toISOString().slice(0, 10),
      categoryId: cats[0]!.id,
      amountMillimes: 100_000,
      boutiqueId: storeA,
      note: 'Ads Store A',
    })
    await finance.createExpense(tenantId, actor, {
      date: now.toISOString().slice(0, 10),
      categoryId: cats[0]!.id,
      amountMillimes: 250_000,
      boutiqueId: storeB,
      note: 'Ads Store B',
    })
    const from = new Date(now.getTime() - 2 * 86_400_000)
    const to = new Date(now.getTime() + 86_400_000)
    const plA = await finance.overview(tenantId, { from, to, boutiqueId: storeA })
    const plB = await finance.overview(tenantId, { from, to, boutiqueId: storeB })
    expect(plA.kpis.expenses.amountMillimes).toBe(100_000)
    expect(plB.kpis.expenses.amountMillimes).toBe(250_000)

    // Promoting a restricted employee to TENANT_ADMIN automatically clears restrictStores + MembershipStoreAccess.
    const promote = await call(
      'PATCH',
      `/team/${restrictedMembershipId}/role`,
      { role: 'TENANT_ADMIN' },
      ownerToken,
    )
    expect(promote.status).toBeLessThan(300)
    const promotedMembership = await prisma.membership.findUnique({ where: { id: restrictedMembershipId } })
    expect(promotedMembership?.restrictStores).toBe(false)
    expect(await prisma.membershipStoreAccess.count({ where: { membershipId: restrictedMembershipId } })).toBe(0)
  })
})
