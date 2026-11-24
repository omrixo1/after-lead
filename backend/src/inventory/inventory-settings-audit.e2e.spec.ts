process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, PrismaClient, ReservationMode, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { forceDeleteAuditLogs } from '../activity/audit-log-test-cleanup'
import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'SettingsAudit!2026Aa'
const email = `sa.owner.${stamp}@example.com`

type Body = Record<string, unknown>

/**
 * Workspace settings guard + audit trail, on a dedicated test tenant (never a real one):
 *  - WMS cannot be turned off while « Colis prêts uniquement » is on;
 *  - every settings change (wmsEnabled, reservationMode, …) lands in the activity log with who / when / before → after.
 */
describe('Inventory settings — WMS-off guard and activity log', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let ownerId = ''
  let token = ''

  async function call(method: string, path: string, body?: unknown, auth = token) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${auth}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    let parsed: Body = {}
    try {
      parsed = text ? (JSON.parse(text) as Body) : {}
    } catch {
      parsed = { raw: text }
    }
    return { status: response.status, body: parsed }
  }
  const settingsRow = () => prisma.tenantInventorySettings.findUniqueOrThrow({ where: { tenantId } })
  const auditRows = (action: string) =>
    prisma.auditLog.findMany({ where: { tenantId, action }, orderBy: { createdAt: 'asc' } })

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

    tenantId = (await prisma.tenant.create({ data: { name: `SA ${stamp}`, slug: `sa-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({
      data: { tenantId, wmsEnabled: true, reservationMode: ReservationMode.SHELF },
    })
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 4),
        status: UserStatus.ACTIVE,
        tenantId,
        fullName: 'SA Owner',
      },
    })
    ownerId = user.id
    await prisma.membership.create({ data: { userId: ownerId, tenantId, role: MembershipRole.OWNER } })
    const login = await call('POST', '/auth/login', { email, password, cfTurnstileToken: 'test' }, '')
    expect(login.status).toBeLessThan(400)
    token = String(login.body.access_token)
  })

  afterAll(async () => {
    await forceDeleteAuditLogs(prisma, { tenantId })
    await prisma.tenantAuditChain.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { OR: [{ email }, { tenantId }] } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('refuses to turn WMS off while PARCEL_ONLY is on, and leaves the setting untouched', async () => {
    await prisma.tenantInventorySettings.update({
      where: { tenantId },
      data: { reservationMode: ReservationMode.PARCEL_ONLY },
    })
    const res = await call('PATCH', '/inventory/settings', { wmsEnabled: false })
    expect(res.status).toBe(400)
    expect((await settingsRow()).wmsEnabled).toBe(true)
    expect(await auditRows('settings.inventory.updated')).toHaveLength(0)
    // A stale full-form save that keeps WMS on is fine.
    const keep = await call('PATCH', '/inventory/settings', { wmsEnabled: true, qcAlertHours: 72 })
    expect(keep.status).toBe(200)
    expect((await settingsRow()).qcAlertHours).toBe(72)
  })

  it('logs a settings change with who, when and before → after', async () => {
    await prisma.tenantInventorySettings.update({
      where: { tenantId },
      data: { reservationMode: ReservationMode.SHELF },
    })
    const before = Date.now()
    const res = await call('PATCH', '/inventory/settings', { wmsEnabled: false, lowStockNotify: false })
    expect(res.status).toBe(200)
    expect((await settingsRow()).wmsEnabled).toBe(false)

    const rows = await auditRows('settings.inventory.updated')
    // The previous test already logged qcAlertHours; this change is the latest row.
    const row = rows[rows.length - 1]!
    expect(row.actorUserId).toBe(ownerId)
    expect(row.category).toBe('settings')
    expect(row.occurredAt.getTime()).toBeGreaterThanOrEqual(before - 1000)
    const changes = row.changes as Record<string, { before: unknown; after: unknown }>
    expect(changes.wmsEnabled).toEqual({ before: true, after: false })
    expect(changes.lowStockNotify).toEqual({ before: true, after: false })
    expect(Object.keys(changes)).not.toContain('qcAlertHours')
  })

  it('does not log a save that changes nothing', async () => {
    const count = (await auditRows('settings.inventory.updated')).length
    const res = await call('PATCH', '/inventory/settings', { wmsEnabled: false, lowStockNotify: false })
    expect(res.status).toBe(200)
    expect(await auditRows('settings.inventory.updated')).toHaveLength(count)
  })

  it('logs a reservation-mode switch (workspace with WMS off may switch to parcel mode)', async () => {
    const res = await call('POST', '/inventory/settings/reservation-mode', { to: 'PARCEL_ONLY' })
    expect(res.status).toBeLessThan(300)
    expect((await settingsRow()).reservationMode).toBe(ReservationMode.PARCEL_ONLY)
    const rows = await auditRows('settings.reservation_mode.changed')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ actorUserId: ownerId, category: 'settings' })
    expect(rows[0]!.changes).toEqual({ reservationMode: { before: 'SHELF', after: 'PARCEL_ONLY' } })
  })

  it('shows those entries in the activity log API (summary key + actor)', async () => {
    const res = await call('GET', '/activity?categories=settings&take=50')
    expect(res.status).toBe(200)
    const items = res.body.items as Array<{ action: string; summaryKey: string | null; actorId?: string | null }>
    const settings = items.filter((i) => i.action.startsWith('settings.'))
    expect(settings.map((i) => i.action)).toEqual(
      expect.arrayContaining(['settings.inventory.updated', 'settings.reservation_mode.changed']),
    )
    expect(settings.every((i) => i.summaryKey?.startsWith('activity.action.settings.'))).toBe(true)
  })
})
