import type { AiDataScopes } from '../ai-access.types'
import {
  getIntentById,
  listIntents,
  loadIntentLibrary,
  matchThreshold,
  scopeAllowed,
} from './intents.library'
import { bestScoreAgainstPatterns } from './intents.score'
import type {
  IntentDef,
  IntentLang,
  IntentMatchResult,
  IntentRole,
} from './intents.types'

function applyOverrides(
  intent: IntentDef,
  overrides?: Record<
    string,
    {
      enabled?: boolean
      patterns?: Partial<Record<IntentLang, string[]>>
      answer?: IntentDef['answer']
      template?: IntentDef['template']
    }
  >,
): IntentDef | null {
  const o = overrides?.[intent.id]
  if (o?.enabled === false) return null
  if (!o) return intent
  return {
    ...intent,
    patterns: o.patterns ? { ...intent.patterns, ...o.patterns } : intent.patterns,
    answer: o.answer ? { ...intent.answer, ...o.answer } : intent.answer,
    template: o.template
      ? { ...intent.template, ...o.template }
      : intent.template,
    enabled: o.enabled ?? intent.enabled,
  }
}

function roleAllowed(intent: IntentDef, role: string | null): boolean {
  const r = String(role ?? '').toUpperCase() as IntentRole
  return intent.roles.includes(r)
}

export function matchIntent(
  query: string,
  opts: {
    role: string | null
    scopes: AiDataScopes
    disabledIds?: Set<string>
    overrides?: Parameters<typeof applyOverrides>[1]
  },
): IntentMatchResult {
  const intents = listIntents()
  if (!intents.length) {
    return { kind: 'unmatched', bestScore: 0 }
  }
  const threshold = matchThreshold()
  let best: {
    intent: IntentDef
    score: number
    patternLang: IntentLang
    pattern: string
  } | null = null

  for (const raw of intents) {
    if (opts.disabledIds?.has(raw.id)) continue
    const intent = applyOverrides(raw, opts.overrides)
    if (!intent || intent.enabled === false) continue

    for (const lang of Object.keys(intent.patterns ?? {}) as IntentLang[]) {
      const patterns = intent.patterns[lang] ?? []
      if (!patterns.length) continue
      const { score, pattern } = bestScoreAgainstPatterns(query, patterns)
      if (!best || score > best.score) {
        best = { intent, score, patternLang: lang, pattern }
      }
    }
  }

  if (!best || best.score < threshold) {
    return { kind: 'unmatched', bestScore: best?.score ?? 0 }
  }

  const permitted =
    roleAllowed(best.intent, opts.role) &&
    scopeAllowed(best.intent.scope, opts.scopes)

  if (!permitted) {
    return {
      kind: 'denied',
      hit: { ...best, denied: true },
    }
  }

  return {
    kind: 'matched',
    hit: { ...best, denied: false },
  }
}

export function followupLabels(
  ids: string[] | undefined,
  locale: 'fr' | 'en' | 'ar',
): Array<{ id: string; label: string }> {
  if (!ids?.length) return []
  const out: Array<{ id: string; label: string }> = []
  for (const id of ids) {
    const intent = getIntentById(id)
    if (!intent) continue
    const sample =
      intent.sample_questions?.[locale] ||
      intent.sample_questions?.fr ||
      intent.patterns.fr?.[0] ||
      intent.patterns.en?.[0] ||
      id
    out.push({ id, label: sample })
  }
  return out
}

export { loadIntentLibrary, getIntentById, listIntents }
