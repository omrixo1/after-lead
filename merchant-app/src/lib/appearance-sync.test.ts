// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  APPEARANCE_CACHE_KEY,
  persistAppearanceCache,
  readAppearanceCache,
} from '@/lib/appearance'
import {
  ensureAppearanceLoaded,
  preferLocalTheme,
  resetAppearanceSync,
} from '@/lib/appearance-sync'

vi.mock('@/lib/me-api', () => ({
  getPreferences: vi.fn(),
  getWorkspaceAppearance: vi.fn(),
}))

vi.mock('@/lib/i18n', () => ({
  setAppLocale: vi.fn(),
}))

import { getPreferences, getWorkspaceAppearance } from '@/lib/me-api'

describe('preferLocalTheme', () => {
  it('keeps explicit local light/dark over any server value', () => {
    expect(preferLocalTheme('dark', 'light')).toBe('light')
    expect(preferLocalTheme('system', 'dark')).toBe('dark')
    expect(preferLocalTheme(undefined, 'light')).toBe('light')
  })

  it('falls back to server when local is system or absent', () => {
    expect(preferLocalTheme('dark', 'system')).toBe('dark')
    expect(preferLocalTheme('light', undefined)).toBe('light')
    expect(preferLocalTheme(undefined, undefined)).toBeUndefined()
  })
})

describe('ensureAppearanceLoaded', () => {
  beforeEach(() => {
    window.localStorage.clear()
    document.documentElement.classList.remove('dark')
    resetAppearanceSync()
    vi.mocked(getPreferences).mockReset()
    vi.mocked(getWorkspaceAppearance).mockReset()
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

  it('does not re-fetch on second call (AppShell remount after AI)', async () => {
    vi.mocked(getPreferences).mockResolvedValue({
      weeklyDigest: true,
      securityAlerts: true,
      locale: 'fr',
      timezone: 'Europe/Paris',
      fontScale: 'normal',
      cardDensity: 'comfortable',
      sidebarSize: 'normal',
      contentWidth: 'wide',
      appearance: { theme: 'system' },
      navState: {},
      clientPrefs: {},
      clientPrefsEnabled: true,
      selectedBoutiqueId: null,
    })
    vi.mocked(getWorkspaceAppearance).mockResolvedValue({ appearance: {} })

    await ensureAppearanceLoaded('tok')
    await ensureAppearanceLoaded('tok')

    expect(getPreferences).toHaveBeenCalledTimes(1)
  })

  it('keeps local light when server still says system/dark (OS dark)', async () => {
    persistAppearanceCache({ workspace: {}, user: { theme: 'light', locale: 'fr' } })
    vi.mocked(getPreferences).mockResolvedValue({
      weeklyDigest: true,
      securityAlerts: true,
      locale: 'fr',
      timezone: 'Europe/Paris',
      fontScale: 'normal',
      cardDensity: 'comfortable',
      sidebarSize: 'normal',
      contentWidth: 'wide',
      appearance: { theme: 'dark' },
      navState: {},
      clientPrefs: {},
      clientPrefsEnabled: true,
      selectedBoutiqueId: null,
    })
    vi.mocked(getWorkspaceAppearance).mockResolvedValue({ appearance: {} })

    await ensureAppearanceLoaded('tok-light')

    expect(readAppearanceCache().user.theme).toBe('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(JSON.parse(window.localStorage.getItem(APPEARANCE_CACHE_KEY) ?? '{}').user.theme).toBe(
      'light',
    )
  })
})
