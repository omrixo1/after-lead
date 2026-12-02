import { OrderStatus } from '@prisma/client'

import { intigoLeftPickupPending, mapIntigoStatus } from './intigo-status-map'

describe('mapIntigoStatus', () => {
  it('maps 6900 to RETURNED (Retour reçu)', () => {
    expect(mapIntigoStatus(6900)).toEqual({
      status: OrderStatus.RETURNED,
      known: true,
      label: 'Retour reçu',
    })
  })

  it('keeps 6000 as RETURN_IN_TRANSIT and does not swallow 6900 in a range', () => {
    expect(mapIntigoStatus(6000)?.status).toBe(OrderStatus.RETURN_IN_TRANSIT)
    expect(mapIntigoStatus(6500)?.status).toBe(OrderStatus.RETURN_IN_TRANSIT)
    expect(mapIntigoStatus(6900)?.status).toBe(OrderStatus.RETURNED)
    expect(mapIntigoStatus(6950)?.status).toBe(OrderStatus.RETURN_IN_TRANSIT)
  })

  it('maps known webhook event codes', () => {
    expect(mapIntigoStatus(1000)?.status).toBe(OrderStatus.AT_FULFILLMENT)
    expect(mapIntigoStatus(2000)?.status).toBe(OrderStatus.SHIPPED)
    expect(mapIntigoStatus(2004)?.status).toBe(OrderStatus.SHIPPED)
    expect(mapIntigoStatus(3100)?.status).toBe(OrderStatus.SHIPPED)
    expect(mapIntigoStatus(4000)?.status).toBe(OrderStatus.OUT_FOR_DELIVERY)
    expect(mapIntigoStatus(5000)?.status).toBe(OrderStatus.DELIVERED)
  })

  it('detects leave of pickup_pending (1000) for auto-Remis', () => {
    expect(intigoLeftPickupPending(1000)).toBe(false)
    expect(intigoLeftPickupPending(1100)).toBe(false)
    expect(intigoLeftPickupPending(2000)).toBe(true)
  })
})
