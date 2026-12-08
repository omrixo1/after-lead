// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  APPEARANCE_CACHE_KEY,
  applyAppearance,
  mergeAppearance,
  persistAppearanceCache,
} from '@/lib/appearance'
import { getThemeMode, getThemePreference, setThemePreference } from '@/lib/theme'

describe('theme preference (single source of truth)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    document.documentElement.classList.remove('dark')
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('dark'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('setThemePreference(light) updates appearance cache and clears dark class even if OS is dark', () => {
    persistAppearanceCache({ workspace: {}, user: { theme: 'system' } })
    applyAppearance(mergeAppearance({}, { theme: 'system' }))
    expect(document.documentElement.classList.contains('dark')).toBe(true)

    setThemePreference('light')
    expect(getThemePreference()).toBe('light')
    expect(getThemeMode()).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)

    const raw = JSON.parse(window.localStorage.getItem(APPEARANCE_CACHE_KEY) ?? '{}') as {
      user?: { theme?: string }
    }
    expect(raw.user?.theme).toBe('light')
  })

  it('does not leave a separate erp_theme_v1 that fights appearance', () => {
    setThemePreference('dark')
    expect(getThemePreference()).toBe('dark')
    // Legacy key may exist from migration but live preference comes from appearance cache.
    setThemePreference('light')
    expect(getThemePreference()).toBe('light')
    expect(JSON.parse(window.localStorage.getItem(APPEARANCE_CACHE_KEY) ?? '{}').user?.theme).toBe('light')
  })

  it('re-applying cached appearance after overlay remount keeps light', () => {
    setThemePreference('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    // Simulate LanguageMenu / ensureAppearanceLoaded applying cache again
    applyAppearance(mergeAppearance({}, { theme: getThemePreference() }))
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(getThemePreference()).toBe('light')
  })
})

