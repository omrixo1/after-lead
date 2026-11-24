// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fetchOrders = vi.hoisted(() => vi.fn())
vi.mock('@/lib/orders-api', () => ({
  fetchOrders,
  fetchOrderCounts: vi.fn(),
  fetchOrderDetail: vi.fn(),
  openOrdersStream: vi.fn(),
}))
vi.mock('@/lib/inventory-api', () => ({ fetchWmsPackQueue: vi.fn(), fetchWmsPickBoard: vi.fn() }))

import { useOrdersListQuery } from '@/lib/orders-queries'
import { queryKeys } from '@/lib/query-keys'

describe('orders query keys (phase 2)', () => {
  it('keeps list and counts under the same tenant/user prefix for SSE invalidation', () => {
    const scope = { userId: 'u1', tenantId: 't1' }
    const all = queryKeys.orders.all(scope)
    const list = queryKeys.orders.list(scope, { page: 1 })
    const counts = queryKeys.orders.counts(scope, {})
    expect(list.slice(0, all.length)).toEqual([...all])
    expect(counts.slice(0, all.length)).toEqual([...all])
    expect(list.includes('list')).toBe(true)
    expect(counts.includes('counts')).toBe(true)
  })
})

describe('useOrdersListQuery readiness (no double /orders on open)', () => {
  let host: HTMLDivElement
  let root: Root
  const scope = { userId: 'u1', tenantId: 't1' }

  function Probe({ stage, ready }: { stage: string; ready: boolean }) {
    useOrdersListQuery('tok', scope, { status: stage as never, page: 1 }, ready)
    return null
  }
  async function render(client: QueryClient, stage: string, ready: boolean) {
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <Probe stage={stage} ready={ready} />
        </QueryClientProvider>,
      )
    })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })
  }

  beforeEach(() => {
    fetchOrders.mockReset()
    fetchOrders.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 25, pageCount: 1 })
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  it('does not fetch while the settings the filters depend on are loading, then fetches once with the final filters', async () => {
    const client = new QueryClient()
    // Settings not loaded: the stage would map to the wrong status.
    await render(client, 'PENDING', false)
    expect(fetchOrders).not.toHaveBeenCalled()
    // Settings resolved → the real filters: exactly one request.
    await render(client, 'AWAITING_PARCEL', true)
    expect(fetchOrders).toHaveBeenCalledTimes(1)
    expect(fetchOrders.mock.calls[0]![1]).toMatchObject({ status: 'AWAITING_PARCEL' })
  })
})
