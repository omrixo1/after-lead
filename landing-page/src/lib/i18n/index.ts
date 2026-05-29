import { fr } from './fr'
import { DEFAULT_LOCALE, type Dictionary, type Locale } from './types'

export { DEFAULT_LOCALE, LOCALES, isLocale } from './types'
export type { Dictionary, Locale } from './types'

/** @deprecated Utiliser PREFS_STORAGE_KEY dans lib/preferences */
export const LOCALE_STORAGE_KEY = 'afterlead-landing-locale'

const dictionaryCache = new Map<Locale, Dictionary>([['fr', fr]])

const dictionaryLoaders: Record<Exclude<Locale, 'fr'>, () => Promise<Dictionary>> = {
  en: () => import('./en').then((m) => m.en),
  ar: () => import('./ar').then((m) => m.ar),
}

/** Lecture synchrone — retourne le cache ou le français par défaut. */
export function getDictionary(locale: Locale): Dictionary {
  return dictionaryCache.get(locale) ?? fr
}

/** Charge et met en cache un dictionnaire (no-op si déjà en cache). */
export async function loadDictionary(locale: Locale): Promise<Dictionary> {
  const cached = dictionaryCache.get(locale)
  if (cached) return cached

  if (locale === 'fr') {
    dictionaryCache.set('fr', fr)
    return fr
  }

  const dictionary = await dictionaryLoaders[locale]()
  dictionaryCache.set(locale, dictionary)
  return dictionary
}

/** Précharge un dictionnaire en arrière-plan. */
export function preloadDictionary(locale: Locale) {
  if (dictionaryCache.has(locale)) return
  void loadDictionary(locale)
}

export function applyLocale(locale: Locale) {
  const root = document.documentElement
  root.lang = locale
  root.dir = locale === 'ar' ? 'rtl' : 'ltr'
}
