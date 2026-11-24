// @vitest-environment happy-dom
import { QueryClient } from '@tanstack/react-query'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  ensureCacheScope,
  onLogoutWipe,
  wipeClientCaches,
} from '@/lib/cache-lifecycle'
import { queryKeys } from '@/lib/query-keys'

const PERSIST_KEY = 'erp_rq_persist_v1'

describe('cache lifecycle (phase 4 / tests 13–14)', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    localStorage.setItem(PERSIST_KEY, '{"clientState":{}}')
  })

  it('13. tenant switch wipes prior tenant query data', () => {
    const qc = new QueryClient()
    const scopeA = { userId: 'u1', tenantId: 'tenant-a' }
    const scopeB = { userId: 'u1', tenantId: 'tenant-b' }
    qc.setQueryData(queryKeys.config.stages(scopeA), { stages: [{ id: 'a' }] })
    qc.setQueryData(queryKeys.orders.list(scopeA, { page: 1 }), {
      items: [{ id: 'secret-order' }],
    })
    ensureCacheScope(qc, scopeA)
    expect(qc.getQueryData(queryKeys.config.stages(scopeA))).toBeTruthy()

    const wiped = ensureCacheScope(qc, scopeB)
    expect(wiped).toBe(true)
    expect(qc.getQueryData(queryKeys.config.stages(scopeA))).toBeUndefined()
    expect(qc.getQueryData(queryKeys.orders.list(scopeA, { page: 1 }))).toBeUndefined()
    expect(sessionStorage.getItem('erp_cache_active_scope')).toBe('tenant-b:u1')
  })

  it('a different user after a browser restart still wipes the previous persisted cache', () => {
    const qc = new QueryClient()
    const scopeA = { userId: 'u1', tenantId: 't1' }
    const scopeB = { userId: 'u2', tenantId: 't1' }
    ensureCacheScope(qc, scopeA)
    qc.setQueryData(queryKeys.orders.list(scopeA, { page: 1 }), { items: [{ id: 'secret' }] })
    sessionStorage.clear() // new browser session: only localStorage survives
    expect(ensureCacheScope(qc, scopeB)).toBe(true)
    expect(qc.getQueryData(queryKeys.orders.list(scopeA, { page: 1 }))).toBeUndefined()
    expect(ensureCacheScope(qc, scopeB)).toBe(false)
  })

  it('14. logout wipe clears RQ + persisted blob', () => {
    const qc = new QueryClient()
    const scope = { userId: 'u1', tenantId: 't1' }
    qc.setQueryData(queryKeys.config.aiStatus(scope), { enabled: true })
    onLogoutWipe(qc)
    expect(qc.getQueryData(queryKeys.config.aiStatus(scope))).toBeUndefined()
    expect(localStorage.getItem(PERSIST_KEY)).toBeNull()
  })

  it('wipeClientCaches clears session scope marker', () => {
    const qc = new QueryClient()
    sessionStorage.setItem('erp_cache_active_scope', 't:u')
    wipeClientCaches(qc)
    expect(sessionStorage.getItem('erp_cache_active_scope')).toBeNull()
  })
})

describe('optimistic rollback (phase 4 / test 16)', () => {
  it('restores previous query snapshot after a failed optimistic update', () => {
    const qc = new QueryClient()
    const scope = { userId: 'u1', tenantId: 't1' }
    const key = queryKeys.config.settings(scope, 'shipping')
    const snap = { lotsEnabled: false }
    qc.setQueryData(key, snap)
    qc.setQueryData(key, { lotsEnabled: true })
    expect(qc.getQueryData(key)).toEqual({ lotsEnabled: true })
    // Simulate mutation onError rollback
    qc.setQueryData(key, snap)
    expect(qc.getQueryData(key)).toEqual(snap)
  })
})

describe('SSE reconnect catch-up key (phase 4 / test 15)', () => {
  it('orders.all prefix matches list + counts for a single catch-up invalidate', () => {
    const scope = { userId: 'u1', tenantId: 't1' }
    const all = queryKeys.orders.all(scope)
    const list = queryKeys.orders.list(scope, { page: 1 })
    const counts = queryKeys.orders.counts(scope, {})
    expect(list.slice(0, all.length)).toEqual([...all])
    expect(counts.slice(0, all.length)).toEqual([...all])
  })
})
