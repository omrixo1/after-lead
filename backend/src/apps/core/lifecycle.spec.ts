import { OrderStatus } from '@prisma/client'

import {
  LIFECYCLE_CODES,
  LIFECYCLE_STATUSES,
  edgeStockEffect,
  fulfillmentNextStatuses,
  publicLifecycle,
  transitionAllowed,
} from './lifecycle'
import { ALLOWED_TRANSITIONS, FULFILLMENT_ONLY_TARGETS, FULFILLMENT_TRANSITIONS } from './order-status'
import { resolveStockEffect } from '../../orders/order-stock-effects'

const PREVIOUS_AGENT: Record<string, string[]> = {
  PENDING: ['CONFIRMED', 'AWAITING_STOCK', 'POSTPONED', 'CANCELLED', 'UNREACHABLE'],
  CONFIRMED: ['AWAITING_STOCK', 'POSTPONED', 'CANCELLED'],
  AWAITING_STOCK: ['PENDING', 'CONFIRMED', 'POSTPONED', 'CANCELLED'],
  AT_FULFILLMENT: ['CANCELLED', 'POSTPONED'],
  PACKING: ['AWAITING_STOCK', 'CONFIRMED', 'POSTPONED', 'CANCELLED'],
  READY_TO_SHIP: ['CONFIRMED', 'AWAITING_STOCK', 'POSTPONED', 'CANCELLED'],
  POSTPONED: ['PENDING', 'CONFIRMED', 'AWAITING_STOCK', 'CANCELLED', 'UNREACHABLE'],
  SHIPPED: ['OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'RETURN_IN_TRANSIT', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED', 'RETURN_IN_TRANSIT', 'POSTPONED'],
  DELIVERY_FAILED: ['OUT_FOR_DELIVERY', 'RETURN_IN_TRANSIT', 'DELIVERED', 'CANCELLED', 'POSTPONED'],
  DELIVERED: ['PAID', 'RETURN_IN_TRANSIT'],
  PAID: ['RETURN_IN_TRANSIT'],
  CANCELLED: ['PENDING', 'POSTPONED', 'CONFIRMED', 'AWAITING_STOCK'],
  RETURN_IN_TRANSIT: ['RETURNED', 'DELIVERED'],
  RETURNED: [],
  UNREACHABLE: ['PENDING', 'CANCELLED'],
}

const PREVIOUS_PIPE: Record<string, string[]> = {
  CONFIRMED: ['PACKING', 'AT_FULFILLMENT'],
  AT_FULFILLMENT: ['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'CANCELLED', 'RETURN_IN_TRANSIT'],
  PACKING: ['READY_TO_SHIP'],
  READY_TO_SHIP: ['SHIPPED'],
}

describe('lifecycle registry', () => {
  it('covers every OrderStatus with a stable code', () => {
    expect([...LIFECYCLE_CODES].sort()).toEqual([...Object.values(OrderStatus)].sort())
    for (const code of LIFECYCLE_CODES) {
      expect(LIFECYCLE_STATUSES[code].code).toBe(code)
      expect(LIFECYCLE_STATUSES[code].meaning.fr.length).toBeGreaterThan(0)
      expect(LIFECYCLE_STATUSES[code].meaning.en.length).toBeGreaterThan(0)
    }
  })

  it('agent and fulfillment edges match the previous tables', () => {
    for (const code of LIFECYCLE_CODES) {
      expect(ALLOWED_TRANSITIONS[code]).toEqual(PREVIOUS_AGENT[code])
      const pipe = [...fulfillmentNextStatuses(code)].sort()
      if (PREVIOUS_PIPE[code]) expect(pipe).toEqual([...PREVIOUS_PIPE[code]].sort())
      else expect(pipe).toEqual([])
    }
    expect(FULFILLMENT_ONLY_TARGETS).toEqual(['PACKING', 'AT_FULFILLMENT', 'READY_TO_SHIP', 'SHIPPED'])
    expect(FULFILLMENT_TRANSITIONS.CONFIRMED).toEqual(['PACKING', 'AT_FULFILLMENT'])
  })

  it('stock effect of every pair stays the existing function', () => {
    for (const from of LIFECYCLE_CODES) {
      for (const to of LIFECYCLE_CODES) {
        expect(edgeStockEffect(from, to)).toBe(resolveStockEffect(from, to))
      }
    }
  })

  it('keeps webhook rank, system stock promotion, and undo', () => {
    expect(transitionAllowed('PENDING', 'SHIPPED', 'webhook')).toBe(true)
    expect(transitionAllowed('SHIPPED', 'PENDING', 'webhook')).toBe(false)
    expect(transitionAllowed('AWAITING_STOCK', 'CONFIRMED', 'system')).toBe(true)
    expect(transitionAllowed('DELIVERED', 'PENDING', 'undo')).toBe(true)
    expect(transitionAllowed('CONFIRMED', 'PACKING', 'table')).toBe(false)
    expect(transitionAllowed('CONFIRMED', 'PACKING', 'shipping')).toBe(true)
  })

  it('exposes codes, not only labels', () => {
    const body = publicLifecycle()
    expect(body.statuses.map((row) => row.code)).toEqual([...LIFECYCLE_CODES])
    expect(body.statuses.find((row) => row.code === 'DELIVERY_FAILED')?.deliveryRescueQueue).toBe(true)
    expect(body.statuses.find((row) => row.code === 'PENDING')?.confirmationQueue).toBe(true)
    expect(body.statuses.find((row) => row.code === 'RETURNED')?.terminal).toBe(true)
  })
})
