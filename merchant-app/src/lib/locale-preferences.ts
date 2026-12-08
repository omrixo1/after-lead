import { readAppearanceCache, persistAppearanceCache } from '@/lib/appearance'
import { storageSet } from '@/lib/storage'
import type { UserPreferences } from '@/lib/me-api'
import { getPreferences, patchPreferences } from '@/lib/me-api'
import { sessionCacheGet, sessionCacheSet } from '@/lib/session-data-cache'

export const PREFS_CACHE_NS = 'settings-prefs'
export const PREFS_CACHE_KEY = 'me'

export type AppLocale = 'fr' | 'en' | 'ar'

export const APP_LOCALE_OPTIONS: {
  value: AppLocale
  label: string
  short: string
}[] = [
  { value: 'fr', label: 'Français', short: 'Fr' },
  { value: 'en', label: 'English', short: 'En' },
  { value: 'ar', label: 'العربية', short: 'Ar' },
]

export const LOCALE_PREFS_CHANGED = 'erp-locale-prefs-changed'

export function normalizeAppLocale(raw: string | null | undefined): AppLocale {
  if (raw === 'en' || raw === 'ar') return raw
  return 'fr'
}

export function applyLocaleAndTimezoneFromPrefs(
  prefs: Pick<UserPreferences, 'locale' | 'timezone'> | null | undefined,
) {
  if (typeof document === 'undefined') return
  const locale = normalizeAppLocale(prefs?.locale)
  document.documentElement.lang = locale
  document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr'
  const tz = prefs?.timezone?.trim() || 'Europe/Paris'
  try {
    storageSet('preferredTimezone', tz)
  } catch {
    // quota / navigation privée
  }
}

export function notifyLocalePrefsChanged(prefs: UserPreferences) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(LOCALE_PREFS_CHANGED, { detail: prefs }))
}

/**
 * Langue connue sans réseau : préférences de la session, sinon la dernière langue
 * persistée (cache apparence, localStorage) — évite le français au rechargement
 * le temps que /users/me/preferences réponde.
 */
export function readCachedLocale(): AppLocale {
  const cached = sessionCacheGet<UserPreferences>(PREFS_CACHE_NS, PREFS_CACHE_KEY)
  if (cached?.locale) return normalizeAppLocale(cached.locale)
  return normalizeAppLocale(readAppearanceCache().user.locale)
}

function rememberLocale(locale: string | null | undefined) {
  const cache = readAppearanceCache()
  const next = normalizeAppLocale(locale)
  if (cache.user.locale === next) return
  persistAppearanceCache({ workspace: cache.workspace, user: { ...cache.user, locale: next } })
}

export async function persistUserLocale(token: string, locale: AppLocale): Promise<UserPreferences> {
  const next = await patchPreferences(token, { locale })
  sessionCacheSet(PREFS_CACHE_NS, PREFS_CACHE_KEY, next)
  applyLocaleAndTimezoneFromPrefs(next)
  notifyLocalePrefsChanged(next)
  // Garde appearance.locale aligné (même source que prefs.locale).
  rememberLocale(next.locale)
  return next
}

/** Déduplique StrictMode / double mount (évite 2× /users/me/preferences). */
const prefsInflight = new Map<string, Promise<AppLocale>>()

export async function ensureLocalePrefsLoaded(token: string): Promise<AppLocale> {
  const cached = sessionCacheGet<UserPreferences>(PREFS_CACHE_NS, PREFS_CACHE_KEY)
  if (cached) {
    applyLocaleAndTimezoneFromPrefs(cached)
    notifyLocalePrefsChanged(cached)
    return normalizeAppLocale(cached.locale)
  }
  const existing = prefsInflight.get(token)
  if (existing) return existing

  const pending = (async (): Promise<AppLocale> => {
    try {
      const prefs = await getPreferences(token)
      sessionCacheSet(PREFS_CACHE_NS, PREFS_CACHE_KEY, prefs)
      rememberLocale(prefs.locale)
      applyLocaleAndTimezoneFromPrefs(prefs)
      notifyLocalePrefsChanged(prefs)
      return normalizeAppLocale(prefs.locale)
    } catch {
      return readCachedLocale()
    } finally {
      prefsInflight.delete(token)
    }
  })()
  prefsInflight.set(token, pending)
  return pending
}
