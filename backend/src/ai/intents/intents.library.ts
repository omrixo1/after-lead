import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import { Logger } from '@nestjs/common'

import type { AiDataScopes } from '../ai-access.types'
import type {
  AnswerLang,
  IntentDef,
  IntentLang,
  IntentLibrary,
  IntentScopeKey,
} from './intents.types'

const log = new Logger('AiIntentLibrary')

let cached: IntentLibrary | null = null
/** true once we attempted load (success or soft-fail). */
let loadAttempted = false
let available = false
let loadError: string | null = null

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

/** Candidate paths — dist (__dirname), src (dev), cwd. */
export function intentLibraryCandidatePaths(
  dirname = __dirname,
  cwd = process.cwd(),
): string[] {
  return [
    join(dirname, 'afterlead-ai-intents.json'),
    join(dirname, '..', '..', '..', 'src', 'ai', 'intents', 'afterlead-ai-intents.json'),
    join(cwd, 'dist', 'ai', 'intents', 'afterlead-ai-intents.json'),
    join(cwd, 'src', 'ai', 'intents', 'afterlead-ai-intents.json'),
    join(cwd, 'backend', 'dist', 'ai', 'intents', 'afterlead-ai-intents.json'),
    join(cwd, 'backend', 'src', 'ai', 'intents', 'afterlead-ai-intents.json'),
  ]
}

export function validateIntentLibrary(data: unknown): data is IntentLibrary {
  if (!data || typeof data !== 'object') return false
  const d = data as Record<string, unknown>
  if (!Array.isArray(d.intents) || d.intents.length < 1) return false
  if (!d.conventions || typeof d.conventions !== 'object') return false
  const thr = (d.conventions as { match_threshold?: unknown }).match_threshold
  if (typeof thr !== 'number' || thr <= 0 || thr > 1) return false
  if (!d.fallback || typeof d.fallback !== 'object') return false
  const first = d.intents[0] as Record<string, unknown>
  if (!first?.id || !first?.type || !first?.patterns) return false
  return true
}

function tryRead(path: string): IntentLibrary | null {
  if (!existsSync(path)) return null
  const raw = readFileSync(path, 'utf8')
  const parsed: unknown = JSON.parse(raw)
  if (!validateIntentLibrary(parsed)) {
    throw new Error(`Invalid intent library schema at ${path}`)
  }
  return parsed
}

/**
 * Load once. On failure: log + mark unavailable (LLM fallback).
 * Never throws to callers of getIntentLibrary / listIntents.
 */
export function loadIntentLibrary(): IntentLibrary | null {
  if (loadAttempted) return cached
  loadAttempted = true
  const paths = intentLibraryCandidatePaths()
  for (const path of paths) {
    try {
      const lib = tryRead(path)
      if (!lib) continue
      cached = lib
      available = true
      loadError = null
      log.log(`Intent library loaded (${lib.intents.length} intents) from ${path}`)
      return cached
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      // Only keep last failure detail (avoid leaking every path in logs repeatedly)
      loadError = msg
      log.warn(`Intent library candidate failed: ${msg}`)
    }
  }
  available = false
  cached = null
  log.error(
    `Intent fast-path disabled — library unavailable (${loadError ?? 'ENOENT'}). Assistant continues via LLM.`,
  )
  return null
}

/** Eager startup load — call from module/onModuleInit. */
export function ensureIntentLibraryLoaded(): {
  ok: boolean
  error: string | null
  intentCount: number
} {
  const lib = loadIntentLibrary()
  return {
    ok: available,
    error: loadError,
    intentCount: lib?.intents.length ?? 0,
  }
}

export function isIntentLibraryAvailable(): boolean {
  if (!loadAttempted) loadIntentLibrary()
  return available
}

export function getIntentLibraryLoadError(): string | null {
  return loadError
}

/** Test helper — reload after mutating JSON in tests. */
export function resetIntentLibraryCache() {
  cached = null
  loadAttempted = false
  available = false
  loadError = null
}

export function listIntents(): IntentDef[] {
  return loadIntentLibrary()?.intents ?? []
}

export function getIntentById(id: string): IntentDef | undefined {
  return loadIntentLibrary()?.intents.find((i) => i.id === id)
}

export function matchThreshold(): number {
  return loadIntentLibrary()?.conventions.match_threshold ?? 0.82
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
