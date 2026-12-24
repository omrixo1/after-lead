// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { isSenderAddressComplete } from '@afterlead/shared'
import {
  dismissSenderAddressBanner,
  isSenderAddressBannerDismissed,
  SENDER_ADDRESS_BANNER_MS,
} from '@/lib/sender-address'
import { __storageFlushPending, __storageTestReset, setStorageIdentity, storageRemove } from '@/lib/storage'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  __storageTestReset()
  setStorageIdentity({ userId: 'u1', tenantId: 't1' })
})

afterEach(() => {
  storageRemove('senderAddressBannerDismissedAt')
  __storageFlushPending()
  __storageTestReset()
  vi.useRealTimers()
})

describe('isSenderAddressComplete', () => {
  it('is true with gouvernorat + délégation and no street', () => {
    expect(isSenderAddressComplete({ governorate: 'Tunis', city: 'Bab Bhar', address: '' })).toBe(true)
    expect(isSenderAddressComplete({ governorate: 'Tunis', city: 'Bab Bhar', address: null })).toBe(true)
  })

  it('is false without gouvernorat or délégation', () => {
    expect(isSenderAddressComplete(null)).toBe(false)
    expect(isSenderAddressComplete({ governorate: 'Tunis', city: '', address: '12 rue' })).toBe(false)
    expect(isSenderAddressComplete({ governorate: '', city: 'Bab Bhar', address: '12 rue' })).toBe(false)
  })
})

describe('sender-address banner dismiss', () => {
  it('hides for 24h per user, then comes back', () => {
    const t0 = Date.parse('2026-12-24T10:00:00.000Z')
    vi.useFakeTimers()
    vi.setSystemTime(t0)
    expect(isSenderAddressBannerDismissed()).toBe(false)
    dismissSenderAddressBanner()
    expect(isSenderAddressBannerDismissed()).toBe(true)

    vi.setSystemTime(t0 + SENDER_ADDRESS_BANNER_MS - 1)
    expect(isSenderAddressBannerDismissed()).toBe(true)

    vi.setSystemTime(t0 + SENDER_ADDRESS_BANNER_MS + 1)
    expect(isSenderAddressBannerDismissed()).toBe(false)
  })

  it('is scoped to the current user', () => {
    dismissSenderAddressBanner()
    __storageFlushPending()
    expect(isSenderAddressBannerDismissed()).toBe(true)
    setStorageIdentity({ userId: 'u2', tenantId: 't1' })
    expect(isSenderAddressBannerDismissed()).toBe(false)
    setStorageIdentity({ userId: 'u1', tenantId: 't1' })
    expect(isSenderAddressBannerDismissed()).toBe(true)
  })
})
