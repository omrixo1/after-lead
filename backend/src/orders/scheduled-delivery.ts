import type { Prisma } from '@prisma/client'

/** « Confirmer · livrer plus tard » — dates are calendar days in the workspace zone (Africa/Tunis). */
export const SCHEDULE_TZ = 'Africa/Tunis'
/** Latest delivery date an agent can pick, counted from today. */
export const SCHEDULE_MAX_DAYS = 30
export const SCHEDULE_LEAD_DAYS_DEFAULT = 1
export const SCHEDULE_LEAD_DAYS_MAX = 7

export type ScheduleDateError = 'invalid' | 'past' | 'tooFar' | 'sunday'

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/

/** Today (YYYY-MM-DD) in the workspace zone. */
export function scheduleToday(now = new Date(), tz = SCHEDULE_TZ): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

function dayToUtc(day: string): Date | null {
  const m = ISO_DAY.exec(day)
  if (!m) return null
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.toISOString().slice(0, 10) === day ? d : null
}

export function addDays(day: string, n: number): string {
  const d = dayToUtc(day)
  if (!d) throw new Error(`bad day ${day}`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** `@db.Date` column value → YYYY-MM-DD (Prisma returns UTC midnight). */
export function dayOf(value: Date | null | undefined): string | null {
  return value ? value.toISOString().slice(0, 10) : null
}

/** YYYY-MM-DD → value for a `@db.Date` column. */
export function dateColumn(day: string): Date {
  const d = dayToUtc(day)
  if (!d) throw new Error(`bad day ${day}`)
  return d
}

/** Rules: from tomorrow, at most {@link SCHEDULE_MAX_DAYS} days ahead, never a Sunday. */
export function validateScheduleDay(day: string, today: string): ScheduleDateError | null {
  const d = dayToUtc(day)
  if (!d) return 'invalid'
  if (day <= today) return 'past'
  if (day > addDays(today, SCHEDULE_MAX_DAYS)) return 'tooFar'
  if (d.getUTCDay() === 0) return 'sunday'
  return null
}

export function clampLeadDays(n: unknown): number {
  const v = Math.round(Number(n))
  if (!Number.isFinite(v)) return SCHEDULE_LEAD_DAYS_DEFAULT
  return Math.min(SCHEDULE_LEAD_DAYS_MAX, Math.max(0, v))
}

/** Day the order goes to Préparation / Expédition: delivery date minus the workspace lead time. */
export function releaseDayFor(deliveryDay: string, leadDays: number): string {
  return addDays(deliveryDay, -clampLeadDays(leadDays))
}

export function isReleaseDue(deliveryDay: string, leadDays: number, today: string): boolean {
  return releaseDayFor(deliveryDay, leadDays) <= today
}

/** Day of the « Rappel avant envoi » call (the day before release), or null when that day is already past. */
export function recallDayFor(deliveryDay: string, leadDays: number, today: string): string | null {
  const day = addDays(releaseDayFor(deliveryDay, leadDays), -1)
  return day < today ? null : day
}

/** « Livrer à partir du 14/12 » — printed for the courier (labels, Intigo, Shipper). */
export function scheduleRemark(deliveryDay: string | null): string | null {
  if (!deliveryDay) return null
  const [, mm, dd] = deliveryDay.split('-')
  return `Livrer à partir du ${dd}/${mm}`
}

/** Courier remark + schedule line, as sent to carriers and printed on labels. */
export function courierRemark(note: string | null | undefined, deliveryNotBefore: Date | null | undefined): string | null {
  const parts = [note?.trim() || null, scheduleRemark(dayOf(deliveryNotBefore))].filter((p): p is string => Boolean(p))
  return parts.length ? parts.join(' · ') : null
}

/** Confirmed for a later date and not released yet: stays out of Préparation / Expédition, no stock reserved. */
export function isScheduleHeld(order: { deliveryNotBefore: Date | null; scheduleReleasedAt: Date | null }): boolean {
  return order.deliveryNotBefore != null && order.scheduleReleasedAt == null
}

export const RECALL_TASK_SELECT = { deliveryNotBefore: true, scheduleReleasedAt: true, recallBeforeShip: true } as const

/** « Rappel avant envoi » due in Appels à confirmer (confirmed order, still held, recall time reached). */
export function isRecallTask(
  order: {
    status: string
    callbackAt: Date | null
    deliveryNotBefore?: Date | null
    scheduleReleasedAt?: Date | null
    recallBeforeShip?: boolean
  },
  now = new Date(),
): boolean {
  return (
    order.status === 'CONFIRMED' &&
    order.deliveryNotBefore != null &&
    order.scheduleReleasedAt == null &&
    order.recallBeforeShip === true &&
    order.callbackAt != null &&
    order.callbackAt <= now
  )
}

/** Prisma filter: orders NOT held by a delivery schedule. */
export const NOT_SCHEDULE_HELD: Prisma.OrderWhereInput = {
  OR: [{ deliveryNotBefore: null }, { scheduleReleasedAt: { not: null } }],
}

/** Same as {@link NOT_SCHEDULE_HELD} for raw SQL on alias `o`. */
export const NOT_SCHEDULE_HELD_SQL = `(o."deliveryNotBefore" IS NULL OR o."scheduleReleasedAt" IS NOT NULL)`
