'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import {
  getDictionary,
  loadDictionary,
  preloadDictionary,
  type Dictionary,
  type Locale,
} from '@/lib/i18n'
import { isLowPowerDevice } from '@/lib/landing-perf'
import {
  applyPreferences,
  DEFAULT_PREFERENCES,
  getSystemTheme,
  readPreferences,
  resolveTheme,
  writePreferences,
  type Theme,
  type ThemePreference,
} from '@/lib/preferences'

type PreferencesContextValue = {
  locale: Locale
  t: Dictionary
  setLocale: (locale: Locale) => void
  theme: Theme
  preference: ThemePreference
  setTheme: (preference: ThemePreference) => void
  toggleTheme: () => void
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null)

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(DEFAULT_PREFERENCES.theme)
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_PREFERENCES.locale)
  const [systemTheme, setSystemTheme] = useState<Theme>('dark')
  const [t, setT] = useState<Dictionary>(() => getDictionary(DEFAULT_PREFERENCES.locale))

  const theme = useMemo(
    () => (preference === 'system' ? systemTheme : resolveTheme(preference)),
    [preference, systemTheme],
  )

  useEffect(() => {
    const prefs = readPreferences()
    setPreferenceState(prefs.theme)
    setLocaleState(prefs.locale)
    setSystemTheme(getSystemTheme())

    if (prefs.locale === 'fr') {
      setT(getDictionary('fr'))
      const preloadOthers = () => {
        if (isLowPowerDevice()) return
        preloadDictionary('en')
        preloadDictionary('ar')
      }
      const ric = window.requestIdleCallback
      const idleTimeout = isLowPowerDevice() ? 12000 : 4000
      if (typeof ric === 'function') {
        ric.call(window, preloadOthers, { timeout: idleTimeout })
      } else {
        window.setTimeout(preloadOthers, isLowPowerDevice() ? 8000 : 2000)
      }
      return
    }

    void loadDictionary(prefs.locale).then(setT)
  }, [])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const onChange = () => {
      setSystemTheme(getSystemTheme())
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    applyPreferences({ theme: preference, locale })
  }, [preference, systemTheme, locale])

  const setTheme = useCallback((next: ThemePreference) => {
    setPreferenceState(next)
    writePreferences({ theme: next })
  }, [])

  const toggleTheme = useCallback(() => {
    setPreferenceState((current) => {
      const resolved = resolveTheme(current)
      const next: ThemePreference = resolved === 'dark' ? 'light' : 'dark'
      writePreferences({ theme: next })
      return next
    })
  }, [])

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next)
    writePreferences({ locale: next })

    const cached = getDictionary(next)
    if (cached.locale === next) {
      setT(cached)
      return
    }

    void loadDictionary(next).then(setT)
  }, [])

  const value = useMemo(
    () => ({ locale, t, setLocale, theme, preference, setTheme, toggleTheme }),
    [locale, t, setLocale, theme, preference, setTheme, toggleTheme],
  )

  return (
    <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
  )
}

function usePreferencesContext() {
  const ctx = useContext(PreferencesContext)
  if (!ctx) {
    throw new Error('usePreferences must be used within PreferencesProvider')
  }
  return ctx
}

export function useLocale() {
  const { locale, t, setLocale } = usePreferencesContext()
  return { locale, t, setLocale }
}

export function useTheme() {
  const { theme, preference, setTheme, toggleTheme } = usePreferencesContext()
  return { theme, preference, setTheme, toggleTheme }
}

/** @deprecated Utiliser PreferencesProvider */
export const LocaleProvider = PreferencesProvider
/** @deprecated Utiliser PreferencesProvider */
export const ThemeProvider = PreferencesProvider
