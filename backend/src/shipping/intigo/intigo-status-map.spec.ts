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
    expect(mapIntigoStatus(6001)?.status).toBe(OrderStatus.RETURN_IN_TRANSIT)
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

  it('maps pickup steps 1001–1008 to AT_FULFILLMENT', () => {
    for (let code = 1001; code <= 1008; code += 1) {
      expect(mapIntigoStatus(code)?.status).toBe(OrderStatus.AT_FULFILLMENT)
    }
  })

  it('maps 1101–1102 and 9000–9004 to CANCELLED', () => {
    expect(mapIntigoStatus(1100)?.status).toBe(OrderStatus.CANCELLED)
    expect(mapIntigoStatus(1101)?.status).toBe(OrderStatus.CANCELLED)
    expect(mapIntigoStatus(1102)?.status).toBe(OrderStatus.CANCELLED)
    for (let code = 9000; code <= 9004; code += 1) {
      expect(mapIntigoStatus(code)?.status).toBe(OrderStatus.CANCELLED)
    }
  })

  it('maps 2100 Vérification to SHIPPED, not delivery failed', () => {
    expect(mapIntigoStatus(2100)).toEqual({
      status: OrderStatus.SHIPPED,
      known: true,
      label: 'En vérification',
    })
    expect(mapIntigoStatus(2001)?.status).toBe(OrderStatus.DELIVERY_FAILED)
  })

  it('maps 3201 Transfert retour to RETURN_IN_TRANSIT', () => {
    expect(mapIntigoStatus(3201)).toMatchObject({
      status: OrderStatus.RETURN_IN_TRANSIT,
      known: true,
      label: 'Transfert retour',
    })
  })

  it('does not treat pickup steps or pickup cancellations as left-pickup', () => {
    expect(intigoLeftPickupPending(1000)).toBe(false)
    for (let code = 1001; code <= 1008; code += 1) {
      expect(intigoLeftPickupPending(code)).toBe(false)
    }
    expect(intigoLeftPickupPending(1100)).toBe(false)
    expect(intigoLeftPickupPending(1101)).toBe(false)
    expect(intigoLeftPickupPending(1102)).toBe(false)
    expect(intigoLeftPickupPending(2000)).toBe(true)
  })
})
