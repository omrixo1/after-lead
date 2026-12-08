// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  __storageFlushPending,
  __storageTestReset,
  physicalKey,
  setStorageIdentity,
  storageGet,
  storageSet,
} from '@/lib/storage'
import { getRegistryEntry, STORAGE_REGISTRY } from '@/lib/storage-registry'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  __storageTestReset()
  setStorageIdentity({ userId: null, tenantId: null })
})

afterEach(() => {
  __storageFlushPending()
  __storageTestReset()
})

describe('storage module', () => {
  it('drops corrupt JSON', () => {
    const entry = getRegistryEntry('ordersPageSize')!
    const key = physicalKey(entry, {})
    localStorage.setItem(key, '{not-json')
    expect(storageGet('ordersPageSize')).toBe(25)
    expect(localStorage.getItem(key)).toBeNull()
  })

  it('drops wrong schema and stale registry version', () => {
    const entry = getRegistryEntry('kpiPeriod')!
    setStorageIdentity({ userId: 'u1' })
    const key = physicalKey(entry, { userId: 'u1' })
    localStorage.setItem(key, JSON.stringify({ v: entry.version, savedAt: Date.now(), data: 'bogus' }))
    expect(storageGet('kpiPeriod')).toBe('today')
    expect(localStorage.getItem(key)).toBeNull()

    __storageTestReset()
    setStorageIdentity({ userId: 'u1' })
    localStorage.setItem(key, JSON.stringify({ v: 0, savedAt: Date.now(), data: '7d' }))
    expect(storageGet('kpiPeriod')).toBe('today')
    expect(localStorage.getItem(key)).toBeNull()
  })

  it('drops TTL-expired envelopes', () => {
    const entry = getRegistryEntry('chunkReload')!
    const key = physicalKey(entry, {})
    const now = 1_700_000_000_000
    vi.spyOn(Date, 'now').mockReturnValue(now)
    sessionStorage.setItem(
      key,
      JSON.stringify({ v: entry.version, savedAt: now - entry.ttlMs! - 1, data: '1' }),
    )
    expect(storageGet('chunkReload')).toBeNull()
    expect(sessionStorage.getItem(key)).toBeNull()
    vi.restoreAllMocks()
  })

  it('scopes user keys by userId', () => {
    setStorageIdentity({ userId: 'alice' })
    storageSet('kpiPeriod', '7d')
    __storageFlushPending()
    setStorageIdentity({ userId: 'bob' })
    expect(storageGet('kpiPeriod')).toBe('today')
    storageSet('kpiPeriod', '30d')
    __storageFlushPending()
    setStorageIdentity({ userId: 'alice' })
    expect(storageGet('kpiPeriod')).toBe('7d')
    const entry = STORAGE_REGISTRY.kpiPeriod
    expect(localStorage.getItem(physicalKey(entry, { userId: 'alice' }))).toContain('"7d"')
    expect(localStorage.getItem(physicalKey(entry, { userId: 'bob' }))).toContain('"30d"')
  })

  it('coalesces writes to one storage set per key per frame', () => {
    const setItem = vi.spyOn(window.localStorage, 'setItem')
    storageSet('ordersPageSize', 10)
    storageSet('ordersPageSize', 20)
    storageSet('ordersPageSize', 30)
    expect(setItem).not.toHaveBeenCalled()
    __storageFlushPending()
    const entry = getRegistryEntry('ordersPageSize')!
    const key = physicalKey(entry, {})
    const callsForKey = setItem.mock.calls.filter((c) => c[0] === key)
    expect(callsForKey).toHaveLength(1)
    expect(storageGet('ordersPageSize')).toBe(30)
    setItem.mockRestore()
  })
})