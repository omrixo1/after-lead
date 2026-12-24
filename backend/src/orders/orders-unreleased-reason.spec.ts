import { OrderStatus } from '@prisma/client'

import { unreleasedReasonOf } from './orders.service'

describe('unreleasedReasonOf', () => {
  const confirmed = {
    status: OrderStatus.CONFIRMED,
    releasedToWarehouseAt: null,
    shippingGov: 'Tunis',
    shippingCity: 'Bab Bhar',
    shipmentLastError: null as string | null,
  }

  it('is null once the order is released or not yet confirmed', () => {
    expect(unreleasedReasonOf({ ...confirmed, releasedToWarehouseAt: new Date() }, { id: 'c1' })).toBeNull()
    expect(unreleasedReasonOf({ ...confirmed, status: OrderStatus.PENDING }, { id: 'c1' })).toBeNull()
  })

  it('reports address, stock, then carrier', () => {
    expect(unreleasedReasonOf({ ...confirmed, shippingCity: '' }, { id: 'c1' })).toBe('address')
    expect(unreleasedReasonOf({ ...confirmed, status: OrderStatus.AWAITING_STOCK }, { id: 'c1' })).toBe('stock')
    expect(unreleasedReasonOf({ ...confirmed, status: OrderStatus.AWAITING_PARCEL }, { id: 'c1' })).toBe('stock')
    expect(unreleasedReasonOf(confirmed, null)).toBe('carrier')
    expect(unreleasedReasonOf({ ...confirmed, shipmentLastError: 'Intigo timeout' }, { id: 'c1' })).toBe('carrier')
  })

  it('is null when a confirmed order can be sent (reason shown as the chip alone)', () => {
    expect(unreleasedReasonOf(confirmed, { id: 'c1' })).toBeNull()
  })
})
