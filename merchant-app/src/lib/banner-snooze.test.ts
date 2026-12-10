import { afterEach, describe, expect, it } from 'vitest'

import {
  bannerDayKey,
  bannerFingerprint,
  bannerTomorrowKey,
  clearBannerSnooze,
  isBannerSnoozed,
  snoozeBanner,
} from '@/lib/banner-snooze'
import { setStorageIdentity, storageRemove } from '@/lib/storage'

describe('banner-snooze', () => {
  afterEach(() => {
    setStorageIdentity({ userId: 'u1', tenantId: 't1' })
    storageRemove('bannerSnooze')
  })

  it('fingerprints ids order-independently', () => {
    expect(bannerFingerprint(['b', 'a'])).toBe(bannerFingerprint(['a', 'b']))
  })

  it('snoozes until tomorrow and wakes on new fingerprint', () => {
    setStorageIdentity({ userId: 'u1', tenantId: 't1' })
    const now = new Date('2026-12-10T15:00:00.000Z')
    snoozeBanner('overdue', 'a|b', now)
    expect(isBannerSnoozed('overdue', 'a|b', now)).toBe(true)
    expect(isBannerSnoozed('overdue', 'a|b|c', now)).toBe(false)
    const tomorrow = new Date('2026-12-11T10:00:00.000Z')
    // untilDay is tomorrow key relative to snooze moment; at tomorrow morning untilDay <= today → not snoozed
    expect(bannerTomorrowKey(now)).toBe(bannerDayKey(tomorrow))
    expect(isBannerSnoozed('overdue', 'a|b', tomorrow)).toBe(false)
    clearBannerSnooze('overdue')
    expect(isBannerSnoozed('overdue', 'a|b', now)).toBe(false)
  })
})
