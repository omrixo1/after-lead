// Manual manifest creation is kept behind FEATURE_LEGACY_MANIFESTS (off in prod): these specs cover its stock/permission rules.
process.env.FEATURE_LEGACY_MANIFESTS = 'true'

import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../../app.module'
import { TurnstileService } from '../../auth/turnstile.service'
import { CarrierAccountsService } from '../../shipping/carrier-accounts.service'
import { ManifestShippingService } from '../../shipping/manifest-shipping.service'
import { TenantCompanyService } from '../../tenant/tenant-company.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'StoreScope!2026Aa'
const PERMS = [
  'orders.view',
  'orders.manage',
  'analytics.view',
  'confirmation.view',
  'confirmation.act',
  'manifests.view',
  'manifests.manage',
  'manifests.create',
  'users.manage',
]

describe('Store (boutique) access inside a workspace', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let otherTenantBoutique = ''
  let storeA = ''
  let storeB = ''
  let ownerToken = ''
  let restrictedToken = ''
  let restrictedUserId = ''
  let restrictedMembershipId = ''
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
    await member(`ss.owner.${stamp}@example.com`, MembershipRole.OWNER, false)
    const restricted = await member(`ss.restricted.${stamp}@example.com`, MembershipRole.AGENT, true)
    restrictedUserId = restricted.userId
    restrictedMembershipId = restricted.membershipId
    await member(`ss.free.${stamp}@example.com`, MembershipRole.AGENT, true)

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

    // Restricted member cannot add a foreign order to the shared manifest.
    const add = await call('POST', `/shipping/manifests/${first.id}/items`, { orderId: ob.id }, restrictedToken)
    expect(add.status).toBe(403)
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
})
