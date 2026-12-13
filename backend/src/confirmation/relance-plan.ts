import type { OrderStatus } from '@prisma/client'
import {
  NO_CONTACT_RETRY_OUTCOMES,
  type CallOutcomeRule,
  normalizeCallOutcomeRules,
  defaultCallOutcomeRules,
} from './call-outcome-rules'
import { resolveRecallAt, toCallHours } from './confirmation-schedule'
import type { TenantConfirmationSettingsDto } from './confirmation.types'

/** Delay presets for a no-contact plan step (Réglages › Plan de relance). */
export type RelanceDelayPreset =
  | '15m'
  | '30m'
  | '1h'
  | '2h'
  | '3h'
  | 'tomorrow_open'
  | 'custom'

export type RelanceWho = 'same_agent' | 'any_agent' | 'supervisor'
export type RelanceAction = 'none' | 'whatsapp_suggest' | 'sms_auto'

/** What happens after the last no-contact attempt. */
export type RelanceAfterLast = 'UNREACHABLE' | 'CANCELLED' | 'KEEP_LOW'

export type RelanceReportsAfter = 'CANCELLED' | 'UNREACHABLE'

export type RelanceAttemptStep = {
  /** 1-based attempt index this step describes (after this attempt completes). */
  attempt: number
  delayPreset: RelanceDelayPreset
  /** Used when delayPreset === 'custom'. */
  customMinutes: number
  who: RelanceWho
  action: RelanceAction
}

export type RelancePlan = {
  /** Shared no-contact ceiling for the whole order (1–10). */
  maxAttempts: number
  attempts: RelanceAttemptStep[]
  afterLast: RelanceAfterLast
  afterLastSuggestWhatsApp: boolean
  afterLastSuggestSms: boolean
  /** Cap for Rappeler / Hésitant (reports client). */
  reportsMax: number
  reportsAfter: RelanceReportsAfter
}

export type RelanceWhoEffect = 'same_agent' | 'any_agent' | 'supervisor'

export type PlannedRelance = {
  nextStatus: OrderStatus
  callbackAt: Date | null
  nextAttemptCount: number
  failure: boolean
  reason: string | null
  unreachableAt: Date | null
  needsReviewAt: Date | null
  who: RelanceWhoEffect
  action: RelanceAction
  /** Journal line (FR) for ConfirmationAttempt.reason when retrying. */
  journalFr: string
  /** ISO of next call when scheduled (for UI). */
  nextCallAtIso: string | null
  usedPlan: boolean
}

const PRESET_MINUTES: Record<Exclude<RelanceDelayPreset, 'tomorrow_open' | 'custom'>, number> = {
  '15m': 15,
  '30m': 30,
  '1h': 60,
  '2h': 120,
  '3h': 180,
}

export function defaultRelancePlan(): RelancePlan {
  return {
    maxAttempts: 5,
    attempts: [
      step(1, '30m', 'same_agent', 'none'),
      step(2, '2h', 'same_agent', 'none'),
      step(3, 'tomorrow_open', 'same_agent', 'none'),
      step(4, '2h', 'any_agent', 'whatsapp_suggest'),
      step(5, '30m', 'same_agent', 'none'), // last attempt row (delay unused when closing)
    ],
    afterLast: 'UNREACHABLE',
    afterLastSuggestWhatsApp: false,
    afterLastSuggestSms: false,
    reportsMax: 3,
    reportsAfter: 'CANCELLED',
  }
}

function step(
  attempt: number,
  delayPreset: RelanceDelayPreset,
  who: RelanceWho,
  action: RelanceAction,
  customMinutes = 60,
): RelanceAttemptStep {
  return { attempt, delayPreset, customMinutes, who, action }
}

export function normalizeRelancePlan(raw: unknown): RelancePlan {
  const def = defaultRelancePlan()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def
  const o = raw as Record<string, unknown>
  const maxAttempts = clampInt(o.maxAttempts, 1, 10, def.maxAttempts)
  const reportsMax = clampInt(o.reportsMax, 1, 10, def.reportsMax)
  const afterLast = parseAfterLast(o.afterLast) ?? def.afterLast
  const reportsAfter = o.reportsAfter === 'UNREACHABLE' ? 'UNREACHABLE' : 'CANCELLED'
  const attemptsIn = Array.isArray(o.attempts) ? o.attempts : []
  const attempts: RelanceAttemptStep[] = []
  for (let i = 1; i <= maxAttempts; i++) {
    const row = attemptsIn.find(
      (a) => a && typeof a === 'object' && Number((a as { attempt?: unknown }).attempt) === i,
    ) as Record<string, unknown> | undefined
    const fallback = def.attempts.find((a) => a.attempt === i) ?? def.attempts[def.attempts.length - 1]!
    attempts.push({
      attempt: i,
      delayPreset: parseDelayPreset(row?.delayPreset) ?? (i === maxAttempts ? fallback.delayPreset : fallback.delayPreset),
      customMinutes: clampInt(row?.customMinutes, 1, 7 * 24 * 60, fallback.customMinutes),
      who: parseWho(row?.who) ?? fallback.who,
      action: parseAction(row?.action) ?? fallback.action,
    })
  }
  // Ensure last-but-defaults for newly grown slots
  while (attempts.length < maxAttempts) {
    const n = attempts.length + 1
    attempts.push(step(n, '2h', 'same_agent', 'none'))
  }
  return {
    maxAttempts,
    attempts: attempts.slice(0, maxAttempts).map((a, i) => ({ ...a, attempt: i + 1 })),
    afterLast,
    afterLastSuggestWhatsApp: o.afterLastSuggestWhatsApp === true,
    afterLastSuggestSms: o.afterLastSuggestSms === true,
    reportsMax,
    reportsAfter,
  }
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

function parseDelayPreset(raw: unknown): RelanceDelayPreset | null {
  if (
    raw === '15m' ||
    raw === '30m' ||
    raw === '1h' ||
    raw === '2h' ||
    raw === '3h' ||
    raw === 'tomorrow_open' ||
    raw === 'custom'
  ) {
    return raw
  }
  return null
}

function parseWho(raw: unknown): RelanceWho | null {
  if (raw === 'same_agent' || raw === 'any_agent' || raw === 'supervisor') return raw
  return null
}

function parseAction(raw: unknown): RelanceAction | null {
  if (raw === 'none' || raw === 'whatsapp_suggest' || raw === 'sms_auto') return raw
  return null
}

function parseAfterLast(raw: unknown): RelanceAfterLast | null {
  if (raw === 'UNREACHABLE' || raw === 'CANCELLED' || raw === 'KEEP_LOW') return raw
  return null
}

/** Persist shape inside TenantConfirmationSettings.callOutcomeRules JSON. */
export type CallOutcomeStorageV2 = {
  v: 2
  rules: CallOutcomeRule[]
  relancePlan: RelancePlan
}

export function unpackCallOutcomeStorage(raw: unknown): {
  rules: CallOutcomeRule[]
  relancePlan: RelancePlan
} {
  if (Array.isArray(raw)) {
    return {
      rules: raw.length ? normalizeCallOutcomeRules(raw) : defaultCallOutcomeRules(),
      relancePlan: defaultRelancePlan(),
    }
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const o = raw as Record<string, unknown>
    if (Array.isArray(o.rules)) {
      return {
        rules: normalizeCallOutcomeRules(o.rules),
        relancePlan: normalizeRelancePlan(o.relancePlan),
      }
    }
  }
  return { rules: defaultCallOutcomeRules(), relancePlan: defaultRelancePlan() }
}

export function packCallOutcomeStorage(
  rules: CallOutcomeRule[],
  relancePlan: RelancePlan,
): CallOutcomeStorageV2 {
  return {
    v: 2,
    rules: applyRelancePlanToRules(rules, relancePlan),
    relancePlan: normalizeRelancePlan(relancePlan),
  }
}

/** Sync shared max / reports cap / failure defaults onto outcome rows. */
export function applyRelancePlanToRules(
  rules: CallOutcomeRule[],
  plan: RelancePlan,
): CallOutcomeRule[] {
  const p = normalizeRelancePlan(plan)
  return rules.map((rule) => {
    const noContact =
      rule.countsAsNoContact || NO_CONTACT_RETRY_OUTCOMES.has(rule.outcome)
    if (noContact) {
      return {
        ...rule,
        maxAttempts: p.maxAttempts,
        failureStatus:
          p.afterLast === 'CANCELLED'
            ? 'CANCELLED'
            : p.afterLast === 'KEEP_LOW'
              ? 'UNREACHABLE'
              : 'UNREACHABLE',
        retryable: true,
        countsAsNoContact: true,
      }
    }
    if (rule.outcome === 'recall' || rule.outcome === 'hesitant' || rule.outcome === 'postpone') {
      return {
        ...rule,
        maxAttempts: p.reportsMax,
        failureStatus: p.reportsAfter === 'UNREACHABLE' ? 'UNREACHABLE' : 'CANCELLED',
        retryable: true,
        countsAsNoContact: false,
      }
    }
    return rule
  })
}

/** Resolve plan delay to a Date, then clamp to call hours. */
export function resolveRelanceDelayAt(
  step: RelanceAttemptStep,
  now: Date,
  settings: TenantConfirmationSettingsDto,
): Date {
  if (step.delayPreset === 'tomorrow_open') {
    return resolveRecallAt('tomorrow_morning', undefined, now, settings)
  }
  const minutes =
    step.delayPreset === 'custom'
      ? Math.max(1, step.customMinutes || 60)
      : PRESET_MINUTES[step.delayPreset]
  return toCallHours(new Date(now.getTime() + minutes * 60_000), settings)
}

/**
 * Default callback when status → POSTPONED without an explicit datetime
 * (API / bulk / drawer safety net): first step of the relance plan, else +1h.
 */
export function defaultPostponeCallbackAt(
  settings: TenantConfirmationSettingsDto,
  now = new Date(),
): Date {
  const plan = normalizeRelancePlan(settings.relancePlan ?? defaultRelancePlan())
  const first = plan.attempts.find((a) => a.attempt === 1) ?? plan.attempts[0]
  if (first) return resolveRelanceDelayAt(first, now, settings)
  return resolveRecallAt(undefined, undefined, now, settings)
}

/**
 * Apply outcome minimum delay: next call = max(plan delay, outcome minimum).
 */
export function applyOutcomeMinimumDelay(
  planAt: Date,
  minMinutes: number,
  now: Date,
  settings: TenantConfirmationSettingsDto,
): Date {
  if (!minMinutes || minMinutes <= 0) return planAt
  const minAt = toCallHours(new Date(now.getTime() + minMinutes * 60_000), settings)
  return planAt.getTime() >= minAt.getTime() ? planAt : minAt
}

function formatHm(d: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('fr-TN', {
      timeZone: timezone || 'Africa/Tunis',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d)
  } catch {
    return d.toISOString().slice(11, 16)
  }
}

function formatDayHm(d: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('fr-TN', {
      timeZone: timezone || 'Africa/Tunis',
      weekday: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d)
  } catch {
    return d.toISOString()
  }
}

/**
 * Plan the next step after a no-contact outcome using the shared relance plan.
 * `attemptCount` is the count BEFORE this outcome; we bump by 1.
 */
export function planNoContactFromRelance(args: {
  plan: RelancePlan
  attemptCount: number
  now: Date
  settings: TenantConfirmationSettingsDto
  /** Outcome minimum delay (minutes) — override floor. */
  outcomeMinMinutes: number
  outcomeLabelFr: string
}): PlannedRelance {
  const plan = normalizeRelancePlan(args.plan)
  const nextAttemptCount = args.attemptCount + 1
  const max = plan.maxAttempts

  // Cap: current count already at/above new max, or this attempt reaches the max.
  if (args.attemptCount >= max || nextAttemptCount >= max) {
    return closeAfterLast({
      plan,
      nextAttemptCount: Math.max(nextAttemptCount, max),
      now: args.now,
      outcomeLabelFr: args.outcomeLabelFr,
      settings: args.settings,
    })
  }

  const stepRow = plan.attempts.find((a) => a.attempt === nextAttemptCount) ?? plan.attempts[nextAttemptCount - 1]!
  let callbackAt = resolveRelanceDelayAt(stepRow, args.now, args.settings)
  callbackAt = applyOutcomeMinimumDelay(
    callbackAt,
    args.outcomeMinMinutes,
    args.now,
    args.settings,
  )
  const tz = args.settings.timezone || 'Africa/Tunis'
  const hm = formatHm(callbackAt, tz)
  const journalFr = `Tentative ${nextAttemptCount}/${max} · ${args.outcomeLabelFr} · prochain appel ${hm} (plan)`

  return {
    nextStatus: 'POSTPONED',
    callbackAt,
    nextAttemptCount,
    failure: false,
    reason: journalFr,
    unreachableAt: null,
    needsReviewAt: stepRow.who === 'supervisor' ? args.now : null,
    who: stepRow.who,
    action: stepRow.action,
    journalFr,
    nextCallAtIso: callbackAt.toISOString(),
    usedPlan: true,
  }
}

function closeAfterLast(args: {
  plan: RelancePlan
  nextAttemptCount: number
  now: Date
  outcomeLabelFr: string
  settings: TenantConfirmationSettingsDto
}): PlannedRelance {
  const max = args.plan.maxAttempts
  const journalBase = `Tentative ${args.nextAttemptCount}/${max} · ${args.outcomeLabelFr}`

  if (args.plan.afterLast === 'CANCELLED') {
    return {
      nextStatus: 'CANCELLED',
      callbackAt: null,
      nextAttemptCount: args.nextAttemptCount,
      failure: true,
      reason: 'injoignable',
      unreachableAt: null,
      needsReviewAt: null,
      who: 'any_agent',
      action: args.plan.afterLastSuggestWhatsApp ? 'whatsapp_suggest' : 'none',
      journalFr: `${journalBase} · dernière tentative → Annulée (injoignable)`,
      nextCallAtIso: null,
      usedPlan: true,
    }
  }
  if (args.plan.afterLast === 'KEEP_LOW') {
    const callbackAt = toCallHours(args.now, args.settings)
    return {
      nextStatus: 'POSTPONED',
      callbackAt,
      nextAttemptCount: args.nextAttemptCount,
      failure: false,
      reason: 'low_priority_after_max',
      unreachableAt: null,
      needsReviewAt: null,
      who: 'any_agent',
      action: args.plan.afterLastSuggestWhatsApp ? 'whatsapp_suggest' : 'none',
      journalFr: `${journalBase} · dernière tentative → file (priorité basse)`,
      nextCallAtIso: callbackAt.toISOString(),
      usedPlan: true,
    }
  }
  // UNREACHABLE (default)
  return {
    nextStatus: 'UNREACHABLE',
    callbackAt: null,
    nextAttemptCount: args.nextAttemptCount,
    failure: true,
    reason: 'injoignable_max_attempts',
    unreachableAt: args.now,
    needsReviewAt: null,
    who: 'any_agent',
    action: args.plan.afterLastSuggestWhatsApp ? 'whatsapp_suggest' : 'none',
    journalFr: `${journalBase} · dernière tentative → Injoignable`,
    nextCallAtIso: null,
    usedPlan: true,
  }
}

/** Cap for Rappeler / Hésitant using plan.reportsMax. */
export function planClientReportCap(args: {
  plan: RelancePlan
  recallCount: number
  recallBump: number
}): {
  capped: boolean
  nextRecallCount: number
  nextStatus: OrderStatus
  reason: string
  unreachableAt: Date | null
  needsReviewAt: Date | null
  callbackAt: Date | null
} {
  const plan = normalizeRelancePlan(args.plan)
  const nextRecallCount = args.recallCount + args.recallBump
  const capped = args.recallBump > 0 && nextRecallCount >= Math.max(1, plan.reportsMax)
  if (!capped) {
    return {
      capped: false,
      nextRecallCount,
      nextStatus: 'POSTPONED',
      reason: '',
      unreachableAt: null,
      needsReviewAt: null,
      callbackAt: null,
    }
  }
  if (plan.reportsAfter === 'UNREACHABLE') {
    return {
      capped: true,
      nextRecallCount,
      nextStatus: 'UNREACHABLE',
      reason: 'trop_de_reports',
      unreachableAt: new Date(),
      needsReviewAt: null,
      callbackAt: null,
    }
  }
  return {
    capped: true,
    nextRecallCount,
    nextStatus: 'CANCELLED',
    reason: 'trop_de_reports',
    unreachableAt: null,
    needsReviewAt: null,
    callbackAt: null,
  }
}

export type RelancePreviewPoint = {
  label: string
  at: Date
}

/**
 * Live preview: order received → successive calls under the plan (call hours respected).
 * First call is `receivedAt + firstCallOffsetMin` (default 5).
 */
export function previewRelancePlan(args: {
  plan: RelancePlan
  settings: TenantConfirmationSettingsDto
  receivedAt: Date
  firstCallOffsetMin?: number
  /** Simulate always no_answer with optional per-outcome min (default 0). */
  outcomeMinMinutes?: number
}): { points: RelancePreviewPoint[]; finale: string } {
  const plan = normalizeRelancePlan(args.plan)
  const offset = args.firstCallOffsetMin ?? 5
  const minDelay = args.outcomeMinMinutes ?? 0
  const points: RelancePreviewPoint[] = []
  let t = toCallHours(
    new Date(args.receivedAt.getTime() + offset * 60_000),
    args.settings,
  )
  points.push({ label: 'appel 1', at: t })

  for (let n = 1; n < plan.maxAttempts; n++) {
    const stepRow = plan.attempts.find((a) => a.attempt === n) ?? plan.attempts[n - 1]!
    let next = resolveRelanceDelayAt(stepRow, t, args.settings)
    next = applyOutcomeMinimumDelay(next, minDelay, t, args.settings)
    t = next
    points.push({ label: `appel ${n + 1}`, at: t })
  }

  // Finale after last attempt (same clock as last call for preview brevity)
  const lastAt = points[points.length - 1]!.at
  const finaleAt = toCallHours(new Date(lastAt.getTime() + 2 * 60 * 60 * 1000), args.settings)
  const tz = args.settings.timezone || 'Africa/Tunis'
  let finaleLabel = 'Injoignable'
  if (plan.afterLast === 'CANCELLED') finaleLabel = 'Annulée (injoignable)'
  if (plan.afterLast === 'KEEP_LOW') finaleLabel = 'file (priorité basse)'
  return {
    points,
    finale: `${finaleLabel} ${formatDayHm(finaleAt, tz)}`,
  }
}

export function formatRelancePreviewLine(args: {
  plan: RelancePlan
  settings: TenantConfirmationSettingsDto
  receivedAt: Date
}): string {
  const { points, finale } = previewRelancePlan(args)
  const tz = args.settings.timezone || 'Africa/Tunis'
  const parts = points.map((p) => `${p.label} ${formatDayHm(p.at, tz)}`)
  const received = formatDayHm(args.receivedAt, tz)
  return `Commande reçue ${received} → ${parts.join(', ')}… → ${finale}`
}
