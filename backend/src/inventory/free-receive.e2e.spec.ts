process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication, ValidationPipe } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, PrismaClient, UserStatus } from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { TenantMetaCacheService } from '../common/tenant/tenant-meta-cache.service'
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'FreeRecv!2026Aa'
const email = `fr.owner.${stamp}@example.com`

type Body = Record<string, unknown>

describe('Free receiving — warehouse, shelf, unit cost, recent list, <1s', () => {
  let app: INestApplication
  let base = ''
  let token = ''
  let tenantId = ''
  let warehouseId = ''
  let otherWarehouseId = ''
  let variantId = ''
  let shelfId = ''

  async function call(method: string, path: string, body?: unknown) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, body: (text ? JSON.parse(text) : {}) as Body }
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

    tenantId = (await prisma.tenant.create({ data: { name: `FR ${stamp}`, slug: `fr-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({ data: { tenantId, wmsEnabled: true, reservationMode: 'SHELF' } })
    app.get(TenantMetaCacheService).invalidatePrefix(TenantMetaCacheService.settingsKey(tenantId))
    const owner = await prisma.user.create({
      data: { email, passwordHash: await bcrypt.hash(password, 4), status: UserStatus.ACTIVE, tenantId, fullName: 'Owner FR' },
    })
    await prisma.membership.create({ data: { userId: owner.id, tenantId, role: MembershipRole.OWNER } })
    warehouseId = (await prisma.warehouse.create({ data: { tenantId, name: 'Principal', code: `FR-${stamp}`, isDefault: true } })).id
    otherWarehouseId = (
      await prisma.warehouse.create({ data: { tenantId, name: 'Annexe', code: `FRA-${stamp}`, isDefault: false } })
    ).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    await app.get(WmsLocationService).seedWarehouse(tenantId, otherWarehouseId)
    shelfId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)
    const product = await prisma.product.create({ data: { tenantId, title: 'Crème FR' } })
    variantId = (
      await prisma.variant.create({ data: { tenantId, productId: product.id, title: 'Default', sku: `FR-${stamp}` } })
    ).id
    const login = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, cfTurnstileToken: 'test' }),
    })
    token = String(((await login.json()) as Body).access_token)
  })

  afterAll(async () => {
    await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
    await prisma.stockLayer.deleteMany({ where: { tenantId } })
    await prisma.putawayTask.deleteMany({ where: { tenantId } }).catch(() => undefined)
    await prisma.inventoryLevel.deleteMany({ where: { warehouseId: { in: [warehouseId, otherWarehouseId] } } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.tenantInventorySettings.deleteMany({ where: { tenantId } })
    await prisma.membership.deleteMany({ where: { tenantId } })
    await prisma.user.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('receives onto the chosen shelf with unit cost, lists the receipt, and stays under 1s', async () => {
    const warmup = await call('POST', '/inventory/receive', {
      warehouseId,
      lines: [{ variantId, qty: 1, locationId: shelfId }],
    })
    expect(warmup.status).toBeLessThan(300)

    const t0 = Date.now()
    const res = await call('POST', '/inventory/receive', {
      warehouseId,
      lines: [{ variantId, qty: 4, unitCost: 12.5, locationId: shelfId }],
    })
    const wallMs = Date.now() - t0
    expect(res.status).toBeLessThan(300)
    expect(Number(res.body.elapsedMs)).toBeGreaterThanOrEqual(0)
    expect(Number(res.body.elapsedMs)).toBeLessThan(1_000)
    expect(wallMs).toBeLessThan(1_000)

    const onShelf = await prisma.inventoryLevel.findFirst({ where: { variantId, locationId: shelfId } })
    expect(onShelf?.onHand).toBe(5)
    const receivingId = await app.get(WmsLocationService).receivingLocationId(tenantId, warehouseId)
    const onRecv = await prisma.inventoryLevel.findFirst({ where: { variantId, locationId: receivingId } })
    expect(onRecv?.onHand ?? 0).toBe(0)
    const layer = await prisma.stockLayer.findFirst({
      where: { tenantId, variantId, warehouseId },
      orderBy: { receivedAt: 'desc' },
    })
    expect(Number(layer?.unitCost)).toBe(12.5)

    const annex = await call('POST', '/inventory/receive', {
      warehouseId: otherWarehouseId,
      lines: [{ variantId, qty: 2 }],
    })
    expect(annex.status).toBeLessThan(300)
    const annexLevel = await prisma.inventoryLevel.aggregate({
      where: { variantId, warehouseId: otherWarehouseId },
      _sum: { onHand: true },
    })
    expect(annexLevel._sum.onHand).toBe(2)

    const recent = await call('GET', `/inventory/receive/recent?warehouseId=${warehouseId}`)
    expect(recent.status).toBe(200)
    const items = (recent.body.items as Array<{ variantId?: string; qty?: number }>) ?? []
    expect(items.some((row) => row.variantId === variantId && Number(row.qty) === 4)).toBe(true)
  })
})
