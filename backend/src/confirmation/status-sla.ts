import { OrderStatus } from '@prisma/client'

import { LIFECYCLE_STATUSES, type LifecycleCode } from '../apps/core/lifecycle'

/** Lifecycle defaults for statuses that have an SLA (hours). */
export function defaultStatusSlaHours(): Record<string, number> {
  const out: Record<string, number> = {}
  for (const code of Object.keys(LIFECYCLE_STATUSES) as LifecycleCode[]) {
    const hours = LIFECYCLE_STATUSES[code].slaHours
    if (hours != null) out[code] = hours
  }
  return out
}

/** Persistable overrides: positive integers only, capped at 30 days. */
export function parseStatusSlaHours(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const defaults = defaultStatusSlaHours()
  const out: Record<string, number> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!(key in defaults)) continue
    const n = Math.round(Number(value))
    if (!Number.isFinite(n) || n < 1) continue
    out[key] = Math.min(n, 720)
  }
  return out
}

/** Effective hours per status (defaults merged with tenant overrides). */
export function effectiveStatusSlaHours(
  overrides: Record<string, number> | null | undefined,
): Record<string, number> {
  return { ...defaultStatusSlaHours(), ...(overrides ?? {}) }
}

export function statusSlaHoursMap(
  overrides: Record<string, number> | null | undefined,
): Map<OrderStatus, number> {
  return new Map(
    Object.entries(effectiveStatusSlaHours(overrides)).map(([status, hours]) => [
      status as OrderStatus,
      hours,
    ]),
  )
}
