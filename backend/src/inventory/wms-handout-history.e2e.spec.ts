import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, PrismaClient, StockLayerSourceType, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'HandoutHist!2026Aa'
const ownerEmail = `hh.owner.${stamp}@example.com`
const workerAEmail = `hh.a.${stamp}@example.com`
const workerBEmail = `hh.b.${stamp}@example.com`

type Body = Record<string, unknown>

describe('Dotations history', () => {
  let app: INestApplication
  let base = ''
  let tenantId = ''
  let warehouseId = ''
  let defaultLocId = ''
  let ownerToken = ''
  let workerAId = ''
  let workerBId = ''
  let variantId = ''
  let yesterdayId = ''
  let todayGapId = ''
  let todayOkId = ''

  async function call(token: string, method: string, path: string, body?: unknown) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: (text ? JSON.parse(text) : {}) as Body }
  }
  const owner = (method: string, path: string, body?: unknown) => call(ownerToken, method, path, body)

  async function login(email: string) {
    const r = await call('', 'POST', '/auth/login', { email, password, cfTurnstileToken: 'test' })
    expect(r.status).toBeLessThan(400)
    return String(r.body.access_token)
  }

  function ymdOffset(days: number) {
    // Handout shiftDate is the warehouse day (Africa/Tunis), not UTC.
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Tunis',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
    const d = new Date(`${today}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + days)
    return d.toISOString().slice(0, 10)
  }

  async function openAndClose(workerUserId: string, qty: number, lost: number) {
    const opened = await owner('POST', '/inventory/wms/handouts', {
      warehouseId,
      workerUserId,
      lines: [{ variantId, qty, fromLocationId: defaultLocId }],
    })
    expect(opened.status).toBe(201)
    const id = String(opened.body.id)
    const finished = await owner('POST', `/inventory/wms/handouts/${id}/finish`, {
      clientMutationId: `fin-${id}`,
      lines: [{ variantId, good: qty - lost, damaged: 0 }],
      ...(lost > 0 ? { gapReason: 'LOST', gapNote: 'history-gap' } : {}),
    })
    expect(finished.status).toBe(201)
    return id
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

    tenantId = (await prisma.tenant.create({ data: { name: `HH ${stamp}`, slug: `hh-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({ data: { tenantId, wmsEnabled: true } })
    const hash = await bcrypt.hash(password, 4)
    const [ownerUser, workerA, workerB] = await Promise.all(
      [ownerEmail, workerAEmail, workerBEmail].map((email, i) =>
        prisma.user.create({
          data: {
            email,
            passwordHash: hash,
            status: UserStatus.ACTIVE,
            tenantId,
            fullName: i === 0 ? 'Owner HH' : i === 1 ? 'Packer A' : 'Packer B',
          },
        }),
      ),
    )
    workerAId = workerA!.id
    workerBId = workerB!.id
    await prisma.membership.createMany({
      data: [
        { userId: ownerUser!.id, tenantId, role: MembershipRole.OWNER },
        { userId: workerAId, tenantId, role: MembershipRole.PREPARATEUR },
        { userId: workerBId, tenantId, role: MembershipRole.PREPARATEUR },
      ],
    })
    warehouseId = (
      await prisma.warehouse.create({ data: { tenantId, name: 'Entrepôt HH', code: `HH-${stamp}`, isDefault: true } })
    ).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    defaultLocId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)
    const product = await prisma.product.create({ data: { tenantId, title: 'Savon HH' } })
    variantId = (
      await prisma.variant.create({
        data: { tenantId, productId: product.id, title: 'Default Title', sku: `HH-${stamp}` },
      })
    ).id
    await prisma.inventoryLevel.create({
      data: { variantId, warehouseId, locationId: defaultLocId, onHand: 80, reserved: 0 },
    })
    await prisma.stockLayer.create({
      data: {
        tenantId,
        variantId,
        warehouseId,
        locationId: defaultLocId,
        receivedAt: new Date('2026-10-01T08:00:00Z'),
        sourceType: StockLayerSourceType.MIGRATION,
        qtyReceived: 80,
        qtyRemaining: 80,
      },
    })
    ownerToken = await login(ownerEmail)

    yesterdayId = await openAndClose(workerAId, 10, 2)
    await prisma.wmsHandout.update({
      where: { id: yesterdayId },
      data: { shiftDate: new Date(`${ymdOffset(-1)}T00:00:00Z`) },
    })
    todayGapId = await openAndClose(workerBId, 8, 1)
    todayOkId = await openAndClose(workerAId, 6, 0)
  })

  afterAll(async () => {
    await prisma.wmsPrepackAllocation.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackBatch.deleteMany({ where: { tenantId } })
    await prisma.wmsPrepackStock.deleteMany({ where: { tenantId } })
    await prisma.wmsDamageReport.deleteMany({ where: { tenantId } })
    await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
    await prisma.wmsHandout.deleteMany({ where: { tenantId } })
    await prisma.wmsPackTemplate.deleteMany({ where: { tenantId } })
    await prisma.stockLayer.deleteMany({ where: { tenantId } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouseId } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('lists a closed handout from yesterday in the default 30-day history', async () => {
    const from = ymdOffset(-29)
    const to = ymdOffset(0)
    const history = await owner('GET', `/inventory/wms/handouts/history?from=${from}&to=${to}`)
    expect(history.status).toBe(200)
    const items = history.body.items as Body[]
    expect(items.some((h) => h.id === yesterdayId)).toBe(true)
    expect(items.find((h) => h.id === yesterdayId)).toMatchObject({ status: 'CLOSED', taken: 10, lost: 2 })
  })

  it('filters history by packer and by « Avec écart »', async () => {
    const from = ymdOffset(-29)
    const to = ymdOffset(0)
    const byPacker = await owner(
      'GET',
      `/inventory/wms/handouts/history?from=${from}&to=${to}&workerUserId=${workerBId}`,
    )
    expect(byPacker.status).toBe(200)
    const packerItems = byPacker.body.items as Body[]
    expect(packerItems.map((h) => h.id)).toEqual([todayGapId])
    expect(packerItems.every((h) => (h.worker as Body).userId === workerBId)).toBe(true)

    const gaps = await owner('GET', `/inventory/wms/handouts/history?from=${from}&to=${to}&status=GAP`)
    expect(gaps.status).toBe(200)
    const gapIds = (gaps.body.items as Body[]).map((h) => h.id).sort()
    expect(gapIds).toEqual([todayGapId, yesterdayId].sort())
    expect(gapIds).not.toContain(todayOkId)
  })

  it('drawer totals match the handout movements', async () => {
    const detail = await owner('GET', `/inventory/wms/handouts/${yesterdayId}`)
    expect(detail.status).toBe(200)
    const totals = detail.body.totals as Body
    const movements = (detail.body.movements as Body[]) ?? []
    expect(movements.length).toBeGreaterThan(0)
    expect(Number(detail.body.movementsTotal)).toBe(movements.length)

    const ledger = await owner('GET', `/inventory/movements?handoutId=${yesterdayId}&pageSize=200`)
    expect(ledger.status).toBe(200)
    expect((ledger.body.items as Body[]).map((m) => m.id).sort()).toEqual(movements.map((m) => m.id).sort())

    const sumReason = (code: string) =>
      movements.filter((m) => m.reasonCode === code).reduce((n, m) => n + Math.abs(Number(m.qty) || 0), 0)
    expect(sumReason('handoutOut')).toBe(Number(totals.taken))
    expect(sumReason('handoutReturn')).toBe(Number(totals.returnedGood) + Number(totals.returnedDamaged))
    expect(sumReason('handoutLoss')).toBe(Number(totals.lost))
  })
})
