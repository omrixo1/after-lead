import { OrderStatus, PickTaskStatus } from '@prisma/client'

import { OrderChangeHooks, type OrderChange } from '../orders/order-change-hooks.service'
import { findPackingWithoutPickTask } from './wms-pick-backfill'
import { WmsPickService } from './wms-pick.service'

function change(partial: Partial<OrderChange>): OrderChange {
  return {
    tenantId: 't1',
    orderId: 'o1',
    fromStatus: OrderStatus.CONFIRMED,
    toStatus: OrderStatus.PACKING,
    fromStageId: null,
    toStageId: null,
    actorUserId: 'u1',
    ...partial,
  }
}

describe('Pick task for every order entering PACKING', () => {
  afterEach(() => jest.useRealTimers())

  function makeSvc() {
    const hooks = new OrderChangeHooks()
    const svc = new WmsPickService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      undefined,
      hooks,
    )
    svc.onModuleInit()
    const create = jest
      .spyOn(svc, 'createPickTasksForOrders')
      .mockResolvedValue({ skipped: false, tasks: [] } as never)
    return { hooks, create }
  }

  it('status menu / drawer / repair → tasks created in one batch per tenant', async () => {
    jest.useFakeTimers()
    const { hooks, create } = makeSvc()
    hooks.emit(change({ orderId: 'a', source: 'manual' }))
    hooks.emit(change({ orderId: 'b', source: 'bulk' }))
    hooks.emit(change({ orderId: 'c', tenantId: 't2', source: 'manual' }))
    await Promise.resolve()
    expect(create).not.toHaveBeenCalled()
    await jest.advanceTimersByTimeAsync(400)
    expect(create).toHaveBeenCalledTimes(2)
    expect(create).toHaveBeenCalledWith('t1', ['a', 'b'], { actorUserId: 'u1' })
    expect(create).toHaveBeenCalledWith('t2', ['c'], { actorUserId: 'u1' })
  })

  it('Envoyer en préparation (source shipping) and other statuses are left to their own path', async () => {
    jest.useFakeTimers()
    const { hooks, create } = makeSvc()
    hooks.emit(change({ orderId: 'a', source: 'shipping' }))
    hooks.emit(change({ orderId: 'b', toStatus: OrderStatus.READY_TO_SHIP, source: 'manual' }))
    await jest.advanceTimersByTimeAsync(400)
    expect(create).not.toHaveBeenCalled()
  })

  it('a failed batch is logged, the next one still runs', async () => {
    jest.useFakeTimers()
    const { hooks, create } = makeSvc()
    create.mockRejectedValueOnce(new Error('boom'))
    hooks.emit(change({ orderId: 'a', source: 'manual' }))
    await jest.advanceTimersByTimeAsync(400)
    hooks.emit(change({ orderId: 'b', source: 'manual' }))
    await jest.advanceTimersByTimeAsync(400)
    expect(create).toHaveBeenCalledTimes(2)
    expect(create).toHaveBeenLastCalledWith('t1', ['b'], { actorUserId: 'u1' })
  })
})

describe('findPackingWithoutPickTask (backfill report)', () => {
  it('PACKING orders of WMS tenants without a non-cancelled task', async () => {
    const prisma = {
      tenantInventorySettings: { findMany: jest.fn(async () => [{ tenantId: 't1' }]) },
      order: {
        findMany: jest.fn(async () => [
          { id: 'o1', tenantId: 't1', externalNumber: '#1049', warehouseId: 'wh', updatedAt: new Date() },
          { id: 'o2', tenantId: 't1', externalNumber: '#1050', warehouseId: 'wh', updatedAt: new Date() },
          { id: 'o3', tenantId: 't1', externalNumber: '#1051', warehouseId: 'wh', updatedAt: new Date() },
        ]),
      },
      pickTask: { findMany: jest.fn(async () => [{ orderId: 'o2' }]) },
      wmsPrepackAllocation: { findMany: jest.fn(async () => [{ orderId: 'o3' }]) },
    }
    const rows = await findPackingWithoutPickTask(prisma as never, 't1')
    // #1051 takes a ready parcel: it needs no pick task.
    expect(rows.map((r) => r.externalNumber)).toEqual(['#1049'])
    expect(prisma.tenantInventorySettings.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { wmsEnabled: true, tenantId: 't1' } }),
    )
    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: OrderStatus.PACKING, cancelled: false }),
      }),
    )
    expect(prisma.pickTask.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: { not: PickTaskStatus.CANCELLED } }),
      }),
    )
  })

  it('no WMS tenant → no order query', async () => {
    const prisma = {
      tenantInventorySettings: { findMany: jest.fn(async () => []) },
      order: { findMany: jest.fn() },
      pickTask: { findMany: jest.fn() },
    }
    expect(await findPackingWithoutPickTask(prisma as never)).toEqual([])
    expect(prisma.order.findMany).not.toHaveBeenCalled()
  })
})
