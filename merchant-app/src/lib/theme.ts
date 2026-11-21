// i18n-ignore-file — matchMedia query string + theme API; no user-visible copy.
/**
 * Theme API for the topbar toggle.
 *
 * Single source of truth = appearance preference (`light` | `dark` | `system`)
 * in `erp_appearance_v1` / server prefs. This module never invents a second
 * theme store — it only reads/writes through appearance.
 *
 * AI, drawers, dialogs, Scanner must NOT call these writers.
 */
import {
  applyAppearance,
  cachedAppearance,
  mergeAppearance,
  persistAppearanceCache,
  readAppearanceCache,
  resolveTheme,
  type AppearanceTheme,
} from '@/lib/appearance'

export type ThemeMode = 'light' | 'dark'

const listeners = new Set<() => void>()

function emit() {
  for (const fn of listeners) fn()
}

export function subscribeTheme(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

function systemDarkNow(): boolean {
  if (typeof window === 'undefined') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

/** Stored preference (may be `system`). */
export function getThemePreference(): AppearanceTheme {
  return cachedAppearance().theme
}

/** Resolved light/dark for UI (sun/moon) and `html.dark`. */
export function getThemeMode(): ThemeMode {
  return resolveTheme(getThemePreference(), systemDarkNow())
}

/** Apply current appearance cache to `<html>` (idempotent). */
export function applyThemeFromStorage() {
  applyAppearance(cachedAppearance())
  emit()
}

/**
 * Set the user theme preference and apply immediately.
 * Writers: ThemeToggle + Réglages → Apparence only. AI/drawers must not call this.
 * Local cache is the live SoT; ensureAppearanceLoaded prefers this over server.
 */
export function setThemePreference(theme: AppearanceTheme) {
  if (typeof window === 'undefined') return
  const cache = readAppearanceCache()
  const user = { ...cache.user, theme }
  persistAppearanceCache({ workspace: cache.workspace, user })
  applyAppearance(mergeAppearance(cache.workspace, user))
  emit()
}

/** @deprecated Prefer setThemePreference — kept for binary callers. */
export function setThemeMode(mode: ThemeMode) {
  setThemePreference(mode)
}

/** Toggle between resolved light and dark (writes an explicit preference). */
export function toggleTheme() {
  setThemePreference(getThemeMode() === 'dark' ? 'light' : 'dark')
}

/** Call once on app boot (main already calls applyAppearance). */
export function initTheme() {
  if (typeof window === 'undefined') return
  applyThemeFromStorage()
  // Keep “system” in sync when OS preference changes.
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  const onChange = () => {
    if (getThemePreference() !== 'system') return
    applyThemeFromStorage()
  }
  if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onChange)
  else mq.addListener(onChange)
}
