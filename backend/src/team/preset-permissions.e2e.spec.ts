import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { PERMISSION_PRESETS, sanitizePermissionKeys, type PermissionPresetId } from './permissions'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'PresetPerm!2026Aa'

const PRESET_IDS = Object.keys(PERMISSION_PRESETS) as PermissionPresetId[]

/** Representative GET for each page family. */
const PAGES: Array<{ path: string; key: string }> = [
  { path: '/dashboard/overview', key: 'home.view' },
  { path: '/calendar', key: 'calendar.view' },
  { path: '/orders?take=1', key: 'orders.view' },
  { path: '/confirmation/session', key: 'confirmation.view' },
  { path: '/inventory/wms/my-warehouses', key: 'warehouse.prep.view' },
  { path: '/shipping/lots', key: 'shipping.view' },
  { path: '/inventory/products?take=1', key: 'products.view' },
  { path: '/finance/overview', key: 'finance.overview' },
  { path: '/analytics/hub', key: 'analytics.overview' },
  { path: '/apps/connections', key: 'home.view' },
]

describe('Preset permission e2e', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  const tokens = new Map<PermissionPresetId, string>()

  async function call(path: string, token: string) {
    const response = await fetch(`${base}${path}`, {
      headers: { authorization: `Bearer ${token}` },
    })
    const text = await response.text()
    let body: unknown = {}
    try {
      body = text ? JSON.parse(text) : {}
    } catch {
      body = { raw: text }
    }
    return { status: response.status, body }
  }

  async function member(preset: PermissionPresetId) {
    const email = `preset.${preset}.${stamp}@example.com`
    const hash = await bcrypt.hash(password, 4)
    const user = await prisma.user.create({
      data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId },
    })
    await prisma.membership.create({ data: { userId: user.id, tenantId, role: MembershipRole.AGENT } })
    const team = await prisma.workTeam.create({
      data: { tenantId, name: `Preset ${preset}`, permissions: [...PERMISSION_PRESETS[preset]] },
    })
    await prisma.workTeamMember.create({ data: { teamId: team.id, userId: user.id } })
    const res = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, cfTurnstileToken: 'test' }),
    })
    const json = (await res.json()) as { access_token: string }
    return json.access_token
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

    const tenant = await prisma.tenant.create({ data: { name: `Preset ${stamp}`, slug: `preset-${stamp}` } })
    tenantId = tenant.id
    for (const preset of PRESET_IDS) tokens.set(preset, await member(preset))
  })

  afterAll(async () => {
    await prisma.workTeamMember.deleteMany({ where: { team: { tenantId } } })
    await prisma.workTeam.deleteMany({ where: { tenantId } })
    const users = await prisma.user.findMany({
      where: { email: { startsWith: `preset.` }, tenantId },
      select: { id: true },
    })
    const ids = users.map((u) => u.id)
    await prisma.authSession.deleteMany({ where: { userId: { in: ids } } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { id: { in: ids } } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  for (const preset of PRESET_IDS) {
    it(`${preset}: allowed pages 200, others 403`, async () => {
      const token = tokens.get(preset)!
      const keys = new Set(sanitizePermissionKeys([...PERMISSION_PRESETS[preset]]))
      for (const page of PAGES) {
        const res = await call(page.path, token)
        const allowed =
          keys.has(page.key) ||
          (page.key === 'orders.view' && (keys.has('orders.view_assigned') || keys.has('returns.view'))) ||
          (page.key === 'confirmation.view' && keys.has('confirmation.view_assigned')) ||
          (page.key === 'warehouse.prep.view' &&
            (keys.has('warehouse.locations.view') || keys.has('inventory.view') || keys.has('shipping.print'))) ||
          (page.key === 'analytics.overview' &&
            [...keys].some((key) => key.startsWith('analytics.') && key !== 'analytics.view_costs'))
        if (allowed) expect([200, 201]).toContain(res.status)
        else expect(res.status).toBe(403)
      }
    })
  }

  it('confirmation agent never receives margin fields', async () => {
    const token = tokens.get('confirmation_agent')!
    const products = await call('/inventory/products?take=5', token)
    expect(products.status).toBe(403)
    const home = await call('/dashboard/overview', token)
    expect(home.status).toBe(200)
    const raw = JSON.stringify(home.body)
    expect(raw).not.toMatch(/"margin"/)
    expect(raw).not.toMatch(/"costPrice"/)
    expect(raw).not.toMatch(/"revenue"/)
  })
})
