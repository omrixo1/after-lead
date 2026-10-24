import type { AiPlan } from '@prisma/client'

export const AI_FEATURE_ASSISTANT = 'assistant.chat'
export const AI_MAX_OUTPUT_TOKENS = 2048
export const AI_MAX_HISTORY_MESSAGES = 24
export const AI_DEFAULT_MODEL = 'claude-sonnet-4-5'

/** Fuseau de reset des quotas journaliers. */
export const AI_QUOTA_TZ = 'Africa/Tunis'

/** Fallback global si plan + settings n’ont pas de daily. */
export const AI_GLOBAL_DEFAULT_DAILY_TOKENS = 50_000

/** Estimation max réservée avant l’appel LLM (input estimé + max output). */
export const AI_RESERVE_OUTPUT_TOKENS = 2048

export type PlanQuotaDefaults = {
  messages: number
  tokens: number
  dailyTokensPerUser: number
  label: string
}

/** Quotas par plan (messages mensuels, tokens mensuels/espace, tokens/jour/utilisateur). */
export const AI_PLAN_QUOTAS: Record<AiPlan, PlanQuotaDefaults> = {
  FREE: {
    messages: 100,
    tokens: 200_000,
    dailyTokensPerUser: 20_000,
    label: 'Free',
  },
  GROWTH: {
    messages: 1_000,
    tokens: 2_000_000,
    dailyTokensPerUser: 100_000,
    label: 'Growth',
  },
  SCALE: {
    messages: 10_000,
    tokens: 20_000_000,
    dailyTokensPerUser: 500_000,
    label: 'Scale',
  },
}

export type PlanQuotaPatch = {
  dailyTokensPerUser?: number
  monthlyTokens?: number
  monthlyMessages?: number
}

export function mergePlanQuotas(
  stored: unknown | null | undefined,
): Record<AiPlan, PlanQuotaDefaults> {
  const out: Record<AiPlan, PlanQuotaDefaults> = {
    FREE: { ...AI_PLAN_QUOTAS.FREE },
    GROWTH: { ...AI_PLAN_QUOTAS.GROWTH },
    SCALE: { ...AI_PLAN_QUOTAS.SCALE },
  }
  if (!stored || typeof stored !== 'object') return out
  const raw = stored as Partial<Record<AiPlan, PlanQuotaPatch>>
  for (const plan of ['FREE', 'GROWTH', 'SCALE'] as AiPlan[]) {
    const patch = raw[plan]
    if (!patch) continue
    if (typeof patch.dailyTokensPerUser === 'number' && patch.dailyTokensPerUser > 0) {
      out[plan].dailyTokensPerUser = Math.floor(patch.dailyTokensPerUser)
    }
    if (typeof patch.monthlyTokens === 'number' && patch.monthlyTokens > 0) {
      out[plan].tokens = Math.floor(patch.monthlyTokens)
    }
    if (typeof patch.monthlyMessages === 'number' && patch.monthlyMessages > 0) {
      out[plan].messages = Math.floor(patch.monthlyMessages)
    }
  }
  return out
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

export function monthWindow(now = new Date()): { from: Date; to: Date } {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
  return { from, to }
}

/** Parties calendaires dans le fuseau quotas (Africa/Tunis). */
export function zonedParts(date: Date, timeZone = AI_QUOTA_TZ) {
  const fmt = new Intl.DateTimeFormat('en-GB-u-ca-gregory-nu-latn', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const parts = Object.fromEntries(
    fmt.formatToParts(date).map((p) => [p.type, p.value]),
  )
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour === '24' ? '0' : parts.hour),
    minute: Number(parts.minute),
  }
}

export function zonedDateTime(
  timeZone: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  let guess = new Date(Date.UTC(year, month - 1, day, hour, minute))
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(guess, timeZone)
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute)
    const want = Date.UTC(year, month - 1, day, hour, minute)
    guess = new Date(guess.getTime() + (want - asUtc))
  }
  return guess
}

/** Clé jour YYYY-MM-DD (Africa/Tunis). */
export function tunisDayKey(now = new Date()): string {
  const p = zonedParts(now)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}

/** Clé mois YYYY-MM (Africa/Tunis). */
export function tunisMonthKey(now = new Date()): string {
  const p = zonedParts(now)
  return `${p.year}-${String(p.month).padStart(2, '0')}`
}

/** Prochain minuit Africa/Tunis (reset quota journalier). */
export function nextTunisMidnight(now = new Date()): Date {
  const p = zonedParts(now)
  const tomorrow = new Date(Date.UTC(p.year, p.month - 1, p.day + 1))
  const tp = zonedParts(tomorrow)
  return zonedDateTime(AI_QUOTA_TZ, tp.year, tp.month, tp.day, 0, 0)
}

/** Fenêtre [from, to) du jour calendaire Tunis courant. */
export function tunisDayWindow(now = new Date()): { from: Date; to: Date; dayKey: string } {
  const dayKey = tunisDayKey(now)
  const [y, m, d] = dayKey.split('-').map(Number)
  const from = zonedDateTime(AI_QUOTA_TZ, y, m, d, 0, 0)
  const to = nextTunisMidnight(now)
  return { from, to, dayKey }
}

/** Fenêtre mensuelle Tunis (1er → 1er suivant). */
export function tunisMonthWindow(now = new Date()): {
  from: Date
  to: Date
  monthKey: string
} {
  const p = zonedParts(now)
  const from = zonedDateTime(AI_QUOTA_TZ, p.year, p.month, 1, 0, 0)
  const nextMonth = p.month === 12 ? 1 : p.month + 1
  const nextYear = p.month === 12 ? p.year + 1 : p.year
  const to = zonedDateTime(AI_QUOTA_TZ, nextYear, nextMonth, 1, 0, 0)
  return { from, to, monthKey: tunisMonthKey(now) }
}
