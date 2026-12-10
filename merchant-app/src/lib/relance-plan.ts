/** Mirrors backend/src/confirmation/relance-plan.ts (settings UI + agent hints). */

import type { TenantConfirmationSettings } from './confirmation-api'
import { resolveRecallAt, toCallHours } from './confirmation-schedule'
import { TUNIS_TIME_ZONE } from './date-format'

type CallHoursSettings = Pick<
  TenantConfirmationSettings,
  'workdayStart' | 'workdayEnd' | 'timezone' | 'workDays' | 'closedDates' | 'exceptionOpenings'
>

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
export type RelanceAfterLast = 'UNREACHABLE' | 'CANCELLED' | 'KEEP_LOW'
export type RelanceReportsAfter = 'CANCELLED' | 'UNREACHABLE'

export type RelanceAttemptStep = {
  attempt: number
  delayPreset: RelanceDelayPreset
  customMinutes: number
  who: RelanceWho
  action: RelanceAction
}

export type RelancePlan = {
  maxAttempts: number
  attempts: RelanceAttemptStep[]
  afterLast: RelanceAfterLast
  afterLastSuggestWhatsApp: boolean
  afterLastSuggestSms: boolean
  reportsMax: number
  reportsAfter: RelanceReportsAfter
}

const PRESET_MINUTES: Record<Exclude<RelanceDelayPreset, 'tomorrow_open' | 'custom'>, number> = {
  '15m': 15,
  '30m': 30,
  '1h': 60,
  '2h': 120,
  '3h': 180,
}

function step(
  attempt: number,
  delayPreset: RelanceDelayPreset,
  who: RelanceWho,
  action: RelanceAction,
): RelanceAttemptStep {
  return { attempt, delayPreset, customMinutes: 60, who, action }
}

export function defaultRelancePlan(): RelancePlan {
  return {
    maxAttempts: 5,
    attempts: [
      step(1, '30m', 'same_agent', 'none'),
      step(2, '2h', 'same_agent', 'none'),
      step(3, 'tomorrow_open', 'same_agent', 'none'),
      step(4, '2h', 'any_agent', 'whatsapp_suggest'),
      step(5, '30m', 'same_agent', 'none'),
    ],
    afterLast: 'UNREACHABLE',
    afterLastSuggestWhatsApp: false,
    afterLastSuggestSms: false,
    reportsMax: 3,
    reportsAfter: 'CANCELLED',
  }
}

export function normalizeRelancePlan(raw: unknown): RelancePlan {
  const def = defaultRelancePlan()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def
  const o = raw as Record<string, unknown>
  const maxAttempts = clamp(o.maxAttempts, 1, 10, def.maxAttempts)
  const reportsMax = clamp(o.reportsMax, 1, 10, def.reportsMax)
  const afterLast =
    o.afterLast === 'CANCELLED' || o.afterLast === 'KEEP_LOW' || o.afterLast === 'UNREACHABLE'
      ? o.afterLast
      : def.afterLast
  const reportsAfter = o.reportsAfter === 'UNREACHABLE' ? 'UNREACHABLE' : 'CANCELLED'
  const attemptsIn = Array.isArray(o.attempts) ? o.attempts : []
  const attempts: RelanceAttemptStep[] = []
  for (let i = 1; i <= maxAttempts; i++) {
    const row = attemptsIn.find(
      (a) => a && typeof a === 'object' && Number((a as { attempt?: unknown }).attempt) === i,
    ) as Record<string, unknown> | undefined
    const fallback = def.attempts.find((a) => a.attempt === i) ?? def.attempts[def.attempts.length - 1]!
    const delayPreset =
      row?.delayPreset === '15m' ||
      row?.delayPreset === '30m' ||
      row?.delayPreset === '1h' ||
      row?.delayPreset === '2h' ||
      row?.delayPreset === '3h' ||
      row?.delayPreset === 'tomorrow_open' ||
      row?.delayPreset === 'custom'
        ? row.delayPreset
        : fallback.delayPreset
    const who =
      row?.who === 'same_agent' || row?.who === 'any_agent' || row?.who === 'supervisor'
        ? row.who
        : fallback.who
    const action =
      row?.action === 'none' || row?.action === 'whatsapp_suggest' || row?.action === 'sms_auto'
        ? row.action
        : fallback.action
    attempts.push({
      attempt: i,
      delayPreset,
      customMinutes: clamp(row?.customMinutes, 1, 7 * 24 * 60, fallback.customMinutes),
      who,
      action,
    })
  }
  return {
    maxAttempts,
    attempts,
    afterLast,
    afterLastSuggestWhatsApp: o.afterLastSuggestWhatsApp === true,
    afterLastSuggestSms: o.afterLastSuggestSms === true,
    reportsMax,
    reportsAfter,
  }
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

export function resizeRelanceAttempts(plan: RelancePlan, maxAttempts: number): RelancePlan {
  const max = clamp(maxAttempts, 1, 10, 5)
  const attempts: RelanceAttemptStep[] = []
  for (let i = 1; i <= max; i++) {
    const existing = plan.attempts.find((a) => a.attempt === i)
    attempts.push(
      existing
        ? { ...existing, attempt: i }
        : step(i, i === max ? '30m' : '2h', 'same_agent', 'none'),
    )
  }
  return { ...plan, maxAttempts: max, attempts }
}

export function presetMinutes(preset: RelanceDelayPreset, customMinutes: number): number | null {
  if (preset === 'tomorrow_open') return null
  if (preset === 'custom') return Math.max(1, customMinutes || 60)
  return PRESET_MINUTES[preset]
}

/** Next-call hint for agent card (client-side, approximate with workday). */
export function nextCallHintForOutcome(args: {
  plan: RelancePlan
  attemptCount: number
  outcomeMinMinutes: number
  workdayStart: string
  /** When true, this press is the last attempt. */
}): { kind: 'schedule'; labelKey: string; atLabel?: string } | { kind: 'finale'; afterLast: RelanceAfterLast } {
  const plan = normalizeRelancePlan(args.plan)
  const next = args.attemptCount + 1
  if (args.attemptCount >= plan.maxAttempts || next >= plan.maxAttempts) {
    return { kind: 'finale', afterLast: plan.afterLast }
  }
  const stepRow = plan.attempts.find((a) => a.attempt === next) ?? plan.attempts[next - 1]!
  const mins = Math.max(
    presetMinutes(stepRow.delayPreset, stepRow.customMinutes) ?? 0,
    args.outcomeMinMinutes || 0,
  )
  if (stepRow.delayPreset === 'tomorrow_open') {
    return { kind: 'schedule', labelKey: 'tomorrow_open', atLabel: args.workdayStart || '09:00' }
  }
  if (mins >= 60 && mins % 60 === 0) {
    return { kind: 'schedule', labelKey: 'hours', atLabel: String(mins / 60) }
  }
  return { kind: 'schedule', labelKey: 'minutes', atLabel: String(mins || 30) }
}

export function currentStepAction(
  plan: RelancePlan,
  attemptCount: number,
): RelanceAction {
  const p = normalizeRelancePlan(plan)
  const n = Math.min(p.maxAttempts, Math.max(1, attemptCount + 1))
  return p.attempts.find((a) => a.attempt === n)?.action ?? 'none'
}

function asScheduleSettings(settings: CallHoursSettings): TenantConfirmationSettings {
  return settings as TenantConfirmationSettings
}

function resolveRelanceDelayAt(
  stepRow: RelanceAttemptStep,
  now: Date,
  settings: CallHoursSettings,
): Date {
  const s = asScheduleSettings(settings)
  if (stepRow.delayPreset === 'tomorrow_open') {
    return resolveRecallAt('tomorrow_morning', undefined, now, s)
  }
  const minutes =
    stepRow.delayPreset === 'custom'
      ? Math.max(1, stepRow.customMinutes || 60)
      : PRESET_MINUTES[stepRow.delayPreset]
  return toCallHours(new Date(now.getTime() + minutes * 60_000), s)
}

export type RelancePreviewPoint = { at: Date }

/**
 * Live preview of call times from the plan + call hours (same rules as the backend).
 * First call = receivedAt + firstCallOffsetMin (default 5).
 */
export function previewRelancePlan(args: {
  plan: RelancePlan
  settings: CallHoursSettings
  receivedAt: Date
  firstCallOffsetMin?: number
}): { points: RelancePreviewPoint[]; afterLast: RelanceAfterLast } {
  const plan = normalizeRelancePlan(args.plan)
  const offset = args.firstCallOffsetMin ?? 5
  const points: RelancePreviewPoint[] = []
  let t = toCallHours(
    new Date(args.receivedAt.getTime() + offset * 60_000),
    asScheduleSettings(args.settings),
  )
  points.push({ at: t })
  for (let n = 1; n < plan.maxAttempts; n++) {
    const stepRow = plan.attempts.find((a) => a.attempt === n) ?? plan.attempts[n - 1]!
    t = resolveRelanceDelayAt(stepRow, t, args.settings)
    points.push({ at: t })
  }
  return { points, afterLast: plan.afterLast }
}

/** Compact « mardi 10:05, 10:35, mercredi 09:00 → Injoignable ». */
export function formatRelancePreviewCompact(args: {
  points: RelancePreviewPoint[]
  afterLast: RelanceAfterLast
  timezone: string
  locale: string
  finaleLabel: string
}): string {
  const tz = args.timezone || TUNIS_TIME_ZONE
  const weekdayFmt = new Intl.DateTimeFormat(args.locale, { timeZone: tz, weekday: 'long' })
  const timeFmt = new Intl.DateTimeFormat(args.locale, {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const parts: string[] = []
  let lastDay: string | null = null
  for (const p of args.points) {
    const day = weekdayFmt.format(p.at)
    const hm = timeFmt.format(p.at)
    if (day !== lastDay) {
      parts.push(`${day} ${hm}`)
      lastDay = day
    } else {
      parts.push(hm)
    }
  }
  return `${parts.join(', ')} → ${args.finaleLabel}`
}
