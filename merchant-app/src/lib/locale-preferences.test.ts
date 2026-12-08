// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'

import { persistAppearanceCache } from './appearance'
import { PREFS_CACHE_KEY, PREFS_CACHE_NS, readCachedLocale } from './locale-preferences'
import { sessionCacheSet } from './session-data-cache'
import { __storageTestReset, storageRemove } from './storage'

describe('readCachedLocale', () => {
  beforeEach(() => {
    __storageTestReset()
    storageRemove('appearance')
  })

  it('falls back to the persisted locale after a reload (no session prefs yet)', () => {
    persistAppearanceCache({ workspace: {}, user: { locale: 'en' } })
    expect(readCachedLocale()).toBe('en')
  })

  it('defaults to French when nothing is known', () => {
    expect(readCachedLocale()).toBe('fr')
  })

  it('prefers the session preferences over the persisted cache', () => {
    persistAppearanceCache({ workspace: {}, user: { locale: 'en' } })
    sessionCacheSet(PREFS_CACHE_NS, PREFS_CACHE_KEY, { locale: 'ar' })
    expect(readCachedLocale()).toBe('ar')
  })
})
