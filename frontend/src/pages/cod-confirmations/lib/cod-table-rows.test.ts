import { describe, expect, it } from 'vitest'

import type { CodOrderConfirmation, ShopifyOrder } from '@/lib/shopify-api'

import { buildCodTableRows, codTableRowPinnedForDueCallback } from './cod-table-rows'

function makeOrder(
  id: number,
  createdAt: string,
  phone: string,
  isDoublon = false,
): ShopifyOrder {
  return {
    id,
    name: `#${id}`,
    created_at: createdAt,
    financial_status: 'pending',
    fulfillment_status: null,
    currency: 'TND',
    total_price: '99.000',
    line_items: [{ id, title: 'Produit test', quantity: 1 }],
    is_doublon: isDoublon,
    shipping_address: { phone },
  }
}

function makeConf(
  orderId: number,
  overrides: Partial<CodOrderConfirmation> = {},
): CodOrderConfirmation {
  return {
    id: `conf-${orderId}`,
    shopDomain: 'demo.afterlead.tn',
    orderId: String(orderId),
    status: 'pending',
    deliveryType: null,
    customerName: 'Client test',
    customerPhone: '+21622111222',
    notes: null,
    calledAt: null,
    confirmedAt: null,
    updatedById: null,
    updatedByName: null,
    disqualifiedReasonSlug: null,
    createdAt: '2026-05-10T10:00:00.000Z',
    updatedAt: '2026-05-10T10:00:00.000Z',
    ...overrides,
  }
}

describe('buildCodTableRows', () => {
  it('returns one single row per order when phones differ or no doublon flag', () => {
    const orders = [
      makeOrder(1, '2026-05-10T10:00:00.000Z', '+216 22 111 222'),
      makeOrder(2, '2026-05-11T10:00:00.000Z', '+216 22 333 444'),
    ]
    const rows = buildCodTableRows(orders, {})
    expect(rows).toHaveLength(2)
    expect(rows.every((r) => r.type === 'single')).toBe(true)
    expect(rows.map((r) => (r.type === 'single' ? r.order.id : null))).toEqual([1, 2])
  })

  it('groups orders with the same phone when at least one is flagged is_doublon', () => {
    const orders = [
      makeOrder(10, '2026-05-08T10:00:00.000Z', '+216 22 111 222', true),
      makeOrder(11, '2026-05-12T10:00:00.000Z', '+21622111222', false),
      makeOrder(99, '2026-05-09T10:00:00.000Z', '+216 99 999 999', false),
    ]
    const rows = buildCodTableRows(orders, {})
    expect(rows).toHaveLength(2)
    const group = rows.find((r) => r.type === 'doublon_group')
    expect(group?.type).toBe('doublon_group')
    if (group?.type === 'doublon_group') {
      expect(group.orders.map((o) => o.id)).toEqual([10, 11])
      expect(group.representative.id).toBe(10)
    }
    const single = rows.find((r) => r.type === 'single')
    expect(single?.type).toBe('single')
    if (single?.type === 'single') {
      expect(single.order.id).toBe(99)
    }
  })

  it('pins rows with due callback_scheduled to the top while preserving relative order otherwise', () => {
    const orders = [
      makeOrder(20, '2026-05-10T08:00:00.000Z', '+216 20 000 001'),
      makeOrder(21, '2026-05-10T09:00:00.000Z', '+216 20 000 002'),
      makeOrder(22, '2026-05-10T10:00:00.000Z', '+216 20 000 003'),
    ]
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    yesterday.setHours(15, 0, 0, 0)
    const confirmations: Record<string, CodOrderConfirmation> = {
      '21': makeConf(21, {
        status: 'callback_scheduled',
        scheduledCallAt: yesterday.toISOString(),
      }),
    }
    const rows = buildCodTableRows(orders, confirmations)
    expect(rows.map((r) => (r.type === 'single' ? r.order.id : r.representative.id))).toEqual([
      21, 20, 22,
    ])
  })
})

describe('codTableRowPinnedForDueCallback', () => {
  it('returns true for a single row with overdue callback', () => {
    const order = makeOrder(30, '2026-05-10T10:00:00.000Z', '+216 22 111 222')
    const row = { type: 'single' as const, order }
    const due = new Date()
    due.setDate(due.getDate() - 2)
    const pinned = codTableRowPinnedForDueCallback(row, {
      '30': makeConf(30, {
        status: 'callback_scheduled',
        scheduledCallAt: due.toISOString(),
      }),
    })
    expect(pinned).toBe(true)
  })

  it('returns false when callback is scheduled for a future day', () => {
    const order = makeOrder(31, '2026-05-10T10:00:00.000Z', '+216 22 111 222')
    const row = { type: 'single' as const, order }
    const future = new Date()
    future.setDate(future.getDate() + 3)
    future.setHours(10, 0, 0, 0)
    const pinned = codTableRowPinnedForDueCallback(row, {
      '31': makeConf(31, {
        status: 'callback_scheduled',
        scheduledCallAt: future.toISOString(),
      }),
    })
    expect(pinned).toBe(false)
  })
})
