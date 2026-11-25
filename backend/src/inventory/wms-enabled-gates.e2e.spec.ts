process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { BadRequestException, INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { OrderStatus, PrismaClient } from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { OrderTransitionService } from '../orders/order-transition.service'
import { StockService } from './stock.service'
import { WmsLocationService } from './wms-location.service'
import { WmsPackService } from './wms-pack.service'
import { WmsPickService } from './wms-pick.service'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/**
 * `wmsEnabled` (« Emplacements (zones & casiers) ») only switches the warehouse structure:
 * RECV-IN + put-away. Picking and packing behave the same on and off. Two workspaces that
 * differ only by the flag, same calls, real services and database.
 */
describe('wmsEnabled gates (real services, locations OFF vs ON)', () => {
  let app: INestApplication
  type Ws = { tenantId: string; warehouseId: string; defaultLocId: string; receivingLocId: string }
  let off: Ws
  let on: Ws
  let seq = 0

  async function workspace(key: 'off' | 'on'): Promise<Ws> {
    const tenantId = (
      await prisma.tenant.create({ data: { name: `WG ${key} ${stamp}`, slug: `wg-${key}-${stamp}` } })
    ).id
    await prisma.tenantInventorySettings.create({
      data: { tenantId, wmsEnabled: key === 'on', wmsPackVerify: true, reservationMode: 'SHELF' },
    })
    const warehouseId = (
      await prisma.warehouse.create({
        data: { tenantId, name: `Entrepôt ${key}`, code: `WG-${key}-${stamp}`, isDefault: true },
      })
    ).id
    const locations = app.get(WmsLocationService)
    await locations.seedWarehouse(tenantId, warehouseId)
    return {
      tenantId,
      warehouseId,
      defaultLocId: await locations.defaultLocationId(tenantId, warehouseId),
      receivingLocId: await locations.receivingLocationId(tenantId, warehouseId),
    }
  }

  async function variant(ws: Ws) {
    seq += 1
    const product = await prisma.product.create({ data: { tenantId: ws.tenantId, title: `Article ${seq}` } })
    return (
      await prisma.variant.create({
        data: {
          tenantId: ws.tenantId,
          productId: product.id,
          title: 'Default',
          sku: `WG-${seq}-${stamp}`,
          barcode: `WG${seq}${stamp}`,
        },
      })
    ).id
  }

  async function onHandAt(variantId: string, locationId: string) {
    const lvl = await prisma.inventoryLevel.findFirst({ where: { variantId, locationId } })
    return lvl?.onHand ?? 0
  }

  async function confirmedOrder(ws: Ws, variantId: string) {
    seq += 1
    const o = await prisma.order.create({
      data: {
        tenantId: ws.tenantId,
        warehouseId: ws.warehouseId,
        source: 'manual',
        externalId: `wg-${seq}-${stamp}`,
        externalNumber: `#WG${seq}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 17,
        shippingFee: 7,
        isCod: true,
        customerName: 'Client WG',
        customerPhone: '+21690111333',
        shippingCity: 'Tunis',
        shippingAddress: '1 rue WG',
        shippingGov: 'Tunis',
        lines: [{ title: 'Article', quantity: 1, unitPrice: 10, variantId }],
      },
    })
    await app.get(OrderTransitionService).transition(o.id, OrderStatus.CONFIRMED, {
      tenantId: ws.tenantId,
      source: 'system',
    })
    expect((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe(OrderStatus.CONFIRMED)
    return o.id
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()
    off = await workspace('off')
    on = await workspace('on')
  })

  afterAll(async () => {
    const tenantIds = [off?.tenantId, on?.tenantId].filter(Boolean) as string[]
    const where = { tenantId: { in: tenantIds } }
    await prisma.pickTask.deleteMany({ where })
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
    await prisma.tenantInventorySettings.deleteMany({ where })
    await prisma.tenant.deleteMany({ where: { id: { in: tenantIds } } })
    await app.close()
    await prisma.$disconnect()
  })

  it('RECEIVE: OFF lands on STOCK-GENERAL with no put-away task; ON lands on RECV-IN and opens a put-away task', async () => {
    const stock = app.get(StockService)
    const vOff = await variant(off)
    await stock.receive({ tenantId: off.tenantId, lines: [{ variantId: vOff, qty: 5 }], reason: 'Réception' })
    expect(await onHandAt(vOff, off.defaultLocId)).toBe(5)
    expect(await onHandAt(vOff, off.receivingLocId)).toBe(0)
    expect(await prisma.putawayTask.count({ where: { tenantId: off.tenantId } })).toBe(0)

    const vOn = await variant(on)
    await stock.receive({ tenantId: on.tenantId, lines: [{ variantId: vOn, qty: 5 }], reason: 'Réception' })
    expect(await onHandAt(vOn, on.receivingLocId)).toBe(5)
    expect(await onHandAt(vOn, on.defaultLocId)).toBe(0)
    expect(await prisma.putawayTask.count({ where: { tenantId: on.tenantId } })).toBeGreaterThan(0)
  })

  it('PICK hook « Envoyer en préparation »: OFF and ON both create pick tasks; OFF picks from STOCK-GENERAL', async () => {
    const stock = app.get(StockService)
    const pick = app.get(WmsPickService)

    const vOff = await variant(off)
    await stock.applyOnHandDelta({ tenantId: off.tenantId, variantId: vOff, delta: 3, reason: 'seed', type: 'ADJUST' })
    const oOff = await confirmedOrder(off, vOff)
    const rOff = await pick.createPickTasksForOrders(off.tenantId, [oOff])
    expect(rOff.skipped).toBe(false)
    const taskOff = await prisma.pickTask.findFirstOrThrow({
      where: { tenantId: off.tenantId, orderId: oOff },
      include: { lines: true },
    })
    expect(taskOff.lines.every((l) => l.locationId === off.defaultLocId)).toBe(true)

    const vOn = await variant(on)
    await stock.applyOnHandDelta({ tenantId: on.tenantId, variantId: vOn, delta: 3, reason: 'seed', type: 'ADJUST' })
    const oOn = await confirmedOrder(on, vOn)
    const rOn = await pick.createPickTasksForOrders(on.tenantId, [oOn])
    expect(rOn.skipped).toBe(false)
    expect(await prisma.pickTask.count({ where: { tenantId: on.tenantId, orderId: oOn } })).toBeGreaterThan(0)
  })

  it('PACK check: required (when the option is on) with locations OFF as well as ON', async () => {
    const pack = app.get(WmsPackService)
    await expect(pack.assertPackAllowed(off.tenantId, 'no-such-order')).rejects.toBeInstanceOf(BadRequestException)
    await expect(pack.assertPackAllowed(on.tenantId, 'no-such-order')).rejects.toBeInstanceOf(BadRequestException)
  })

  it('PACK station: opens a pack-check session with locations OFF', async () => {
    const pack = app.get(WmsPackService)
    const v = await variant(off)
    await app.get(StockService).applyOnHandDelta({ tenantId: off.tenantId, variantId: v, delta: 2, reason: 'seed', type: 'ADJUST' })
    const orderId = await confirmedOrder(off, v)
    const session = await pack.startOrGet(off.tenantId, orderId)
    expect(session).toMatchObject({ orderId })
  })
})
