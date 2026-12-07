// Auto release is kept behind FEATURE_WAREHOUSE_AUTO_RELEASE (off in prod): these specs cover it.
process.env.FEATURE_WAREHOUSE_AUTO_RELEASE = 'true'

import { OrderStatus, WarehouseReleaseMode } from '@prisma/client'

import { WarehouseReleaseService } from './warehouse-release.service'

describe('WarehouseReleaseService', () => {
  function makeSvc(opts?: {
    mode?: WarehouseReleaseMode
    times?: string[]
    orders?: Array<{
      id: string
      status: OrderStatus
      releasedToWarehouseAt: Date | null
      deliveryNotBefore?: Date | null
      scheduleReleasedAt?: Date | null
    }>
  }) {
    const mode = opts?.mode ?? WarehouseReleaseMode.AUTO_ON_CONFIRM
    const times = opts?.times ?? ['10:00']
    const orders = opts?.orders ?? [
      { id: 'o1', status: OrderStatus.CONFIRMED, releasedToWarehouseAt: null },
    ]
    const enqueue = jest.fn(async () => ({
      jobId: 'job1',
      total: 1,
      status: 'PENDING' as const,
    }))
    const prisma = {
      order: {
        findMany: jest.fn(async ({ where }: { where?: { deliveryNotBefore?: unknown } } = {}) =>
          orders
            .filter((o) => !where?.deliveryNotBefore || (o.deliveryNotBefore != null && o.scheduleReleasedAt == null))
            .map((o) => ({ id: o.id })),
        ),
        findFirst: jest.fn(async ({ where }: { where: { id: string } }) =>
          orders.find((o) => o.id === where.id) ?? null,
        ),
      },
      tenantInventorySettings: {
        findMany: jest.fn(async () =>
          mode === WarehouseReleaseMode.BATCH_SCHEDULE
            ? [{ tenantId: 't1', warehouseReleaseTimes: times }]
            : [],
        ),
      },
    }
    const inventorySettings = {
      getSettings: jest.fn(async () => ({ warehouseReleaseMode: mode, warehouseReleaseTimes: times })),
    }
    const prepareQueue = { enqueue }
    const svc = new WarehouseReleaseService(
      prisma as never,
      inventorySettings as never,
      prepareQueue as never,
    )
    return { svc, enqueue, prisma, inventorySettings }
  }

  it('listUnreleasedIds filters releasedToWarehouseAt null', async () => {
    const { svc, prisma } = makeSvc()
    const ids = await svc.listUnreleasedIds('t1')
    expect(ids).toEqual(['o1'])
    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 't1',
          releasedToWarehouseAt: null,
        }),
      }),
    )
  })

  it('ignores AUTO_ON_CONFIRM and batch slots when the feature flag is off', async () => {
    const prev = process.env.FEATURE_WAREHOUSE_AUTO_RELEASE
    process.env.FEATURE_WAREHOUSE_AUTO_RELEASE = 'false'
    try {
      const { svc, enqueue } = makeSvc({ mode: WarehouseReleaseMode.AUTO_ON_CONFIRM })
      svc.enqueueAfterConfirm('t1', 'o1', 'u1')
      await svc.runBatchPass()
      await new Promise((r) => setTimeout(r, 20))
      expect(enqueue).not.toHaveBeenCalled()
    } finally {
      process.env.FEATURE_WAREHOUSE_AUTO_RELEASE = prev
    }
  })

  it('maybeAutoRelease no-ops when mode is MANUAL', async () => {
    const { svc, enqueue } = makeSvc({ mode: WarehouseReleaseMode.MANUAL })
    svc.enqueueAfterConfirm('t1', 'o1', 'u1')
    await new Promise((r) => setTimeout(r, 20))
    expect(enqueue).not.toHaveBeenCalled()
  })

  it('AUTO_ON_CONFIRM enqueues prepare job for confirmed unreleased order', async () => {
    const { svc, enqueue } = makeSvc({ mode: WarehouseReleaseMode.AUTO_ON_CONFIRM })
    svc.enqueueAfterConfirm('t1', 'o1', 'u1')
    await new Promise((r) => setTimeout(r, 30))
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 't1',
        orderIds: ['o1'],
        actorUserId: 'u1',
        source: 'auto',
      }),
    )
  })

  it('never releases an order scheduled for a later delivery (« livrer plus tard ») before its release job', async () => {
    const { svc, enqueue } = makeSvc({
      mode: WarehouseReleaseMode.AUTO_ON_CONFIRM,
      orders: [
        {
          id: 'o1',
          status: OrderStatus.CONFIRMED,
          releasedToWarehouseAt: null,
          deliveryNotBefore: new Date('2026-12-14T00:00:00Z'),
          scheduleReleasedAt: null,
        },
      ],
    })
    svc.enqueueAfterConfirm('t1', 'o1', 'u1')
    await new Promise((r) => setTimeout(r, 30))
    expect(enqueue).not.toHaveBeenCalled()
    await svc.releaseOrders('t1', ['o1'], { actorUserId: 'u1', source: 'manual' })
    expect(enqueue).not.toHaveBeenCalled()
  })

  it('batch pass enqueues when Tunis HH:mm matches a slot', async () => {
    const now = new Date()
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Tunis',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now)
    const hh = parts.find((p) => p.type === 'hour')?.value ?? '00'
    const mm = parts.find((p) => p.type === 'minute')?.value ?? '00'
    const slot = `${hh}:${mm}`
    const { svc, enqueue } = makeSvc({
      mode: WarehouseReleaseMode.BATCH_SCHEDULE,
      times: [slot],
    })
    await svc.runBatchPass()
    expect(enqueue).toHaveBeenCalled()
  })
})
