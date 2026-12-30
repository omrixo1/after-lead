import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { PERMISSION_PRESETS, sanitizePermissionKeys, type PermissionPresetId } from './permissions'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'PageAccess!2026Aa'

const PRESET_IDS = Object.keys(PERMISSION_PRESETS) as PermissionPresetId[]

/** Old keys still stored on Dolera work teams (read-only snapshot). */
const DOLERA_TEAMS: Array<{ id: string; role: MembershipRole; permissions: string[] }> = [
  { id: 'admins-empty', role: MembershipRole.TENANT_ADMIN, permissions: [] },
  {
    id: 'confirmation-management',
    role: MembershipRole.AGENT,
    permissions: [
      'orders.view',
      'orders.view_assigned',
      'orders.manage',
      'orders.delete',
      'orders.assign',
      'orders.settings',
      'confirmation.view',
      'confirmation.view_assigned',
      'confirmation.act',
      'confirmation.edit_quantity',
      'confirmation.settings',
      'supervision.view',
      'returns.view',
      'returns.manage',
    ],
  },
  {
    id: 'operational-management',
    role: MembershipRole.PREPARATEUR,
    permissions: [
      'orders.view',
      'orders.view_assigned',
      'orders.manage',
      'orders.delete',
      'orders.assign',
      'orders.settings',
      'confirmation.view',
      'confirmation.view_assigned',
      'confirmation.act',
      'confirmation.edit_quantity',
      'confirmation.settings',
      'supervision.view',
      'returns.view',
      'returns.manage',
      'manifests.view',
      'manifests.create',
      'manifests.manage',
      'inventory.view',
      'inventory.adjust',
      'internal_release.create',
      'internal_release.approve',
      'internal_release.handover',
      'wms.view',
      'wms.putaway',
      'wms.pick',
      'wms.pack',
      'wms.pack.manual_confirm',
      'wms.labels',
      'wms.move',
      'wms.counts',
      'wms.all_warehouses',
      'wms.team.view',
      'wms.handouts.manage',
      'wms.layout',
      'procurement.view',
      'procurement.manage',
    ],
  },
  {
    id: 'confirmation-agents',
    role: MembershipRole.AGENT,
    permissions: [
      'confirmation.view',
      'confirmation.view_assigned',
      'confirmation.act',
      'confirmation.edit_quantity',
      'confirmation.settings',
    ],
  },
  { id: 'packaging-empty', role: MembershipRole.AGENT, permissions: [] },
]

const SHELL_GETS = [
  '/team/my-access',
  '/inventory/settings',
  '/shipping/settings',
  '/inventory/products/unmapped-count',
  '/ai/status',
  '/inventory/warehouses',
  '/orders/sources',
  '/sales-channels/options',
  '/sales-channels/boutiques',
  '/confirmation/settings',
  '/workflow/stages',
  '/dashboard/overview',
  '/apps/connections',
]

type PageCase = { id: string; path: string; allowed: (keys: Set<string>, isAdmin: boolean) => boolean }

const PAGE_GETS: PageCase[] = [
  { id: 'home', path: '/dashboard/overview', allowed: (keys, admin) => admin || keys.has('home.view') },
  {
    id: 'orders',
    path: '/orders?take=1',
    allowed: (keys, admin) => admin || keys.has('orders.view') || keys.has('orders.view_assigned') || keys.has('returns.view'),
  },
  {
    id: 'confirmation',
    path: '/confirmation/session',
    allowed: (keys, admin) => admin || keys.has('confirmation.view') || keys.has('confirmation.view_assigned'),
  },
  {
    id: 'expedition',
    path: '/shipping/scan-dispatch/page',
    allowed: (keys, admin) =>
      admin || keys.has('shipping.view') || keys.has('orders.view') || keys.has('orders.view_assigned') || keys.has('warehouse.prep.pack'),
  },
  { id: 'products', path: '/inventory/products/page', allowed: (keys, admin) => admin || keys.has('products.view') },
  { id: 'stock', path: '/inventory/stock/variants', allowed: (keys, admin) => admin || keys.has('inventory.view') },
  {
    id: 'ready-bags',
    path: '/inventory/wms/handouts/prepack/stock',
    allowed: (keys, admin) =>
      admin ||
      keys.has('warehouse.ready.view') ||
      keys.has('warehouse.prep.view') ||
      keys.has('warehouse.locations.view') ||
      keys.has('inventory.view') ||
      keys.has('warehouse.prep.pack'),
  },
]

describe('Page access e2e: presets, Dolera old keys, TENANT_ADMIN', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  const tokens = new Map<string, string>()
  const orderIds: string[] = []

  async function call(method: string, path: string, token?: string, body?: unknown) {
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
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {}
    } catch {
      parsed = { raw: text }
    }
    return { status: response.status, body: parsed }
  }

  async function login(email: string) {
    const res = await call('POST', '/auth/login', undefined, { email, password, cfTurnstileToken: 'test' })
    expect(res.status).toBeLessThan(400)
    return String(res.body.access_token)
  }

  async function member(email: string, role: MembershipRole, permissions: string[]) {
    const hash = await bcrypt.hash(password, 4)
    const user = await prisma.user.create({
      data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId, fullName: email.split('@')[0] },
    })
    await prisma.membership.create({ data: { userId: user.id, tenantId, role } })
    const team = await prisma.workTeam.create({
      data: { tenantId, name: `Team ${email}`, permissions },
    })
    await prisma.workTeamMember.create({ data: { teamId: team.id, userId: user.id } })
    return login(email)
  }

  async function seedPending(tag: string) {
    const n = orderIds.length
    const row = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        externalId: `pacc-${stamp}-${tag}-${n}`,
        externalNumber: `#PA${n}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 50,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client Test',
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

    tenantId = (await prisma.tenant.create({ data: { name: `PageAccess ${stamp}`, slug: `pacc-${stamp}` } })).id
    await prisma.tenantConfirmationSettings.create({
      data: { tenantId, workdayStart: '00:00', workdayEnd: '23:59' },
    })

    for (const preset of PRESET_IDS) {
      tokens.set(`preset:${preset}`, await member(`pacc.preset.${preset}.${stamp}@example.com`, MembershipRole.AGENT, [...PERMISSION_PRESETS[preset]]))
    }
    for (const team of DOLERA_TEAMS) {
      tokens.set(`dolera:${team.id}`, await member(`pacc.dolera.${team.id}.${stamp}@example.com`, team.role, team.permissions))
    }
    tokens.set(
      'admin-empty-team',
      await member(`pacc.admin.${stamp}@example.com`, MembershipRole.TENANT_ADMIN, []),
    )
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
    const users = await prisma.user.findMany({ where: { tenantId }, select: { id: true } })
    const ids = users.map((u) => u.id)
    await prisma.authSession.deleteMany({ where: { userId: { in: ids } } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { id: { in: ids } } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  async function expectShell(token: string) {
    for (const path of SHELL_GETS) {
      const res = await call('GET', path, token)
      expect({ path, status: res.status }).toEqual({ path, status: 200 })
    }
  }

  async function expectPages(token: string, keys: Set<string>, isAdmin: boolean) {
    for (const page of PAGE_GETS) {
      const res = await call('GET', page.path, token)
      if (page.allowed(keys, isAdmin)) expect({ page: page.id, status: res.status }).toEqual({ page: page.id, status: 200 })
      else expect({ page: page.id, status: res.status }).toEqual({ page: page.id, status: 403 })
    }
  }

  async function expectCallFlow(token: string) {
    const first = await seedPending('a')
    await seedPending('b')
    await call('POST', '/confirmation/session/start', token)
    let claimed = await call('GET', '/confirmation/next', token)
    expect(claimed.status).toBe(200)
    for (let i = 0; i < 6 && !claimed.body.order; i++) {
      await new Promise((r) => setTimeout(r, 40))
      claimed = await call('GET', '/confirmation/next', token)
      expect(claimed.status).toBe(200)
    }
    const card = claimed.body.order as { id: string; updatedAt?: string }
    expect(card.id).toBe(first.id)
    const heartbeat = await call('POST', '/confirmation/heartbeat', token, { orderId: first.id })
    expect(heartbeat.status).toBeLessThan(300)
    const recall = await call('POST', '/confirmation/outcome', token, {
      outcome: 'recall',
      recallPreset: 'custom',
      callbackAt: new Date(Date.now() + 2 * 60 * 60_000).toISOString(),
      orderIds: [first.id],
      expectedUpdatedAt: card.updatedAt,
      clientMutationId: `recall-${stamp}-${token.slice(-6)}`,
    })
    expect(recall.status).toBeLessThan(300)
  }

  it('TENANT_ADMIN with an empty team is admin and can open Équipes', async () => {
    const token = tokens.get('admin-empty-team')!
    const access = await call('GET', '/team/my-access', token)
    expect(access.status).toBe(200)
    expect(access.body.isAdmin).toBe(true)
    await expectShell(token)
    const teams = await call('GET', '/team/work-teams', token)
    expect(teams.status).toBe(200)
    const users = await call('GET', '/team/users', token)
    expect(users.status).toBe(200)
    await expectPages(token, new Set(), true)
    const ownerOnly = await call('PATCH', '/users/me/security/workspace', token, { requireTwoFactorForAdmins: false })
    expect(ownerOnly.status).toBe(403)
  })

  for (const preset of PRESET_IDS) {
    it(`${preset}: shell GETs 200, allowed pages 200, others 403`, async () => {
      const token = tokens.get(`preset:${preset}`)!
      const keys = new Set(sanitizePermissionKeys([...PERMISSION_PRESETS[preset]]))
      await expectShell(token)
      await expectPages(token, keys, false)
    })
  }

  for (const team of DOLERA_TEAMS) {
    it(`Dolera ${team.id}: shell GETs 200, allowed pages 200, others 403`, async () => {
      const token = tokens.get(`dolera:${team.id}`)!
      const isAdmin = team.role === MembershipRole.TENANT_ADMIN
      const keys = new Set(sanitizePermissionKeys(team.permissions))
      if (!isAdmin) keys.add('home.view')
      await expectShell(token)
      await expectPages(token, keys, isAdmin)
    })
  }

  it('confirmation_agent preset: claim, Rappeler, outcome', async () => {
    await expectCallFlow(tokens.get('preset:confirmation_agent')!)
  })

  it('Dolera Confirmation Agents old keys: claim, Rappeler, outcome', async () => {
    await expectCallFlow(tokens.get('dolera:confirmation-agents')!)
  })

  it('Dolera Confirmation Management old keys: claim, Rappeler, outcome', async () => {
    await expectCallFlow(tokens.get('dolera:confirmation-management')!)
  })
})
