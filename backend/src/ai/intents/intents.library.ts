import { readFileSync } from 'fs'
import { join } from 'path'

import type { AiDataScopes } from '../ai-access.types'
import type {
  AnswerLang,
  IntentDef,
  IntentLang,
  IntentLibrary,
  IntentScopeKey,
} from './intents.types'

let cached: IntentLibrary | null = null

export const INTENT_SCOPE_TO_ACCESS: Record<
  IntentScopeKey,
  (scopes: AiDataScopes) => boolean
> = {
  aide: (s) => s.help,
  commandes: (s) => s.orders !== 'none',
  clients: (s) => s.clients === 'masked' || s.clients === 'visible',
  produits_stock: (s) => s.productsStock,
  analytique: (s) => s.analytics !== 'none',
  livraison: (s) => s.delivery,
  finance: (s) => s.finance,
  salaires: (s) => s.salaries,
  reglages: (s) => s.settings,
}

export function scopeAllowed(
  scope: IntentScopeKey,
  scopes: AiDataScopes,
): boolean {
  return INTENT_SCOPE_TO_ACCESS[scope]?.(scopes) ?? false
}

export function loadIntentLibrary(): IntentLibrary {
  if (cached) return cached
  const raw = readFileSync(
    join(__dirname, 'afterlead-ai-intents.json'),
    'utf8',
  )
  cached = JSON.parse(raw) as IntentLibrary
  return cached
}

/** Test helper — reload after mutating JSON in tests. */
export function resetIntentLibraryCache() {
  cached = null
}

export function listIntents(): IntentDef[] {
  return loadIntentLibrary().intents
}

export function getIntentById(id: string): IntentDef | undefined {
  return loadIntentLibrary().intents.find((i) => i.id === id)
}

export function matchThreshold(): number {
  return loadIntentLibrary().conventions.match_threshold ?? 0.82
}

export function pickAnswerLang(
  userLocale: AnswerLang,
  matchedPatternLang: IntentLang,
): AnswerLang {
  if (userLocale === 'en' || userLocale === 'fr' || userLocale === 'ar') {
    return userLocale
  }
  if (matchedPatternLang === 'en') return 'en'
  if (matchedPatternLang === 'ar' || matchedPatternLang === 'darija') return 'ar'
  return 'fr'
}

export function resolvePeriodToken(
  raw: unknown,
  question: string,
  defaultPeriod = 'today',
): string {
  const q = question.toLowerCase()
  if (/\b(aujourd'?hui|today|lyoum|اليوم)\b/i.test(q)) return 'today'
  if (/\b(7\s*j|7d|semaine|week|this week)\b/i.test(q)) return '7d'
  if (/\b(30\s*j|30d|mois|month|this month)\b/i.test(q)) return '30d'
  if (/\b(mois dernier|last month)\b/i.test(q)) return 'lastMonth'

  if (typeof raw !== 'string') return defaultPeriod
  const m = raw.match(/^\{period(?::([^}]+))?\}$/)
  if (m) return m[1] || defaultPeriod
  return raw || defaultPeriod
}

export function periodToPreset(
  period: string,
): 'today' | '7d' | '30d' | 'month' | 'lastMonth' {
  if (period === 'today') return 'today'
  if (period === '7d' || period === 'week') return '7d'
  if (period === 'month') return 'month'
  if (period === 'lastMonth') return 'lastMonth'
  return '30d'
}
