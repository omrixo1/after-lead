import { DEFAULT_LOCALE, isLocale, type Locale } from '@/lib/i18n/types'

export const PREFS_STORAGE_KEY = 'afterlead-landing-prefs'

/** @deprecated Migré vers PREFS_STORAGE_KEY */
export const THEME_STORAGE_KEY = 'afterlead-landing-theme'
/** @deprecated Migré vers PREFS_STORAGE_KEY */
export const LOCALE_STORAGE_KEY = 'afterlead-landing-locale'

export type Theme = 'dark' | 'light'
export type ThemePreference = 'system' | Theme

export type Preferences = {
  theme: ThemePreference
  locale: Locale
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'system',
  locale: DEFAULT_LOCALE,
}

declare global {
  interface Window {
    __AFTERLEAD_PREFS__?: Preferences
  }
}

let memoryCache: Preferences | null = null

function normalizePreferences(raw: unknown): Preferences {
  const prefs = { ...DEFAULT_PREFERENCES }
  if (!raw || typeof raw !== 'object') return prefs

  const data = raw as Partial<Preferences>
  if (data.theme === 'light' || data.theme === 'dark' || data.theme === 'system') {
    prefs.theme = data.theme
  }
  if (isLocale(data.locale)) {
    prefs.locale = data.locale
  }
  return prefs
}

function readLegacyPreferences(): Partial<Preferences> {
  if (typeof window === 'undefined') return {}

  const partial: Partial<Preferences> = {}

  try {
    const oldTheme = localStorage.getItem(THEME_STORAGE_KEY)
    if (oldTheme === 'light' || oldTheme === 'dark' || oldTheme === 'system') {
      partial.theme = oldTheme
      localStorage.removeItem(THEME_STORAGE_KEY)
    }

    const oldLocale = localStorage.getItem(LOCALE_STORAGE_KEY)
    if (isLocale(oldLocale)) {
      partial.locale = oldLocale
      localStorage.removeItem(LOCALE_STORAGE_KEY)
    }
  } catch {
    /* ignore */
  }

  return partial
}

export function getSystemTheme(): Theme {
  if (typeof window === 'undefined') return 'dark'
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

export function resolveTheme(preference: ThemePreference): Theme {
  if (preference === 'light') return 'light'
  if (preference === 'dark') return 'dark'
  return getSystemTheme()
}

export function applyPreferences(prefs: Preferences) {
  if (typeof document === 'undefined') return

  const root = document.documentElement
  const resolved = resolveTheme(prefs.theme)
  root.classList.remove('light', 'dark')
  root.classList.add(resolved)

  root.lang = prefs.locale
  root.dir = prefs.locale === 'ar' ? 'rtl' : 'ltr'
}

export function readPreferences(): Preferences {
  if (memoryCache) return memoryCache

  if (typeof window === 'undefined') return DEFAULT_PREFERENCES

  if (window.__AFTERLEAD_PREFS__) {
    memoryCache = normalizePreferences(window.__AFTERLEAD_PREFS__)
    return memoryCache
  }

  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY)
    if (raw) {
      memoryCache = normalizePreferences(JSON.parse(raw))
      window.__AFTERLEAD_PREFS__ = memoryCache
      return memoryCache
    }
  } catch {
    /* ignore */
  }

  const legacy = readLegacyPreferences()
  memoryCache = normalizePreferences({ ...DEFAULT_PREFERENCES, ...legacy })
  window.__AFTERLEAD_PREFS__ = memoryCache

  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(memoryCache))
  } catch {
    /* ignore */
  }

  return memoryCache
}

export function writePreferences(patch: Partial<Preferences>): Preferences {
  const next = normalizePreferences({ ...readPreferences(), ...patch })
  memoryCache = next
  window.__AFTERLEAD_PREFS__ = next

  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }

  applyPreferences(next)
  return next
}

export function readInitialPreferences(): Preferences {
  if (typeof window !== 'undefined' && window.__AFTERLEAD_PREFS__) {
    return normalizePreferences(window.__AFTERLEAD_PREFS__)
  }
  return DEFAULT_PREFERENCES
}

export const preferencesInitScript = `(function(){try{var k='${PREFS_STORAGE_KEY}';var d=null;try{d=JSON.parse(localStorage.getItem(k)||'null')}catch(e){}var theme='system',locale='${DEFAULT_LOCALE}';if(d&&typeof d==='object'){if(d.theme==='light'||d.theme==='dark'||d.theme==='system')theme=d.theme;if(d.locale==='en'||d.locale==='ar'||d.locale==='fr')locale=d.locale}else{var ot=localStorage.getItem('${THEME_STORAGE_KEY}');if(ot==='light'||ot==='dark'||ot==='system')theme=ot;var ol=localStorage.getItem('${LOCALE_STORAGE_KEY}');if(ol==='en'||ol==='ar'||ol==='fr')locale=ol;var merged=JSON.stringify({theme:theme,locale:locale});localStorage.setItem(k,merged);if(ot)localStorage.removeItem('${THEME_STORAGE_KEY}');if(ol)localStorage.removeItem('${LOCALE_STORAGE_KEY}')}window.__AFTERLEAD_PREFS__={theme:theme,locale:locale};var r=document.documentElement;r.classList.remove('light','dark');var resolved=theme==='system'?(window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):theme;r.classList.add(resolved);r.lang=locale;r.dir=locale==='ar'?'rtl':'ltr';var lite=false;try{if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)lite=true;else if(window.matchMedia('(max-width: 767px)').matches)lite=true;else if(window.matchMedia('(hover: none) and (pointer: coarse)').matches)lite=true;else{var ua=navigator.userAgent;var ios=/iPad|iPhone|iPod/.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);var safari=/Safari/i.test(ua)&&!/Chrome|CriOS|Chromium|Edg|OPR|FxiOS|Android/i.test(ua);if(ios||safari)lite=true}}catch(e2){}if(lite)r.setAttribute('data-landing-perf','lite')}catch(e){}})();`
