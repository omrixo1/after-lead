import { describe, expect, it } from 'vitest'

import { formatBadgeCount } from '@afterlead/ui'

import { badgeCount, flowStepCount } from '@/lib/order-flow'
import type { OrdersCountsResponse } from '@/lib/orders-api'

const counts = {
  all: 40,
  returns: 0,
  byStatus: {
    PENDING: 5,
    POSTPONED: 2,
    UNREACHABLE: 1,
    CONFIRMED: 4,
    AWAITING_STOCK: 3,
    PACKING: 6,
    READY_TO_SHIP: 7,
    SHIPPED: 8,
    OUT_FOR_DELIVERY: 4,
  },
} as unknown as OrdersCountsResponse

describe('flowStepCount', () => {
  it('sums the statuses of each flow step', () => {
    expect(flowStepCount(counts, 'toConfirm')).toBe(8)
    // The sidebar « à confirmer » badge counts what the call queue holds: an Unreachable order waits for a manager.
    expect(flowStepCount(counts, 'toCall')).toBe(7)
    expect(flowStepCount(counts, 'toPrepare')).toBe(7)
    expect(flowStepCount(counts, 'toPack')).toBe(6)
    expect(flowStepCount(counts, 'readyForCourier')).toBe(7)
    expect(flowStepCount(counts, 'inDelivery')).toBe(12)
  })

  it('returns 0 without counts', () => {
    expect(flowStepCount(undefined, 'toConfirm')).toBe(0)
  })

  it('returns 0 when the payload has no byStatus map', () => {
    expect(flowStepCount({ all: 0, returns: 0 } as OrdersCountsResponse, 'toConfirm')).toBe(0)
  })
})

describe('formatBadgeCount / badgeCount', () => {
  it('hides zero and caps at 99+', () => {
    expect(formatBadgeCount(0)).toBeNull()
    expect(formatBadgeCount(3)).toBe('3')
    expect(formatBadgeCount(99)).toBe('99')
    expect(formatBadgeCount(140)).toBe('99+')
    expect(badgeCount(1248)).toBe('99+')
  })
})
