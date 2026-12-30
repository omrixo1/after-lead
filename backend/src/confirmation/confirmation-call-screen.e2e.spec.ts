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
const password = 'CallScreen!2026Aa'
const email = `ccs.agent.${stamp}@example.com`

/**
 * Call-screen boot for « Agent de confirmation »: every GET (and the stock
 * preview POST) the page loads must return 200, never 403.
 */
describe('Confirmation call-screen boot (confirmation_agent preset)', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let token = ''
  let userId = ''
  let orderId = ''
  const phone = '+21692000001'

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
    let parsed: unknown = {}
    try {
      parsed = text ? JSON.parse(text) : {}
    } catch {
      parsed = { raw: text }
    }
    return { status: response.status, body: parsed as Record<string, unknown> }
  }

  async function login() {
    const response = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, cfTurnstileToken: 'test' }),
    })
    const json = (await response.json()) as { access_token?: string }
    expect(response.status).toBeLessThan(400)
    return String(json.access_token)
  }

  async function expectOk(method: string, path: string, body?: unknown) {
    const res = await call(method, path, body)
    expect({ method, path, status: res.status }).toEqual({ method, path, status: 200 })
    return res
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

    tenantId = (await prisma.tenant.create({ data: { name: `CCS ${stamp}`, slug: `ccs-${stamp}` } })).id
    await prisma.tenantConfirmationSettings.create({
      data: { tenantId, workdayStart: '00:00', workdayEnd: '23:59' },
    })

    const hash = await bcrypt.hash(password, 4)
    const user = await prisma.user.create({
      data: { email, passwordHash: hash, status: UserStatus.ACTIVE, tenantId, fullName: 'Agent CCS' },
    })
    userId = user.id
    await prisma.membership.create({ data: { userId: user.id, tenantId, role: MembershipRole.AGENT } })
    const team = await prisma.workTeam.create({
      data: { tenantId, name: `Team ${email}`, permissions: [...PERMISSION_PRESETS.confirmation_agent] },
    })
    await prisma.workTeamMember.create({ data: { teamId: team.id, userId: user.id } })

    const order = await prisma.order.create({
      data: {
        tenantId,
        source: 'manual',
        externalId: `ccs-${stamp}`,
        externalNumber: '#CCS1',
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 50,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client Test',
        customerPhone: phone,
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue test',
        shippingGov: 'Tunis',
        lines: [{ title: 'Prod', quantity: 1, unitPrice: 43, mappingStatus: 'CUSTOM', lineType: 'CUSTOM' }],
      },
    })
    orderId = order.id
    token = await login()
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

  it('loads call-screen boot with no 403', async () => {
    const access = await expectOk('GET', '/team/my-access')
    expect(access.body.isAdmin).toBe(false)
    const keys = new Set((access.body.permissions as string[]) ?? [])
    expect(keys.has('confirmation.view_assigned')).toBe(true)
    expect(keys.has('confirmation.act')).toBe(true)
    expect(keys.has('inventory.view')).toBe(false)
    expect(keys.has('products.view')).toBe(false)

    const bootGets = [
      '/auth/me',
      '/users/me/preferences',
      '/users/me/sidebar-modules',
      '/apps/connections',
      '/inventory/settings',
      '/shipping/settings',
      '/shipping/accounts',
      '/shipping/adapters',
      '/shipping/tariffs/default-fee?governorate=Tunis&delegation=La%20Marsa',
      '/inventory/warehouses',
      '/inventory/products/unmapped-count',
      '/inventory/variants/search?q=Prod',
      '/orders/sources',
      '/orders/counts',
      `/orders/phone-stats?phone=${encodeURIComponent(phone)}`,
      '/sales-channels/options',
      '/sales-channels/boutiques',
      '/confirmation/settings',
      '/confirmation/session',
      '/confirmation/boot',
      '/confirmation/nav-badge',
      '/confirmation/my-callbacks',
      '/confirmation/search?q=CCS',
      '/confirmation/upsell-points/me/summary',
      '/workflow/stages',
      '/ai/status',
      '/offers/defaults',
      '/offers/catalog',
      '/offers/suggestions',
      '/offers/variants',
      '/offers/availability',
      '/geo/search?q=Marsa',
      '/geo/search?gov=Tunis&delegation=La%20Marsa',
      '/geo/coverage',
      '/dashboard/overview',
    ]

    const failures: Array<{ method: string; path: string; status: number }> = []
    for (const path of bootGets) {
      const res = await call('GET', path)
      if (res.status !== 200) failures.push({ method: 'GET', path, status: res.status })
    }

    const start = await call('POST', '/confirmation/session/start')
    expect(start.status).toBeLessThan(300)

    const boot = await expectOk('GET', '/confirmation/boot')
    const next = (boot.body.next as { order?: { id?: string } } | null) ?? null
    let claimedId = next?.order?.id
    if (!claimedId) {
      const claimed = await expectOk('GET', '/confirmation/next')
      claimedId = (claimed.body.order as { id?: string } | null)?.id
    }
    expect(claimedId).toBe(orderId)
    await prisma.order.update({ where: { id: orderId }, data: { assignedUserId: userId } })

    const cardGets = [
      '/confirmation/prefetch',
      `/confirmation/search/card?orderId=${encodeURIComponent(orderId)}`,
      `/confirmation/orders/${orderId}/attempts`,
      `/confirmation/upsell-points/preview/${orderId}`,
      `/confirmation/upsell-points/offers?productIds=`,
      `/confirmation/upsell-points/suggestions?orderId=${encodeURIComponent(orderId)}`,
      `/shipping/orders/${orderId}/carrier-preview`,
    ]
    for (const path of cardGets) {
      const res = await call('GET', path)
      if (res.status !== 200) failures.push({ method: 'GET', path, status: res.status })
    }

    const preview = await call('POST', '/inventory/stock/preview', {
      shippingGov: 'Tunis',
      lines: [{ title: 'Prod', quantity: 1, unitPrice: 43, mappingStatus: 'CUSTOM' }],
    })
    if (preview.status !== 200 && preview.status !== 201) {
      failures.push({ method: 'POST', path: '/inventory/stock/preview', status: preview.status })
    }

    expect(failures).toEqual([])
  })
})
