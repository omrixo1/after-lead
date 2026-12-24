import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'

import {
  addPendingArrival,
  applyRemoteCountsMove,
  applyStatusMoves,
  consumeAppliedEcho,
  dropPendingArrivals,
  moveCounts,
  pendingArrivalCount,
  rollbackSnapshot,
} from '@/lib/orders-live'
import type { OrderListItem, OrdersCountsResponse, OrdersListResponse } from '@/lib/orders-api'
import { queryKeys } from '@/lib/query-keys'

const scope = { tenantId: 't1', userId: 'u1' }

function row(id: string, status: OrderListItem['status']): OrderListItem {
  return { id, status } as OrderListItem
}

function list(items: OrderListItem[]): OrdersListResponse {
  return { items, total: items.length, page: 1, pageSize: 25, pageCount: 1 } as OrdersListResponse
}

function counts(byStatus: Record<string, number>, extra: Partial<OrdersCountsResponse> = {}): OrdersCountsResponse {
  return { all: Object.values(byStatus).reduce((a, b) => a + b, 0), returns: 0, byStatus, ...extra } as OrdersCountsResponse
}

function setup() {
  const qc = new QueryClient()
  const pendingKey = queryKeys.orders.list(scope, { status: 'PENDING', page: 1 })
  const allKey = queryKeys.orders.list(scope, { page: 1 })
  const countsKey = queryKeys.orders.counts(scope, {})
  const filteredCountsKey = queryKeys.orders.counts(scope, { boutiqueId: 'b1' })
  qc.setQueryData(pendingKey, list([row('a', 'PENDING'), row('b', 'PENDING')]))
  qc.setQueryData(allKey, list([row('a', 'PENDING'), row('b', 'PENDING'), row('c', 'CONFIRMED')]))
  qc.setQueryData(countsKey, counts({ PENDING: 2, CONFIRMED: 1 }, { confirmedUnreleased: 1 }))
  qc.setQueryData(filteredCountsKey, counts({ PENDING: 1 }))
  return { qc, pendingKey, allKey, countsKey, filteredCountsKey }
}

describe('moveCounts', () => {
  it('old status −1, new status +1, never below zero', () => {
    const res = moveCounts(counts({ PENDING: 1, CONFIRMED: 4 }), 'PENDING', 'CONFIRMED')
    expect(res.byStatus).toMatchObject({ PENDING: 0, CONFIRMED: 5 })
    expect(res.all).toBe(5)
    expect(moveCounts(counts({ PENDING: 0 }), 'PENDING', 'CANCELLED').byStatus.PENDING).toBe(0)
  })

  it('follows the Returns group and counts a new order in « all »', () => {
    expect(moveCounts(counts({ DELIVERED: 1 }, { returns: 2 }), 'DELIVERED', 'RETURNED').returns).toBe(3)
    expect(moveCounts(counts({ RETURNED: 1 }, { returns: 1 }), 'RETURNED', 'DELIVERED').returns).toBe(0)
    const created = moveCounts(counts({ PENDING: 1 }), null, 'PENDING')
    expect(created.all).toBe(2)
    expect(created.byStatus.PENDING).toBe(2)
  })

  it('a freshly confirmed order is not released yet', () => {
    const res = moveCounts(counts({ PENDING: 1 }, { confirmedUnreleased: 3 }), 'PENDING', 'CONFIRMED')
    expect(res.confirmedUnreleased).toBe(4)
  })
})

describe('applyStatusMoves', () => {
  it('removes the row from the tab it no longer belongs to and leaves counts for the server', () => {
    const { qc, pendingKey, allKey, countsKey, filteredCountsKey } = setup()
    applyStatusMoves(qc, scope, [{ id: 'a', from: 'PENDING', to: 'CONFIRMED' }], {
      countsMatch: (f) => Object.keys(f).length === 0,
    })
    const pending = qc.getQueryData<OrdersListResponse>(pendingKey)!
    expect(pending.items.map((r) => r.id)).toEqual(['b'])
    expect(pending.total).toBe(1)
    // « Toutes » keeps the row and shows its new status in place.
    expect(qc.getQueryData<OrdersListResponse>(allKey)!.items.find((r) => r.id === 'a')?.status).toBe('CONFIRMED')
    expect(qc.getQueryData<OrdersCountsResponse>(countsKey)!.byStatus).toMatchObject({ PENDING: 2, CONFIRMED: 1 })
    expect(qc.getQueryData<OrdersCountsResponse>(filteredCountsKey)!.byStatus.PENDING).toBe(1)
  })

  it('rolls the row back on error without having moved counts', () => {
    const { qc, pendingKey, countsKey } = setup()
    const snapshot = applyStatusMoves(qc, scope, [{ id: 'a', from: 'PENDING', to: 'CANCELLED' }], {
      countsMatch: () => true,
    })
    expect(qc.getQueryData<OrdersListResponse>(pendingKey)!.items).toHaveLength(1)
    rollbackSnapshot(qc, snapshot)
    expect(qc.getQueryData<OrdersListResponse>(pendingKey)!.items.map((r) => r.id)).toEqual(['a', 'b'])
    expect(qc.getQueryData<OrdersCountsResponse>(countsKey)!.byStatus).toEqual({ PENDING: 2, CONFIRMED: 1 })
  })

  it('the SSE echo of an action made here is swallowed once', () => {
    const { qc } = setup()
    applyStatusMoves(qc, scope, [{ id: 'a', from: 'PENDING', to: 'CONFIRMED' }], { countsMatch: () => true })
    expect(consumeAppliedEcho('a', 'CONFIRMED')).toBe(true)
    expect(consumeAppliedEcho('a', 'CONFIRMED')).toBe(false)
    expect(consumeAppliedEcho('unknown', 'CONFIRMED')).toBe(false)
  })
})

describe('applyRemoteCountsMove', () => {
  it('does not optimistic-shift counts; the server recount is the source of truth', () => {
    const { qc, countsKey, filteredCountsKey } = setup()
    applyRemoteCountsMove(qc, scope, 'PENDING', 'CANCELLED')
    expect(qc.getQueryData<OrdersCountsResponse>(countsKey)!.byStatus).toMatchObject({ PENDING: 2, CONFIRMED: 1 })
    expect(qc.getQueryData<OrdersCountsResponse>(filteredCountsKey)!.byStatus.PENDING).toBe(1)
  })
})

describe('new arrivals', () => {
  it('counts distinct orders per tab, and forgets those that reached the list', () => {
    const tab = 'tab-a'
    addPendingArrival(tab, 'o1')
    addPendingArrival(tab, 'o1')
    addPendingArrival(tab, 'o2')
    addPendingArrival('tab-b', 'o9')
    expect(pendingArrivalCount(tab)).toBe(2)
    dropPendingArrivals(tab, ['o1'])
    expect(pendingArrivalCount(tab)).toBe(1)
    dropPendingArrivals(tab)
    expect(pendingArrivalCount(tab)).toBe(0)
    expect(pendingArrivalCount('tab-b')).toBe(1)
    dropPendingArrivals('tab-b')
  })
})
