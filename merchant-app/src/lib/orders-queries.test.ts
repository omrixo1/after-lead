import { describe, expect, it } from 'vitest'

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
