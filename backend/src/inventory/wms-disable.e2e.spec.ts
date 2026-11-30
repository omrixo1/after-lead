process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { BadRequestException, ForbiddenException, INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { MembershipRole, OrderStatus, PrismaClient } from '@prisma/client'

import { forceDeleteAuditLogs } from '../activity/audit-log-test-cleanup'
import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { InventorySettingsService } from './inventory-settings.service'
import { StockLayerService } from './stock-layer.service'
import { WmsDisableService } from './wms-disable.service'
import { WmsLocationService } from './wms-location.service'

jest.setTimeout(120_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/**
 * « Emplacements (zones & casiers) » ON → OFF: preview, then ONE transaction that moves all bin stock
 * to STOCK-GENERAL (history + FIFO layers follow), closes the open putaway / pick tasks, flips the setting.
 */
describe('WMS ON → OFF consolidation (real services and database)', () => {
  let app: INestApplication
  let tenantId = ''
  let warehouseId = ''
  let zoneId = ''
  let general = ''
  let recv = ''
  let staging = ''
  let binA = ''
  let binB = ''
  let v1 = ''
  let v2 = ''
  let actor = ''

  const settingsRow = () => prisma.tenantInventorySettings.findUniqueOrThrow({ where: { tenantId } })
  const onHand = async (variantId: string, locationId: string) =>
    (await prisma.inventoryLevel.findFirst({ where: { variantId, locationId } }))?.onHand ?? 0
  const layerQty = async (variantId: string, locationId: string) =>
    (await prisma.stockLayer.aggregate({ where: { tenantId, variantId, locationId }, _sum: { qtyRemaining: true } }))._sum
      .qtyRemaining ?? 0

  async function ensureLoc(code: string) {
    const found = await prisma.warehouseLocation.findUnique({ where: { warehouseId_code: { warehouseId, code } } })
    if (found) return found.id
    return (await prisma.warehouseLocation.create({ data: { tenantId, warehouseId, zoneId, code } })).id
  }

  async function put(variantId: string, locationId: string, qty: number) {
    await prisma.inventoryLevel.upsert({
      where: { variantId_locationId: { variantId, locationId } },
      create: { variantId, warehouseId, locationId, onHand: qty },
      update: { onHand: { increment: qty } },
    })
    await prisma.stockLayer.create({
      data: {
        tenantId,
        variantId,
        warehouseId,
        locationId,
        receivedAt: new Date(),
        sourceType: 'RECEPTION',
        qtyReceived: qty,
        qtyRemaining: qty,
      },
    })
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()

    tenantId = (await prisma.tenant.create({ data: { name: `WD ${stamp}`, slug: `wd-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({ data: { tenantId, wmsEnabled: true } })
    warehouseId = (
      await prisma.warehouse.create({
        data: { tenantId, name: 'Entrepôt WD', code: `WD-${stamp}`, isDefault: true },
      })
    ).id
    const locations = app.get(WmsLocationService)
    await locations.seedWarehouse(tenantId, warehouseId)
    general = await locations.defaultLocationId(tenantId, warehouseId)
    recv = await locations.receivingLocationId(tenantId, warehouseId)
    zoneId = (await prisma.warehouseLocation.findUniqueOrThrow({ where: { id: general } })).zoneId
    staging = await ensureLoc('STAGING-OUT')
    binA = await ensureLoc('A-01-01')
    binB = await ensureLoc('B-02-01')

    actor = (
      await prisma.user.create({
        data: { email: `wd.${stamp}@example.com`, passwordHash: 'x', status: 'ACTIVE', tenantId, fullName: 'WD Owner' },
      })
    ).id
    const product = await prisma.product.create({ data: { tenantId, title: 'Article WD' } })
    const mk = async (n: number) =>
      (
        await prisma.variant.create({
          data: { tenantId, productId: product.id, title: `V${n}`, sku: `WD-${n}-${stamp}`, barcode: `WD${n}${stamp}` },
        })
      ).id
    v1 = await mk(1)
    v2 = await mk(2)

    await put(v1, general, 2)
    await put(v1, binA, 5)
    await put(v1, binB, 4)
    await put(v1, recv, 3)
    await put(v2, binA, 7)
    // Reserved + QC live on the bin level and must follow too.
    await prisma.inventoryLevel.updateMany({
      where: { variantId: v2, locationId: binA },
      data: { reserved: 2, qualityControl: 1 },
    })
  })

  afterAll(async () => {
    const where = { tenantId }
    await prisma.pickTask.deleteMany({ where })
    await prisma.pickWave.deleteMany({ where })
    await prisma.putawayTask.deleteMany({ where })
    await prisma.inventoryMovement.deleteMany({ where })
    await prisma.orderStatusHistory.deleteMany({ where: { order: where } })
    await prisma.order.deleteMany({ where })
    await prisma.stockLayer.deleteMany({ where })
    await prisma.inventoryLevel.deleteMany({ where: { warehouse: where } })
    await prisma.warehouseLocation.deleteMany({ where })
    await prisma.warehouseZone.deleteMany({ where })
    await prisma.warehouse.deleteMany({ where })
    await prisma.variant.deleteMany({ where })
    await prisma.product.deleteMany({ where })
    await forceDeleteAuditLogs(prisma, { tenantId })
    await prisma.user.deleteMany({ where })
    await prisma.tenantInventorySettings.deleteMany({ where })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await app.close()
    await prisma.$disconnect()
  })

  it('preview lists bin stock (bins + RECV-IN) and open tasks; STOCK-GENERAL is not counted', async () => {
    await prisma.putawayTask.create({
      data: {
        tenantId,
        warehouseId,
        lines: { create: [{ variantId: v1, qtyExpected: 3, fromLocationId: recv }] },
      },
    })
    const order = await prisma.order.create({
      data: {
        tenantId,
        warehouseId,
        source: 'manual',
        externalId: `wd-${stamp}`,
        externalNumber: '#WD1',
        status: OrderStatus.PACKING,
        currency: 'TND',
        total: 17,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client WD',
        customerPhone: '+21690111444',
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue WD',
        shippingGov: 'Tunis',
        lines: [{ title: 'Article', quantity: 2, unitPrice: 5, variantId: v1 }],
      },
    })
    // One unit already picked: it sits on STAGING-OUT and must come back.
    await put(v1, staging, 1)
    await prisma.pickTask.create({
      data: {
        tenantId,
        warehouseId,
        orderId: order.id,
        status: 'IN_PROGRESS',
        lines: { create: [{ variantId: v1, locationId: binA, qtyExpected: 2, qtyPicked: 1 }] },
      },
    })

    const preview = await app.get(WmsDisableService).preview(tenantId, MembershipRole.OWNER)
    expect(preview.nothingToDo).toBe(false)
    expect(preview.totals).toMatchObject({ locations: 3, variants: 2 })
    expect(preview.openPutawayTasks).toBe(1)
    expect(preview.openPickTasks).toBe(1)
    const ids = preview.warehouses.flatMap((w) => w.locations.map((l) => l.id))
    expect(ids.sort()).toEqual([binA, binB, recv].sort())
  })

  it('refuses the plain setting patch while bins hold stock, and agents cannot consolidate', async () => {
    await expect(
      app.get(InventorySettingsService).patchSettings(tenantId, { wmsEnabled: false }, MembershipRole.OWNER),
    ).rejects.toBeInstanceOf(BadRequestException)
    expect((await settingsRow()).wmsEnabled).toBe(true)
    expect(() => app.get(WmsDisableService).preview(tenantId, MembershipRole.AGENT)).toThrow(ForbiddenException)
  })

  it('is atomic: a failure midway leaves stock, tasks and the setting untouched', async () => {
    const spy = jest.spyOn(app.get(StockLayerService), 'splitMove').mockRejectedValueOnce(new Error('boom'))
    await expect(
      app.get(WmsDisableService).apply({ tenantId, role: MembershipRole.OWNER, actorUserId: actor }),
    ).rejects.toThrow('boom')
    spy.mockRestore()
    expect((await settingsRow()).wmsEnabled).toBe(true)
    expect(await onHand(v1, binA)).toBe(5)
    expect(await onHand(v1, general)).toBe(2)
    expect(await prisma.pickTask.count({ where: { tenantId, status: 'IN_PROGRESS' } })).toBe(1)
    expect(await prisma.putawayTask.count({ where: { tenantId, status: 'OPEN' } })).toBe(1)
    expect(await prisma.inventoryMovement.count({ where: { tenantId, reasonCode: 'wmsOffConsolidate' } })).toBe(0)
  })

  it('confirm: moves every bin to STOCK-GENERAL, FIFO layers follow, tasks closed, setting off', async () => {
    const res = await app.get(WmsDisableService).apply({ tenantId, role: MembershipRole.OWNER, actorUserId: actor })
    expect(res.moved).toMatchObject({ locations: 3, variants: 2 })
    expect(res.closedPutawayTasks).toBe(1)
    expect(res.closedPickTasks).toBe(1)

    // v1: 2 general + 5 binA + 4 binB + 3 recv + 1 returned from staging = 15 ; v2: 7.
    expect(await onHand(v1, general)).toBe(15)
    expect(await onHand(v2, general)).toBe(7)
    for (const loc of [recv, binA, binB, staging]) {
      expect(await onHand(v1, loc)).toBe(0)
      expect(await onHand(v2, loc)).toBe(0)
    }
    // Reserved and QC compartments followed the stock.
    const lv2 = await prisma.inventoryLevel.findFirstOrThrow({ where: { variantId: v2, locationId: general } })
    expect(lv2).toMatchObject({ reserved: 2, qualityControl: 1 })
    // FIFO layers: the same totals, on STOCK-GENERAL only.
    expect(await layerQty(v1, general)).toBe(15)
    expect(await layerQty(v2, general)).toBe(7)
    expect(await layerQty(v1, binA)).toBe(0)
    // History: one MOVE per variant × bin.
    expect(await prisma.inventoryMovement.count({ where: { tenantId, reasonCode: 'wmsOffConsolidate' } })).toBe(4)
    // Tasks closed, setting off, audit row written.
    expect(await prisma.pickTask.count({ where: { tenantId, status: 'CANCELLED' } })).toBe(1)
    expect(await prisma.putawayTask.count({ where: { tenantId, status: 'CANCELLED' } })).toBe(1)
    expect((await settingsRow()).wmsEnabled).toBe(false)
    const audit = await prisma.auditLog.findFirst({ where: { tenantId, action: 'settings.inventory.updated' } })
    expect(audit).not.toBeNull()
  })

  it('is idempotent and the preview is empty afterwards; the plain patch now works', async () => {
    const again = await app.get(WmsDisableService).apply({ tenantId, role: MembershipRole.OWNER })
    expect(again.moved.units).toBe(0)
    const preview = await app.get(WmsDisableService).preview(tenantId, MembershipRole.OWNER)
    expect(preview.nothingToDo).toBe(true)
    await app.get(InventorySettingsService).patchSettings(tenantId, { wmsEnabled: true }, MembershipRole.OWNER)
    await expect(
      app.get(InventorySettingsService).patchSettings(tenantId, { wmsEnabled: false }, MembershipRole.OWNER),
    ).resolves.toBeDefined()
  })
})
