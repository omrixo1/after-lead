import { PrismaClient, ShipmentPrepareItemStatus, ShipmentPrepareJobStatus } from '@prisma/client'

import { ShipmentPrepareQueueService } from './shipment-prepare-queue.service'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const N = 2_000

describe('ShipmentPrepareQueue (2 000 orders, mocked carriers)', () => {
  let tenantId = ''
  let warehouseId = ''
  let queue: ShipmentPrepareQueueService
  let sendCalls = 0
  const processedIds = new Set<string>()

  beforeAll(async () => {
    const tenant = await prisma.tenant.create({
      data: { name: `PrepareQ ${stamp}`, slug: `prep-q-${stamp}` },
    })
    tenantId = tenant.id
    const warehouse = await prisma.warehouse.create({
      data: { tenantId, name: 'Principal', code: 'MAIN', kind: 'INTERNAL', isDefault: true },
    })
    warehouseId = warehouse.id
    await prisma.tenantCompany
      .create({
        data: {
          tenantId,
          tradeName: 'Demo Co',
          phone: '70123456',
          address: '1 rue Test',
          governorate: 'Tunis',
          city: 'Tunis',
        },
      })
      .catch(() => undefined)

    // Bulk insert CONFIRMED orders
    const now = new Date()
    for (let i = 0; i < N; i += 500) {
      const chunk = Array.from({ length: Math.min(500, N - i) }, (_, j) => {
        const n = i + j
        return {
          id: `o-${stamp}-${n}`,
          tenantId,
          status: 'CONFIRMED' as const,
          source: 'manual',
          total: 50,
          shippingFee: 7,
          isCod: true,
          externalNumber: `PQ-${n}`,
          customerName: `Client ${n}`,
          customerPhone: `98${String(100000 + (n % 899999)).slice(0, 6)}`,
          shippingGov: 'Tunis',
          shippingCity: 'La Marsa',
          shippingAddress: 'Centre',
          warehouseId,
          confirmedAt: now,
          lines: [{ title: 'Item', quantity: 1, unitPrice: 50 }],
        }
      })
      await prisma.order.createMany({ data: chunk as never })
    }

    const shipments = {
      checkPreparePrerequisites: async () => ({ ok: true, blockers: [] }),
      sendToPreparation: async (_tenant: string, orderIds: string[]) => {
        sendCalls += 1
        // Simulate Intigo/Shipper success for every claimed id (mocked carriers).
        for (const id of orderIds) processedIds.add(id)
        return {
          ok: orderIds.map((orderId) => ({
            orderId,
            trackingNumber: `TRK-${orderId.slice(-8)}`,
            externalNumber: null,
          })),
          failed: [],
          total: orderIds.length,
          done: orderIds.length,
          targetStatus: 'PACKING' as const,
        }
      },
    }

    queue = new ShipmentPrepareQueueService(prisma as never, shipments as never)
  })

  afterEach(() => {
    // enqueue() schedules a 50 ms kick on this instance. If the next test starts
    // before it fires, that kick can drain another instance's job with this mock.
    queue.onModuleDestroy()
  })

  afterAll(async () => {
    const extra = await prisma.tenant.findMany({
      where: {
        OR: [{ slug: { startsWith: `prep-q-other-${stamp}` } }, { slug: { startsWith: `prep-q-mine-${stamp}` } }],
      },
      select: { id: true },
    })
    for (const row of extra) {
      await prisma.shipmentPrepareJobItem.deleteMany({ where: { tenantId: row.id } }).catch(() => undefined)
      await prisma.shipmentPrepareJob.deleteMany({ where: { tenantId: row.id } }).catch(() => undefined)
      await prisma.order.deleteMany({ where: { tenantId: row.id } })
      await prisma.warehouse.deleteMany({ where: { tenantId: row.id } })
      await prisma.tenant.delete({ where: { id: row.id } }).catch(() => undefined)
    }
    await prisma.shipmentPrepareJobItem.deleteMany({ where: { tenantId } }).catch(() => undefined)
    await prisma.shipmentPrepareJob.deleteMany({ where: { tenantId } }).catch(() => undefined)
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.tenantCompany.deleteMany({ where: { tenantId } }).catch(() => undefined)
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.tenant.delete({ where: { id: tenantId } }).catch(() => undefined)
    await prisma.$disconnect()
  })

  it('enqueues 2000, drains in chunks, completes with per-order results', async () => {
    const ids = Array.from({ length: N }, (_, i) => `o-${stamp}-${i}`)
    const t0 = Date.now()
    const enqueued = await queue.enqueue({
      tenantId,
      orderIds: ids,
      actorUserId: 'system',
      source: 'manual',
      warehouseId,
    })
    const enqueueMs = Date.now() - t0
    expect(enqueued.jobId).toBeTruthy()
    expect(enqueued.total).toBe(N)
    // Enqueue must stay well under any HTTP gateway timeout.
    expect(enqueueMs).toBeLessThan(30_000)

    await queue.processUntilIdle(enqueued.jobId, 400)

    const job = await prisma.shipmentPrepareJob.findUniqueOrThrow({ where: { id: enqueued.jobId } })
    expect(job.status).toBe(ShipmentPrepareJobStatus.COMPLETED)
    expect(job.okCount).toBe(N)
    expect(job.failCount).toBe(0)
    expect(job.done).toBe(N)

    const succeeded = await prisma.shipmentPrepareJobItem.count({
      where: { jobId: enqueued.jobId, status: ShipmentPrepareItemStatus.SUCCEEDED },
    })
    expect(succeeded).toBe(N)
    expect(processedIds.size).toBe(N)
    // Worker used chunked sendToPreparation (not one giant sync HTTP).
    expect(sendCalls).toBeGreaterThan(1)
    expect(sendCalls).toBeLessThanOrEqual(Math.ceil(N / 25) + 5)
  })

  it('two parallel drains never claim the same item twice', async () => {
    const a = await prisma.order.create({
      data: {
        tenantId,
        status: 'CONFIRMED',
        source: 'manual',
        total: 10,
        shippingFee: 7,
        isCod: true,
        externalNumber: `PAR-A-${stamp}`,
        customerName: 'A',
        customerPhone: '98111111',
        shippingGov: 'Tunis',
        shippingCity: 'La Marsa',
        shippingAddress: 'A',
        warehouseId,
        lines: [],
      },
    })
    const b = await prisma.order.create({
      data: {
        tenantId,
        status: 'CONFIRMED',
        source: 'manual',
        total: 10,
        shippingFee: 7,
        isCod: true,
        externalNumber: `PAR-B-${stamp}`,
        customerName: 'B',
        customerPhone: '98222222',
        shippingGov: 'Tunis',
        shippingCity: 'La Marsa',
        shippingAddress: 'B',
        warehouseId,
        lines: [],
      },
    })
    const seen: string[] = []
    const shipments = {
      checkPreparePrerequisites: async () => ({ ok: true, blockers: [] }),
      sendToPreparation: async (_t: string, orderIds: string[]) => {
        seen.push(...orderIds)
        await new Promise((r) => setTimeout(r, 30))
        return {
          ok: orderIds.map((orderId) => ({ orderId, trackingNumber: 'X', externalNumber: null })),
          failed: [],
          total: orderIds.length,
          done: orderIds.length,
          targetStatus: 'PACKING' as const,
        }
      },
    }
    const q1 = new ShipmentPrepareQueueService(prisma as never, shipments as never)
    const q2 = new ShipmentPrepareQueueService(prisma as never, shipments as never)
    const job = await q1.enqueue({
      tenantId,
      orderIds: [a.id, b.id],
      actorUserId: 'system',
      source: 'manual',
    })
    await Promise.all([q1.drain(4, [tenantId]), q2.drain(4, [tenantId])])
    await q1.processUntilIdle(job.jobId, 40)
    expect(new Set(seen).size).toBe(seen.length)
    expect(seen.sort()).toEqual([a.id, b.id].sort())
  })

  it('processUntilIdle never claims another tenant\'s pending items', async () => {
    // Dedicated tenants: the suite queue's delayed kick only drains `tenantId`,
    // so an in-flight kick from the previous test cannot steal these jobs.
    const mineTenant = await prisma.tenant.create({
      data: { name: `PrepareQ mine ${stamp}`, slug: `prep-q-mine-${stamp}` },
    })
    const other = await prisma.tenant.create({
      data: { name: `PrepareQ other ${stamp}`, slug: `prep-q-other-${stamp}` },
    })
    const mineWh = await prisma.warehouse.create({
      data: { tenantId: mineTenant.id, name: 'Mine', code: 'MIN', kind: 'INTERNAL', isDefault: true },
    })
    const otherWh = await prisma.warehouse.create({
      data: { tenantId: other.id, name: 'Autre', code: 'OTH', kind: 'INTERNAL', isDefault: true },
    })
    const mine = await prisma.order.create({
      data: {
        tenantId: mineTenant.id,
        status: 'CONFIRMED',
        source: 'manual',
        total: 10,
        shippingFee: 7,
        isCod: true,
        externalNumber: `ISO-${stamp}`,
        customerName: 'I',
        customerPhone: '98444444',
        shippingGov: 'Tunis',
        shippingCity: 'La Marsa',
        shippingAddress: 'I',
        warehouseId: mineWh.id,
        lines: [],
      },
    })
    const otherOrder = await prisma.order.create({
      data: {
        tenantId: other.id,
        status: 'CONFIRMED',
        source: 'manual',
        total: 10,
        shippingFee: 7,
        isCod: true,
        externalNumber: `OTH-${stamp}`,
        customerName: 'O',
        customerPhone: '98333333',
        shippingGov: 'Tunis',
        shippingCity: 'La Marsa',
        shippingAddress: 'O',
        warehouseId: otherWh.id,
        lines: [],
      },
    })
    const seenA: string[] = []
    const seenB: string[] = []
    const mock = (seen: string[]) => ({
      checkPreparePrerequisites: async () => ({ ok: true, blockers: [] }),
      sendToPreparation: async (_t: string, orderIds: string[]) => {
        seen.push(...orderIds)
        return {
          ok: orderIds.map((orderId) => ({ orderId, trackingNumber: 'X', externalNumber: null })),
          failed: [],
          total: orderIds.length,
          done: orderIds.length,
          targetStatus: 'PACKING' as const,
        }
      },
    })
    const qa = new ShipmentPrepareQueueService(prisma as never, mock(seenA) as never)
    const qb = new ShipmentPrepareQueueService(prisma as never, mock(seenB) as never)
    const jobA = await qa.enqueue({
      tenantId: mineTenant.id,
      orderIds: [mine.id],
      actorUserId: 'system',
      source: 'manual',
    })
    const jobB = await qb.enqueue({
      tenantId: other.id,
      orderIds: [otherOrder.id],
      actorUserId: 'system',
      source: 'manual',
    })
    await Promise.all([qa.processUntilIdle(jobA.jobId, 200), qb.processUntilIdle(jobB.jobId, 200)])
    qa.onModuleDestroy()
    qb.onModuleDestroy()
    expect(seenA).toEqual([mine.id])
    expect(seenB).toEqual([otherOrder.id])
    for (const id of [mineTenant.id, other.id]) {
      await prisma.shipmentPrepareJobItem.deleteMany({ where: { tenantId: id } }).catch(() => undefined)
      await prisma.shipmentPrepareJob.deleteMany({ where: { tenantId: id } }).catch(() => undefined)
      await prisma.order.deleteMany({ where: { tenantId: id } })
      await prisma.warehouse.deleteMany({ where: { tenantId: id } })
      await prisma.tenant.delete({ where: { id } }).catch(() => undefined)
    }
  })
})
