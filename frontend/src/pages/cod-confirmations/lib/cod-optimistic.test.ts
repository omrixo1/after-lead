import { describe, expect, it, vi } from 'vitest'

import type { CodOrderConfirmation, ShopifyOrder } from '@/lib/shopify-api'

import { mergeOptimisticCodConfirmation } from './cod-optimistic'

function makeOrder(overrides: Partial<ShopifyOrder> = {}): ShopifyOrder {
  return {
    id: 1001,
    name: '#1001',
    created_at: '2026-05-10T10:00:00.000Z',
    financial_status: 'pending',
    fulfillment_status: null,
    currency: 'TND',
    total_price: '120.000',
    line_items: [{ id: 1, title: 'Huile argan', quantity: 1 }],
    customer: { first_name: 'Amira', last_name: 'Ben Salah' },
    shipping_address: {
      first_name: 'Amira',
      last_name: 'Ben Salah',
      phone: '+216 22 111 222',
    },
    ...overrides,
  }
}

function makeConf(overrides: Partial<CodOrderConfirmation> = {}): CodOrderConfirmation {
  return {
    id: 'conf-1001',
    shopDomain: 'demo.afterlead.tn',
    orderId: '1001',
    status: 'pending',
    deliveryType: null,
    customerName: 'Amira Ben Salah',
    customerPhone: '+21622111222',
    notes: null,
    calledAt: null,
    confirmedAt: null,
    updatedById: null,
    updatedByName: null,
    callAttempts: 0,
    disqualifiedReasonSlug: null,
    createdAt: '2026-05-10T10:00:00.000Z',
    updatedAt: '2026-05-10T10:00:00.000Z',
    ...overrides,
  }
}

describe('mergeOptimisticCodConfirmation', () => {
  it('creates a new optimistic row when prev is undefined', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-05-18T12:00:00.000Z'))
    const order = makeOrder()
    const row = mergeOptimisticCodConfirmation(undefined, order, 'demo.afterlead.tn', {
      status: 'called',
      bumpCallAttempt: true,
    })
    expect(row.orderId).toBe('1001')
    expect(row.status).toBe('called')
    expect(row.callAttempts).toBe(1)
    expect(row.calledAt).toBe('2026-05-18T12:00:00.000Z')
    expect(row.customerName).toBe('Amira Ben Salah')
    vi.useRealTimers()
  })

  it('merges status change onto an existing confirmation', () => {
    const order = makeOrder()
    const prev = makeConf({ status: 'called', callAttempts: 1 })
    const row = mergeOptimisticCodConfirmation(prev, order, 'demo.afterlead.tn', {
      status: 'callback_scheduled',
      scheduledCallAt: '2026-05-19T08:00:00.000Z',
    })
    expect(row.status).toBe('callback_scheduled')
    expect(row.scheduledCallAt).toBe('2026-05-19T08:00:00.000Z')
    expect(row.callAttempts).toBe(1)
    expect(row.calledAt).toBe(prev.calledAt)
  })

  it('bumps call attempts and preserves history fields on merge', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-05-18T14:30:00.000Z'))
    const order = makeOrder()
    const prev = makeConf({
      status: 'called',
      callAttempts: 2,
      calledAt: '2026-05-17T09:00:00.000Z',
      statusHistory: [{ at: '2026-05-17T09:00:00.000Z', byName: 'Agent', status: 'called' }],
      callHistory: [{ at: '2026-05-17T09:00:00.000Z', byName: 'Agent' }],
    })
    const row = mergeOptimisticCodConfirmation(prev, order, 'demo.afterlead.tn', {
      bumpCallAttempt: true,
    })
    expect(row.callAttempts).toBe(3)
    expect(row.calledAt).toBe('2026-05-18T14:30:00.000Z')
    expect(row.statusHistory).toEqual(prev.statusHistory)
    expect(row.callHistory).toEqual(prev.callHistory)
    vi.useRealTimers()
  })

  it('sets confirmedAt when confirming and clears it when cancelling', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-05-18T16:00:00.000Z'))
    const order = makeOrder()
    const prev = makeConf({ status: 'called' })
    const confirmed = mergeOptimisticCodConfirmation(prev, order, 'demo.afterlead.tn', {
      status: 'confirmed',
    })
    expect(confirmed.confirmedAt).toBe('2026-05-18T16:00:00.000Z')

    const cancelled = mergeOptimisticCodConfirmation(confirmed, order, 'demo.afterlead.tn', {
      status: 'cancelled',
    })
    expect(cancelled.confirmedAt).toBeNull()
    vi.useRealTimers()
  })
})
