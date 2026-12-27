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
  PENDING: ['CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'POSTPONED', 'CANCELLED', 'UNREACHABLE', 'ON_HOLD'],
  CONFIRMED: ['AWAITING_STOCK', 'AWAITING_PARCEL', 'POSTPONED', 'CANCELLED', 'ON_HOLD', 'STORE_PICKUP'],
  AWAITING_STOCK: ['PENDING', 'CONFIRMED', 'POSTPONED', 'CANCELLED', 'ON_HOLD'],
  AWAITING_PARCEL: ['PENDING', 'CONFIRMED', 'POSTPONED', 'CANCELLED', 'ON_HOLD'],
  AT_FULFILLMENT: ['CANCELLED', 'POSTPONED', 'ON_HOLD'],
  PACKING: ['AWAITING_STOCK', 'AWAITING_PARCEL', 'CONFIRMED', 'POSTPONED', 'CANCELLED', 'ON_HOLD'],
  READY_TO_SHIP: ['CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'POSTPONED', 'CANCELLED', 'ON_HOLD', 'STORE_PICKUP'],
  POSTPONED: ['PENDING', 'CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL', 'CANCELLED', 'UNREACHABLE', 'ON_HOLD'],
  SHIPPED: ['OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'RETURN_IN_TRANSIT', 'CANCELLED', 'PARTIALLY_DELIVERED', 'LOST', 'ON_HOLD'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED', 'RETURN_IN_TRANSIT', 'POSTPONED', 'PARTIALLY_DELIVERED', 'LOST', 'ON_HOLD'],
  DELIVERY_FAILED: ['OUT_FOR_DELIVERY', 'RETURN_IN_TRANSIT', 'DELIVERED', 'CANCELLED', 'POSTPONED', 'LOST', 'ON_HOLD'],
  DELIVERED: ['PAID', 'RETURN_IN_TRANSIT', 'PARTIALLY_DELIVERED', 'ON_HOLD', 'RETURN_REQUESTED', 'EXCHANGE_REQUESTED'],
  PAID: ['RETURN_IN_TRANSIT', 'ON_HOLD', 'RETURN_REQUESTED', 'EXCHANGE_REQUESTED'],
  CANCELLED: ['PENDING', 'POSTPONED', 'CONFIRMED', 'AWAITING_STOCK', 'AWAITING_PARCEL'],
  RETURN_IN_TRANSIT: ['RETURNED', 'DELIVERED', 'ON_HOLD', 'RETURN_QC'],
  RETURNED: [],
  UNREACHABLE: ['PENDING', 'CANCELLED', 'ON_HOLD'],
  ON_HOLD: [],
  PARTIALLY_DELIVERED: ['PAID', 'RETURN_IN_TRANSIT', 'ON_HOLD', 'RETURN_REQUESTED'],
  LOST: [],
  STORE_PICKUP: ['DELIVERED', 'CANCELLED', 'ON_HOLD'],
  RETURN_REQUESTED: ['RETURN_IN_TRANSIT', 'DELIVERED', 'ON_HOLD'],
  EXCHANGE_REQUESTED: ['RETURN_REQUESTED', 'DELIVERED', 'ON_HOLD'],
  RETURN_QC: ['RETURNED', 'ON_HOLD'],
}

const PREVIOUS_PIPE: Record<string, string[]> = {
  CONFIRMED: ['PACKING', 'AT_FULFILLMENT', 'READY_TO_SHIP'],
  AWAITING_STOCK: ['PACKING', 'AT_FULFILLMENT'],
  AWAITING_PARCEL: ['PACKING', 'READY_TO_SHIP', 'AT_FULFILLMENT'],
  AT_FULFILLMENT: ['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'CANCELLED', 'RETURN_IN_TRANSIT'],
  PACKING: ['READY_TO_SHIP'],
  READY_TO_SHIP: ['SHIPPED'],
  OUT_FOR_DELIVERY: ['CANCELLED'],
  LOST: ['SHIPPED'],
}

describe('lifecycle registry', () => {
  it('covers every OrderStatus except the removed prepaid/refund statuses (COD only)', () => {
    const removed: OrderStatus[] = [OrderStatus.AWAITING_PAYMENT, OrderStatus.REFUNDED]
    expect([...LIFECYCLE_CODES].sort()).toEqual(
      [...Object.values(OrderStatus)].filter((code) => !removed.includes(code)).sort(),
    )
    expect(LIFECYCLE_CODES).not.toContain('AWAITING_PAYMENT')
    expect(LIFECYCLE_CODES).not.toContain('REFUNDED')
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
    expect(FULFILLMENT_TRANSITIONS.CONFIRMED).toEqual(['PACKING', 'READY_TO_SHIP', 'AT_FULFILLMENT'])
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
    // COD uniquement : l’encaissement ne vient jamais d’un canal.
    expect(transitionAllowed('DELIVERED', 'PAID', 'webhook')).toBe(false)
    expect(transitionAllowed('DELIVERED', 'PAID', 'shipping')).toBe(true)
    expect(transitionAllowed('DELIVERED', 'PAID', 'table')).toBe(true)
    expect(transitionAllowed('ON_HOLD', 'CONFIRMED', 'table')).toBe(true)
    expect(transitionAllowed('ON_HOLD', 'CONFIRMED', 'webhook')).toBe(false)
    expect(transitionAllowed('PENDING', 'LOST', 'webhook')).toBe(false)
    expect(LIFECYCLE_STATUSES.ON_HOLD.confirmationQueue).toBe(false)
    expect(LIFECYCLE_STATUSES.LOST.terminal).toBe(true)
    expect(LIFECYCLE_STATUSES.PARTIALLY_DELIVERED.metrics).toEqual(['delivered'])
  })

  it('exposes codes, not only labels', () => {
    const body = publicLifecycle()
    expect(body.statuses.map((row) => row.code)).toEqual([...LIFECYCLE_CODES])
    expect(body.statuses.find((row) => row.code === 'DELIVERY_FAILED')?.deliveryRescueQueue).toBe(true)
    expect(body.statuses.find((row) => row.code === 'PENDING')?.confirmationQueue).toBe(true)
    expect(body.statuses.find((row) => row.code === 'RETURNED')?.terminal).toBe(true)
  })
})
