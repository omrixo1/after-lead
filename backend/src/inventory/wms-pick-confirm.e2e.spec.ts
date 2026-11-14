import { Test } from '@nestjs/testing'
import {
  InventoryMovementType,
  PickTaskStatus,
  PickWaveStatus,
  type Prisma,
  PrismaClient,
  StockLayerSourceType,
  WarehouseZoneType,
} from '@prisma/client'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { PrismaService } from '../prisma/prisma.service'
import { WmsPickService } from './wms-pick.service'

jest.setTimeout(90_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/** Counts the statements a transaction callback sends (model calls + raw SQL). */
function countingTx(tx: Prisma.TransactionClient, counter: { n: number }): Prisma.TransactionClient {
  return new Proxy(tx, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver) as unknown
      if (prop === '$queryRaw' || prop === '$executeRaw') {
        return (...args: unknown[]) => {
          counter.n += 1
          return (value as (...a: unknown[]) => unknown).apply(target, args)
        }
      }
      if (typeof prop === 'string' && !prop.startsWith('$') && value && typeof value === 'object') {
        return new Proxy(value, {
          get(delegate, method) {
            const fn = Reflect.get(delegate, method) as unknown
            if (typeof fn !== 'function') return fn
            return (...args: unknown[]) => {
              counter.n += 1
              return (fn as (...a: unknown[]) => unknown).apply(delegate, args)
            }
          },
        })
      }
      return value
    },
  })
}

describe('WMS pick confirm', () => {
  let close: () => Promise<void>
  let pick: WmsPickService
  let txStatements: number[] = []
  let tenantId = ''
  let warehouseId = ''
  let locationId = ''
  let variantId = ''
  let waveId = ''
  let taskId = ''
  let lineId = ''
  let otherTaskId = ''

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    const app = moduleRef.createNestApplication()
    await app.init()
    close = () => app.close()
    pick = app.get(WmsPickService)
    const svc = app.get(PrismaService)
    const original = svc.$transaction.bind(svc) as (...a: unknown[]) => Promise<unknown>
    jest.spyOn(svc, '$transaction').mockImplementation(((arg: unknown, opts?: unknown) => {
      if (typeof arg !== 'function') return original(arg, opts)
      const counter = { n: 0 }
      return original(async (tx: Prisma.TransactionClient) => {
        try {
          return await (arg as (t: Prisma.TransactionClient) => Promise<unknown>)(countingTx(tx, counter))
        } finally {
          txStatements.push(counter.n)
        }
      }, opts)
    }) as never)

    tenantId = (await prisma.tenant.create({ data: { name: `Pick ${stamp}`, slug: `pick-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({ data: { tenantId, wmsEnabled: true } })
    warehouseId = (await prisma.warehouse.create({ data: { tenantId, name: 'Pick WH', code: `PK-${stamp}` } })).id
    const zone = await prisma.warehouseZone.create({
      data: { tenantId, warehouseId, type: WarehouseZoneType.STORAGE, name: 'Stock' },
    })
    await prisma.warehouseZone.create({
      data: { tenantId, warehouseId, type: WarehouseZoneType.STAGING, name: 'Expédition' },
    })
    locationId = (
      await prisma.warehouseLocation.create({
        data: { tenantId, warehouseId, zoneId: zone.id, code: `A-01-${stamp}`, pickable: true },
      })
    ).id
    const product = await prisma.product.create({ data: { tenantId, title: `Pick ${stamp}` } })
    variantId = (await prisma.variant.create({ data: { tenantId, productId: product.id, title: 'U', sku: `PK-${stamp}` } })).id
    await prisma.inventoryLevel.create({ data: { variantId, warehouseId, locationId, onHand: 5 } })
    await prisma.stockLayer.createMany({
      data: [
        { qty: 2, at: '2026-10-01', cost: '3.500' },
        { qty: 3, at: '2026-10-10', cost: '4.000' },
      ].map((l) => ({
        tenantId,
        variantId,
        warehouseId,
        locationId,
        receivedAt: new Date(l.at),
        sourceType: StockLayerSourceType.RECEPTION,
        qtyReceived: l.qty,
        qtyRemaining: l.qty,
        unitCost: l.cost,
      })),
    })
    waveId = (
      await prisma.pickWave.create({
        data: { tenantId, warehouseId, code: `V-TEST-${Date.now().toString(36)}` },
      })
    ).id
    const task = await prisma.pickTask.create({
      data: {
        tenantId,
        warehouseId,
        waveId,
        lines: { create: [{ variantId, locationId, qtyExpected: 4 }] },
      },
      include: { lines: true },
    })
    taskId = task.id
    lineId = task.lines[0]!.id
    otherTaskId = (
      await prisma.pickTask.create({
        data: { tenantId, warehouseId, waveId, lines: { create: [{ variantId, locationId, qtyExpected: 1 }] } },
      })
    ).id
  })

  afterAll(async () => {
    await prisma.inventoryMovement.deleteMany({ where: { tenantId } })
    await prisma.stockLayer.deleteMany({ where: { tenantId } })
    await prisma.inventoryLevel.deleteMany({ where: { warehouseId } })
    await prisma.pickTask.deleteMany({ where: { tenantId } })
    await prisma.pickWave.deleteMany({ where: { tenantId } })
    await prisma.warehouseLocation.deleteMany({ where: { tenantId } })
    await prisma.warehouseZone.deleteMany({ where: { tenantId } })
    await prisma.variant.deleteMany({ where: { tenantId } })
    await prisma.product.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.tenant.deleteMany({ where: { id: tenantId } })
    await close()
    await prisma.$disconnect()
  })

  it('moves stock to staging across FIFO layers in ≤ 10 statements, then closes the task and the wave', async () => {
    txStatements = []
    const first = await pick.confirmLine(tenantId, { taskId, lineId, qty: 3 })
    expect(first.qtyPicked).toBe(3)
    expect((await prisma.pickTask.findUniqueOrThrow({ where: { id: taskId } })).status).toBe(PickTaskStatus.IN_PROGRESS)

    const staging = await prisma.warehouseLocation.findUniqueOrThrow({
      where: { warehouseId_code: { warehouseId, code: 'STAGING-OUT' } },
    })
    const levels = await prisma.inventoryLevel.findMany({ where: { variantId } })
    expect(levels.find((l) => l.locationId === locationId)?.onHand).toBe(2)
    expect(levels.find((l) => l.locationId === staging.id)?.onHand).toBe(3)

    const source = await prisma.stockLayer.findMany({
      where: { variantId, locationId },
      orderBy: { receivedAt: 'asc' },
    })
    expect(source.map((l) => l.qtyRemaining)).toEqual([0, 2])
    const moved = await prisma.stockLayer.findMany({
      where: { variantId, locationId: staging.id },
      orderBy: { receivedAt: 'asc' },
    })
    // Receipt dates and costs follow the stock (oldest first).
    expect(moved.map((l) => [l.qtyRemaining, l.receivedAt.toISOString().slice(0, 10), String(l.unitCost)])).toEqual([
      [2, '2026-10-01', '3.5'],
      [1, '2026-10-10', '4'],
    ])

    await expect(pick.confirmLine(tenantId, { taskId, lineId, qty: 2 })).rejects.toThrow()
    await pick.confirmLine(tenantId, { taskId, lineId, qty: 1 })
    const done = await prisma.pickTask.findUniqueOrThrow({ where: { id: taskId } })
    expect(done.status).toBe(PickTaskStatus.DONE)
    expect(done.completedAt).not.toBeNull()
    // Another task of the wave is still open.
    expect((await prisma.pickWave.findUniqueOrThrow({ where: { id: waveId } })).status).toBe(PickWaveStatus.OPEN)

    const movements = await prisma.inventoryMovement.findMany({ where: { tenantId, type: InventoryMovementType.PICK } })
    expect(movements.map((m) => m.qty).sort()).toEqual([1, 3])
    expect(movements.every((m) => m.locationFromId === locationId && m.locationToId === staging.id)).toBe(true)

    expect(txStatements.length).toBeGreaterThan(0)
    expect(Math.max(...txStatements)).toBeLessThanOrEqual(10)
  })

  it('closes the wave with its last task', async () => {
    const other = await prisma.pickTask.findUniqueOrThrow({ where: { id: otherTaskId }, include: { lines: true } })
    txStatements = []
    await pick.confirmLine(tenantId, { taskId: otherTaskId, lineId: other.lines[0]!.id, qty: 1 })
    const wave = await prisma.pickWave.findUniqueOrThrow({ where: { id: waveId } })
    expect(wave.status).toBe(PickWaveStatus.DONE)
    expect(wave.completedAt).not.toBeNull()
    expect(Math.max(...txStatements)).toBeLessThanOrEqual(10)
  })

  it('refuses to pick more than what is left', async () => {
    await expect(pick.confirmLine(tenantId, { taskId, lineId, qty: 1 })).rejects.toThrow()
  })
})
