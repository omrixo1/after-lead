// @vitest-environment happy-dom
import type { PersistedClient } from '@tanstack/react-query-persist-client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { isPersistableQueryKey, isQueryKeyInScope, queryKeys } from '@/lib/query-keys'
import {
  capPersistedClient,
  clearPersistedQueryClient,
  createAppQueryPersister,
  refetchIfRestored,
  setPersistScope,
  shouldPersistQuery,
  type PersistStore,
} from '@/lib/query-persist'

const scope = { userId: 'u1', tenantId: 't1' }

function memoryStore(): PersistStore & { value?: string } {
  const store: PersistStore & { value?: string } = {
    get: async () => store.value,
    set: async (v) => {
      store.value = v
    },
    del: async () => {
      store.value = undefined
    },
  }
  return store
}

function queryOf(queryKey: readonly unknown[], data: unknown = {}) {
  return { queryKey, queryHash: JSON.stringify(queryKey), state: { data } } as never
}

function clientOf(queries: unknown[]): PersistedClient {
  return { timestamp: Date.now(), buster: 'b', clientState: { mutations: [], queries } } as never
}

describe('query persist filter', () => {
  it('persists config, dashboard, stock, manifests and the order list views', () => {
    expect(isPersistableQueryKey(queryKeys.config.stages(scope))).toBe(true)
    expect(isPersistableQueryKey(queryKeys.config.permissions(scope))).toBe(true)
    expect(isPersistableQueryKey(queryKeys.dashboard.overview(scope, {}))).toBe(true)
    expect(isPersistableQueryKey(queryKeys.stock.list(scope, {}))).toBe(true)
    expect(isPersistableQueryKey(queryKeys.manifests.list(scope, {}))).toBe(true)
    expect(isPersistableQueryKey(queryKeys.orders.list(scope, { page: 1 }))).toBe(true)
    expect(isPersistableQueryKey(queryKeys.orders.counts(scope, {}))).toBe(true)
    expect(isPersistableQueryKey(queryKeys.orders.pickBoard(scope, null))).toBe(true)
    expect(isPersistableQueryKey(queryKeys.orders.expeditionPage(scope))).toBe(true)
    expect(isPersistableQueryKey(queryKeys.orders.shipBadge(scope))).toBe(true)
    expect(isPersistableQueryKey(queryKeys.reports.hub(scope, 'analytics'))).toBe(true)
  })

  it('refetches on mount only data restored from before this page load', () => {
    expect(refetchIfRestored({ state: { dataUpdatedAt: 0 } })).toBe(false)
    expect(refetchIfRestored({ state: { dataUpdatedAt: Date.now() - 60 * 60_000 } })).toBe('always')
    expect(refetchIfRestored({ state: { dataUpdatedAt: Date.now() + 1 } })).toBe(false)
  })

  it('keeps live or sensitive state in memory only', () => {
    expect(isPersistableQueryKey(queryKeys.integrations.connectionStates(scope))).toBe(false)
    expect(isPersistableQueryKey(queryKeys.confirmation.session(scope))).toBe(false)
    expect(isPersistableQueryKey(queryKeys.confirmation.next(scope))).toBe(false)
    expect(isPersistableQueryKey(queryKeys.orders.detail(scope, 'o1'))).toBe(false)
    expect(isPersistableQueryKey(queryKeys.orders.packQueue(scope, null))).toBe(false)
    expect(isPersistableQueryKey(queryKeys.auth.me('token'))).toBe(false)
  })

  it('matches keys to the exact tenant + user', () => {
    expect(isQueryKeyInScope(queryKeys.orders.list(scope, {}), scope)).toBe(true)
    expect(isQueryKeyInScope(queryKeys.orders.list({ userId: 'u2', tenantId: 't1' }, {}), scope)).toBe(false)
    expect(isQueryKeyInScope(queryKeys.orders.list({ userId: 'u1', tenantId: 't2' }, {}), scope)).toBe(false)
  })
})

describe('shouldPersistQuery', () => {
  afterEach(() => setPersistScope(null))

  it('writes nothing while logged out', () => {
    setPersistScope(null)
    expect(shouldPersistQuery({ queryKey: queryKeys.config.stages(scope) })).toBe(false)
  })

  it("never writes another user's or tenant's queries", () => {
    setPersistScope(scope)
    expect(shouldPersistQuery({ queryKey: queryKeys.orders.list(scope, {}) })).toBe(true)
    expect(shouldPersistQuery({ queryKey: queryKeys.orders.list({ userId: 'u2', tenantId: 't1' }, {}) })).toBe(false)
    expect(shouldPersistQuery({ queryKey: queryKeys.orders.list({ userId: 'u1', tenantId: 't2' }, {}) })).toBe(false)
  })
})

describe('capPersistedClient (5 MB cap)', () => {
  it('returns the client untouched when it fits', () => {
    const client = clientOf([queryOf(queryKeys.config.stages(scope))])
    expect(capPersistedClient(client, 10_000)).toBe(client)
  })

  it('drops the largest list first and keeps config', () => {
    const config = queryOf(queryKeys.config.stages(scope), 'x'.repeat(50))
    const smallList = queryOf(queryKeys.orders.counts(scope, {}), 'x'.repeat(100))
    const bigList = queryOf(queryKeys.orders.list(scope, { page: 1 }), 'x'.repeat(1_000))
    const capped = capPersistedClient(clientOf([config, bigList, smallList]), 600)
    expect(capped.clientState.queries).toEqual([config, smallList])
  })

  it('drops config only when nothing else is left to drop', () => {
    const config = queryOf(queryKeys.config.stages(scope), 'x'.repeat(500))
    const capped = capPersistedClient(clientOf([config]), 100)
    expect(capped.clientState.queries).toEqual([])
  })
})

describe('IndexedDB persister', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    setPersistScope(null)
  })

  it('writes after the throttle, restores the same client', async () => {
    const store = memoryStore()
    const persister = createAppQueryPersister(store)!
    setPersistScope(scope)
    const client = clientOf([queryOf(queryKeys.orders.list(scope, { page: 1 }))])
    persister.persistClient(client)
    expect(store.value).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1_100)
    expect(JSON.parse(store.value!).scope).toBe('t1:u1')
    expect(await persister.restoreClient()).toEqual(JSON.parse(JSON.stringify(client)))
  })

  it('does not write when logged out or when the client is empty', async () => {
    const store = memoryStore()
    const persister = createAppQueryPersister(store)!
    persister.persistClient(clientOf([queryOf(queryKeys.orders.list(scope, {}))]))
    setPersistScope(scope)
    persister.persistClient(clientOf([]))
    await vi.advanceTimersByTimeAsync(2_000)
    expect(store.value).toBeUndefined()
  })

  it('a logout during the throttle window cancels the pending write and clears the store', async () => {
    const store = memoryStore()
    const persister = createAppQueryPersister(store)!
    setPersistScope(scope)
    persister.persistClient(clientOf([queryOf(queryKeys.orders.list(scope, {}))]))
    clearPersistedQueryClient()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(store.value).toBeUndefined()
  })

  it('wipes the stored blob on clear', async () => {
    const store = memoryStore()
    createAppQueryPersister(store)
    store.value = '{"scope":"t1:u1","client":{}}'
    clearPersistedQueryClient()
    await vi.advanceTimersByTimeAsync(10)
    expect(store.value).toBeUndefined()
  })
})
