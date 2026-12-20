import { OrderStatus } from '@prisma/client'

import { orderSeriesBucket } from './order-series-bucket'

describe('orderSeriesBucket', () => {
  it('keeps Attente stock separate from En attente', () => {
    expect(orderSeriesBucket({ status: OrderStatus.PENDING, confirmedAt: null })).toBe('pending')
    expect(orderSeriesBucket({ status: OrderStatus.AWAITING_STOCK, confirmedAt: null })).toBe('awaitingStock')
    expect(orderSeriesBucket({ status: OrderStatus.AWAITING_STOCK, confirmedAt: new Date() })).toBe('awaitingStock')
  })

  it('still counts confirmed and delivered on their own series', () => {
    expect(orderSeriesBucket({ status: OrderStatus.CONFIRMED, confirmedAt: new Date() })).toBe('confirmed')
    expect(orderSeriesBucket({ status: OrderStatus.DELIVERED, confirmedAt: new Date() })).toBe('delivered')
  })
})
