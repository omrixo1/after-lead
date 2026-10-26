import {
  canTransition,
  canFulfillmentTransition,
  allowedNextStatuses,
  orderStatusRank,
  FULFILLMENT_ONLY_TARGETS,
  ALLOWED_TRANSITIONS,
} from '../apps/core/order-status'
import { formatTnPhoneDisplay, normalizeTnPhone } from '../apps/core/normalized-order'
import { mapTnGovernorate, resolveShippingGov } from './tn-governorates'

describe('order transitions', () => {
  it('PENDING → CONFIRMED ok, PENDING → DELIVERED refused', () => {
    expect(canTransition('PENDING', 'CONFIRMED')).toBe(true)
    expect(canTransition('PENDING', 'DELIVERED')).toBe(false)
    expect(allowedNextStatuses('PENDING')).toContain('CANCELLED')
  })

  it('file d’appels : POSTPONED/PENDING ↔ UNREACHABLE', () => {
    expect(canTransition('PENDING', 'UNREACHABLE')).toBe(true)
    expect(canTransition('POSTPONED', 'UNREACHABLE')).toBe(true)
    expect(canTransition('UNREACHABLE', 'PENDING')).toBe(true)
    expect(canTransition('UNREACHABLE', 'CANCELLED')).toBe(true)
  })

  it('dropdown manuel : jamais PACKING / READY_TO_SHIP / SHIPPED', () => {
    for (const targets of Object.values(ALLOWED_TRANSITIONS)) {
      for (const blocked of FULFILLMENT_ONLY_TARGETS) {
        expect(targets).not.toContain(blocked)
      }
    }
    expect(canTransition('CONFIRMED', 'PACKING')).toBe(false)
    expect(canTransition('CONFIRMED', 'READY_TO_SHIP')).toBe(false)
    expect(canTransition('AWAITING_STOCK', 'PACKING')).toBe(false)
    expect(canTransition('PACKING', 'READY_TO_SHIP')).toBe(false)
    expect(canTransition('READY_TO_SHIP', 'SHIPPED')).toBe(false)
    expect(canFulfillmentTransition('CONFIRMED', 'PACKING')).toBe(true)
    expect(canFulfillmentTransition('AWAITING_STOCK', 'PACKING')).toBe(true)
    expect(canFulfillmentTransition('PACKING', 'READY_TO_SHIP')).toBe(true)
    expect(canFulfillmentTransition('READY_TO_SHIP', 'SHIPPED')).toBe(true)
  })

  it('external ranks stay monotonic for core path', () => {
    expect(orderStatusRank('PENDING')).toBeLessThan(orderStatusRank('CONFIRMED'))
    expect(orderStatusRank('CONFIRMED')).toBeLessThan(orderStatusRank('READY_TO_SHIP'))
    expect(orderStatusRank('READY_TO_SHIP')).toBeLessThan(orderStatusRank('SHIPPED'))
  })
})

describe('TN phone + governorates', () => {
  it('formats display 22 100 187', () => {
    expect(formatTnPhoneDisplay('+21622100187')).toBe('22 100 187')
    expect(normalizeTnPhone('22 100 187')).toBe('+21622100187')
  })

  it('maps common province spellings', () => {
    expect(mapTnGovernorate('Sfax')).toBe('Sfax')
    expect(mapTnGovernorate('ben arous')).toBe('Ben Arous')
    expect(mapTnGovernorate('Gabes')).toBe('Gabès')
    expect(resolveShippingGov(null, 'Tunis')).toBe('Tunis')
  })
})
