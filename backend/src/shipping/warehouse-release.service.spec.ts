import { OrderStatus, WarehouseReleaseMode } from '@prisma/client'

import { WarehouseReleaseService } from './warehouse-release.service'

describe('WarehouseReleaseService', () => {
  function makeSvc(opts?: {
    mode?: WarehouseReleaseMode
    times?: string[]
    orders?: Array<{ id: string; status: OrderStatus; releasedToWarehouseAt: Date | null }>
  }) {
    const mode = opts?.mode ?? WarehouseReleaseMode.AUTO_ON_CONFIRM
    const times = opts?.times ?? ['10:00']
    const orders = opts?.orders ?? [
      { id: 'o1', status: OrderStatus.CONFIRMED, releasedToWarehouseAt: null },
    ]
    const releaseOrders = jest.fn(async () => ({
      ok: [{ orderId: 'o1' }],
      failed: [],
      total: 1,
      done: 1,
      targetStatus: 'CONFIRMED',
    }))
    const prisma = {
      order: {
        findMany: jest.fn(async () => orders.map((o) => ({ id: o.id }))),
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
    const shipments = { sendToPreparation: releaseOrders }
    const svc = new WarehouseReleaseService(
      prisma as never,
      inventorySettings as never,
      shipments as never,
    )
    return { svc, releaseOrders, prisma, inventorySettings }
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

  it('maybeAutoRelease no-ops when mode is MANUAL', async () => {
    const { svc, releaseOrders } = makeSvc({ mode: WarehouseReleaseMode.MANUAL })
    svc.enqueueAfterConfirm('t1', 'o1', 'u1')
    await new Promise((r) => setTimeout(r, 20))
    expect(releaseOrders).not.toHaveBeenCalled()
  })

  it('AUTO_ON_CONFIRM enqueues release for confirmed unreleased order', async () => {
    const { svc, releaseOrders } = makeSvc({ mode: WarehouseReleaseMode.AUTO_ON_CONFIRM })
    svc.enqueueAfterConfirm('t1', 'o1', 'u1')
    await new Promise((r) => setTimeout(r, 30))
    expect(releaseOrders).toHaveBeenCalledWith(
      't1',
      ['o1'],
      expect.objectContaining({ actorUserId: 'u1' }),
    )
  })

  it('batch pass releases when Tunis HH:mm matches a slot', async () => {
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
    const { svc, releaseOrders } = makeSvc({
      mode: WarehouseReleaseMode.BATCH_SCHEDULE,
      times: [slot],
    })
    await svc.runBatchPass()
    expect(releaseOrders).toHaveBeenCalled()
  })
})
