import { BadRequestException } from '@nestjs/common'
import { OrderStatus, Prisma } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { OrdersService } from './orders.service'

function makeSvc(transition: jest.Mock) {
  const prisma = { order: { findFirstOrThrow: jest.fn() } }
  const stock = { getSettings: jest.fn(async () => ({ stockSourceMode: 'LOCAL', allowConfirmUnmapped: false })) }
  const svc = new OrdersService(prisma as never, { transition } as never, stock as never, {} as never)
  return { svc, prisma, stock }
}

describe('OrdersService.bulkUpdateStatus', () => {
  it('transitions every order with one settings load and no per-order reload', async () => {
    const transition = jest.fn(async (id: string, to: OrderStatus) => ({
      orderId: id,
      fromStatus: OrderStatus.CONFIRMED,
      toStatus: to,
      appliedStatus: to,
    }))
    const { svc, prisma, stock } = makeSvc(transition)
    const res = await svc.bulkUpdateStatus({
      tenantId: 't1',
      ids: ['a', 'b', 'a', 'c'],
      toStatus: OrderStatus.STORE_PICKUP,
      actorUserId: 'u1',
    })
    expect(res.ok).toBe(3)
    expect(res.failed).toBe(0)
    expect(res.results.map((r) => r.id)).toEqual(['a', 'b', 'c'])
    expect(stock.getSettings).toHaveBeenCalledTimes(1)
    expect(prisma.order.findFirstOrThrow).not.toHaveBeenCalled()
    expect(transition).toHaveBeenCalledWith(
      'b',
      OrderStatus.STORE_PICKUP,
      expect.objectContaining({ tenantId: 't1', source: 'bulk', stockSettings: expect.any(Object) }),
    )
  })

  it('retries lock conflicts once and reports real failures with their message code', async () => {
    let conflicted = false
    const transition = jest.fn(async (id: string, to: OrderStatus) => {
      if (id === 'locked' && !conflicted) {
        conflicted = true
        throw new Prisma.PrismaClientKnownRequestError('deadlock', { code: 'P2034', clientVersion: 'test' })
      }
      if (id === 'bad') throw new BadRequestException(apiMessage('common.invalid', { field: 'status' }))
      return { orderId: id, fromStatus: OrderStatus.CONFIRMED, toStatus: to, appliedStatus: to }
    })
    const { svc } = makeSvc(transition)
    const res = await svc.bulkUpdateStatus({
      tenantId: 't1',
      ids: ['ok', 'locked', 'bad'],
      toStatus: OrderStatus.STORE_PICKUP,
      actorUserId: 'u1',
    })
    expect(res.ok).toBe(2)
    expect(res.failed).toBe(1)
    const bad = res.results.find((r) => r.id === 'bad')
    expect(bad).toMatchObject({ ok: false, reasonCode: 'common.invalid' })
    expect(transition.mock.calls.filter(([id]) => id === 'locked')).toHaveLength(2)
    expect(transition.mock.calls.filter(([id]) => id === 'bad')).toHaveLength(1)
  })

  it('rejects an empty or oversized batch', async () => {
    const { svc } = makeSvc(jest.fn())
    await expect(
      svc.bulkUpdateStatus({ tenantId: 't1', ids: [], toStatus: OrderStatus.CONFIRMED, actorUserId: 'u1' }),
    ).rejects.toBeInstanceOf(BadRequestException)
    await expect(
      svc.bulkUpdateStatus({
        tenantId: 't1',
        ids: Array.from({ length: 201 }, (_, i) => `o${i}`),
        toStatus: OrderStatus.CONFIRMED,
        actorUserId: 'u1',
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })
})
