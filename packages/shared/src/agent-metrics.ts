// i18n-ignore-file — agent AHT / session math, no UI copy.

import {
  CONFIRMATION_EXCLUDED_OUTCOMES,
  CONFIRMATION_REFUSED_OUTCOMES,
  confirmationRateFromOutcomes,
  confirmationRatePct,
  isCountedAgentConfirmation,
  rateDeltaPoints,
} from './confirmation-rate.js'

export const HEARTBEAT_STALE_MS = 5 * 60 * 1000
export const DEFAULT_IMPLICIT_PAUSE_MINUTES = 20
export const LOCK_STALE_MS = 10 * 60 * 1000

export type AgentAttemptEvent = {
  orderId: string
  outcome: string
  atMs: number
  nextStatus?: string | null
}

export type PresenceSpan = {
  status: string
  startMs: number
  endMs: number
}

export type SessionLogInput = {
  userId: string
  status: string
  startedAtMs: number
  endedAtMs: number | null
}

export type AhtGap = {
  fromMs: number
  toMs: number
  durationMs: number
  idle: boolean
  reason: 'ok' | 'pause' | 'offline' | 'midnight' | 'implicit'
}

export type AgentPeriodMetrics = {
  handled: number
  treated: number
  confirmed: number
  confirmationRate: number | null
  ahtMs: number | null
  idleMs: number
  onlineMs: number
  pauseMs: number
  offlineMs: number
  ordersPerHour: number
  lastEvents: AgentAttemptEvent[]
  gaps: AhtGap[]
}

const CONFIRMED_OUTCOME = 'confirmed'

function ymdInZone(ms: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timeZone || 'Africa/Tunis',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms))
}

/** Consecutive edits of the same order collapse to the last change. */
export function collapseAgentEvents(attempts: AgentAttemptEvent[]): AgentAttemptEvent[] {
  const sorted = [...attempts].sort((a, b) => a.atMs - b.atMs || a.orderId.localeCompare(b.orderId))
  const out: AgentAttemptEvent[] = []
  for (const attempt of sorted) {
    const prev = out[out.length - 1]
    if (prev && prev.orderId === attempt.orderId) out[out.length - 1] = attempt
    else out.push(attempt)
  }
  return out
}

export function gapCrossesMidnight(fromMs: number, toMs: number, timeZone: string): boolean {
  if (toMs <= fromMs) return false
  return ymdInZone(fromMs, timeZone) !== ymdInZone(toMs, timeZone)
}

function spanOverlaps(
  spans: PresenceSpan[],
  fromMs: number,
  toMs: number,
  status: string,
): boolean {
  return spans.some((span) => span.status === status && span.startMs < toMs && span.endMs > fromMs)
}

export function classifyAhtGap(
  fromMs: number,
  toMs: number,
  opts: {
    timeZone: string
    implicitPauseMs: number
    spans: PresenceSpan[]
  },
): AhtGap {
  const durationMs = Math.max(0, toMs - fromMs)
  if (gapCrossesMidnight(fromMs, toMs, opts.timeZone)) {
    return { fromMs, toMs, durationMs, idle: true, reason: 'midnight' }
  }
  if (durationMs > opts.implicitPauseMs) {
    return { fromMs, toMs, durationMs, idle: true, reason: 'implicit' }
  }
  if (spanOverlaps(opts.spans, fromMs, toMs, 'PAUSE')) {
    return { fromMs, toMs, durationMs, idle: true, reason: 'pause' }
  }
  if (spanOverlaps(opts.spans, fromMs, toMs, 'OFFLINE')) {
    return { fromMs, toMs, durationMs, idle: true, reason: 'offline' }
  }
  return { fromMs, toMs, durationMs, idle: false, reason: 'ok' }
}

export function computeAht(events: AgentAttemptEvent[], opts: {
  timeZone: string
  implicitPauseMs: number
  spans: PresenceSpan[]
}): { ahtMs: number | null; idleMs: number; gaps: AhtGap[] } {
  const gaps: AhtGap[] = []
  let included = 0
  let includedCount = 0
  let idleMs = 0
  for (let i = 1; i < events.length; i++) {
    const gap = classifyAhtGap(events[i - 1]!.atMs, events[i]!.atMs, opts)
    gaps.push(gap)
    if (gap.idle) idleMs += gap.durationMs
    else {
      included += gap.durationMs
      includedCount += 1
    }
  }
  return {
    ahtMs: includedCount ? Math.round(included / includedCount) : null,
    idleMs,
    gaps,
  }
}

/**
 * Clip a session to the selected period. Open sessions with no heartbeat for
 * more than 5 min close at the last heartbeat.
 */
export function clipSessionMs(
  log: SessionLogInput,
  periodFromMs: number,
  periodToMs: number,
  nowMs: number,
  lastHeartbeatMs: number | null,
): number {
  let endMs = log.endedAtMs ?? nowMs
  if (log.endedAtMs == null) {
    const beat = lastHeartbeatMs ?? log.startedAtMs
    if (nowMs - beat > HEARTBEAT_STALE_MS) endMs = beat
  }
  const start = Math.max(log.startedAtMs, periodFromMs)
  const end = Math.min(endMs, periodToMs, nowMs)
  return Math.max(0, end - start)
}

export function sessionSpans(
  logs: SessionLogInput[],
  periodFromMs: number,
  periodToMs: number,
  nowMs: number,
  heartbeatByUser: Map<string, number | null>,
): PresenceSpan[] {
  const spans: PresenceSpan[] = []
  for (const log of logs) {
    let endMs = log.endedAtMs ?? nowMs
    if (log.endedAtMs == null) {
      const beat = heartbeatByUser.get(log.userId) ?? log.startedAtMs
      if (nowMs - beat > HEARTBEAT_STALE_MS) endMs = beat
    }
    const startMs = Math.max(log.startedAtMs, periodFromMs)
    const clippedEnd = Math.min(endMs, periodToMs, nowMs)
    if (clippedEnd > startMs) spans.push({ status: log.status, startMs, endMs: clippedEnd })
  }
  return spans
}

export function sumSessionMs(
  logs: SessionLogInput[],
  status: string,
  periodFromMs: number,
  periodToMs: number,
  nowMs: number,
  lastHeartbeatMs: number | null,
): number {
  let total = 0
  for (const log of logs) {
    if (log.status !== status) continue
    total += clipSessionMs(log, periodFromMs, periodToMs, nowMs, lastHeartbeatMs)
  }
  return total
}

/** Traitées ÷ online hours. Never 0 when traitées > 0. */
export function ordersPerHour(treated: number, onlineMs: number): number {
  if (treated <= 0) return 0
  const hours = onlineMs / 3_600_000
  const denom = hours > 0 ? hours : 1 / 60
  return Math.round((treated / denom) * 10) / 10
}

export function deliveryRatePct(delivered: number, confirmed: number): number | null {
  if (delivered <= 0 || confirmed <= 0) return null
  return confirmationRatePct(delivered, confirmed, 1)
}

export function countDeltaPct(current: number, previous: number): number | null {
  if (!previous) return null
  return Math.round(((current - previous) / previous) * 1000) / 10
}

export function computeAgentPeriodMetrics(
  attempts: AgentAttemptEvent[],
  logs: SessionLogInput[],
  opts: {
    timeZone: string
    implicitPauseMs: number
    periodFromMs: number
    periodToMs: number
    nowMs: number
    lastHeartbeatMs: number | null
  },
): AgentPeriodMetrics {
  const lastEvents = collapseAgentEvents(attempts)
  const userId = logs[0]?.userId ?? ''
  const spans = sessionSpans(
    logs,
    opts.periodFromMs,
    opts.periodToMs,
    opts.nowMs,
    new Map([[userId, opts.lastHeartbeatMs]]),
  )
  const aht = computeAht(lastEvents, {
    timeZone: opts.timeZone,
    implicitPauseMs: opts.implicitPauseMs,
    spans,
  })
  let treated = 0
  let confirmed = 0
  for (const event of lastEvents) {
    if (CONFIRMATION_EXCLUDED_OUTCOMES.has(event.outcome)) continue
    if (isCountedAgentConfirmation({ outcome: event.outcome, nextStatus: event.nextStatus })) {
      confirmed += 1
      treated += 1
      continue
    }
    if (event.outcome === CONFIRMED_OUTCOME) continue
    if (CONFIRMATION_REFUSED_OUTCOMES.has(event.outcome)) treated += 1
  }
  const onlineMs = sumSessionMs(
    logs,
    'ONLINE',
    opts.periodFromMs,
    opts.periodToMs,
    opts.nowMs,
    opts.lastHeartbeatMs,
  )
  const pauseMs = sumSessionMs(
    logs,
    'PAUSE',
    opts.periodFromMs,
    opts.periodToMs,
    opts.nowMs,
    opts.lastHeartbeatMs,
  )
  const offlineMs = sumSessionMs(
    logs,
    'OFFLINE',
    opts.periodFromMs,
    opts.periodToMs,
    opts.nowMs,
    opts.lastHeartbeatMs,
  )
  return {
    handled: lastEvents.length,
    treated,
    confirmed,
    confirmationRate: confirmationRateFromOutcomes(
      lastEvents
        .filter((e) => e.outcome !== CONFIRMED_OUTCOME || isCountedAgentConfirmation({ outcome: e.outcome, nextStatus: e.nextStatus }))
        .map((e) => e.outcome),
    ),
    ahtMs: aht.ahtMs,
    idleMs: aht.idleMs,
    onlineMs,
    pauseMs,
    offlineMs,
    ordersPerHour: ordersPerHour(treated, onlineMs),
    lastEvents,
    gaps: aht.gaps,
  }
}

export { confirmationRateFromOutcomes, confirmationRatePct, rateDeltaPoints }
