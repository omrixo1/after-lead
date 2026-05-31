import type { CalendarEvent } from '@/lib/calendar-types'

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0)
}

export function addDays(d: Date, days: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + days)
  return x
}

/** Monday-start week containing `date`. */
export function weekDaysMonday(date: Date): Date[] {
  const day = date.getDay()
  const mondayOffset = day === 0 ? -6 : 1 - day
  const monday = addDays(startOfDay(date), mondayOffset)
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export function formatMonthYear(d: Date, locale = 'fr-FR'): string {
  const raw = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(d)
  return raw.charAt(0).toUpperCase() + raw.slice(1)
}

export function formatMonthShortUpper(d: Date): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short' })
    .format(d)
    .toUpperCase()
    .replace('.', '')
}

export function formatDayNumber(d: Date): string {
  return String(d.getDate())
}

export function formatWeekdayShort(d: Date, locale = 'en-US'): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(d)
}

export function formatMonthRange(week: Date[], locale = 'fr-FR'): string {
  const start = week[0]
  const end = week[6]
  const fmt = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', year: 'numeric' })
  return `${fmt.format(start)} – ${fmt.format(end)}`
}

export function formatTime(d: Date, locale = 'en-US'): string {
  return new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
    .format(d)
    .replace(/\s/g, ' ')
    .toLowerCase()
}

/** Compact time for French UI labels (24 h). */
export function formatTimeCompact(d: Date, locale = 'fr-FR'): string {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d)
}

export function formatTimeRange(start: Date, end: Date, locale = 'fr-FR'): string {
  return `${formatTimeCompact(start, locale)} – ${formatTimeCompact(end, locale)}`
}

export function minutesRangeOverlaps(startA: number, endA: number, startB: number, endB: number): boolean {
  return startA < endB && endA > startB
}

export function isWeekend(d: Date): boolean {
  const day = d.getDay()
  return day === 0 || day === 6
}

export function isPastSlot(day: Date, startMinutes: number, reference = new Date()): boolean {
  if (!isSameDay(day, reference)) return false
  return startMinutes < reference.getHours() * 60 + reference.getMinutes()
}

export function minutesFromMidnight(d: Date): number {
  return d.getHours() * 60 + d.getMinutes()
}

export const CALENDAR_DAY_START_HOUR = 6
export const CALENDAR_DAY_END_HOUR = 22
export const CALENDAR_HOUR_HEIGHT_PX = 56
export const CALENDAR_SNAP_MINUTES = 15
export const CALENDAR_DRAG_THRESHOLD_PX = 5

export function calendarHours(): number[] {
  const hours: number[] = []
  for (let h = CALENDAR_DAY_START_HOUR; h <= CALENDAR_DAY_END_HOUR; h++) hours.push(h)
  return hours
}

export function formatHourLabel(hour: number): string {
  if (hour === 12) return '12 PM'
  if (hour > 12) return `${hour - 12} PM`
  return `${hour} AM`
}

export function eventLayoutTopPercent(start: Date, dayStartHour: number, dayEndHour: number): number {
  const startMin = dayStartHour * 60
  const endMin = (dayEndHour + 1) * 60
  const total = endMin - startMin
  const top = minutesFromMidnight(start) - startMin
  return Math.max(0, Math.min(100, (top / total) * 100))
}

export function eventLayoutHeightPercent(
  start: Date,
  end: Date,
  dayStartHour: number,
  dayEndHour: number,
): number {
  const startMin = dayStartHour * 60
  const endMin = (dayEndHour + 1) * 60
  const total = endMin - startMin
  const duration = Math.max(15, minutesFromMidnight(end) - minutesFromMidnight(start))
  return Math.max(2, Math.min(100, (duration / total) * 100))
}

export const CALENDAR_EVENT_GAP_PX = 2
export const CALENDAR_EVENT_INSET_X_PX = 4

/** Exact pixel top within the timed grid. */
export function eventTopPx(
  start: Date,
  dayStartHour = CALENDAR_DAY_START_HOUR,
  hourHeightPx = CALENDAR_HOUR_HEIGHT_PX,
): number {
  const minutesFromStart = minutesFromMidnight(start) - dayStartHour * 60
  return (minutesFromStart / 60) * hourHeightPx
}

/** Exact pixel height from event duration (no artificial minimum). */
export function eventHeightPx(
  start: Date,
  end: Date,
  hourHeightPx = CALENDAR_HOUR_HEIGHT_PX,
): number {
  const durationMin = Math.max(1, minutesFromMidnight(end) - minutesFromMidnight(start))
  return (durationMin / 60) * hourHeightPx
}

export type TimedEventLayoutItem = {
  ev: CalendarEvent
  start: Date
  end: Date
  column: number
  columnCount: number
}

/** Side-by-side columns for overlapping events (Google Calendar style). */
export function layoutTimedEventsForDay(
  items: Array<{ ev: CalendarEvent; start: Date; end: Date }>,
): TimedEventLayoutItem[] {
  if (items.length === 0) return []

  const sorted = [...items].sort(
    (a, b) => a.start.getTime() - b.start.getTime() || a.end.getTime() - b.end.getTime(),
  )

  const clusters: (typeof sorted)[] = []
  let cluster: typeof sorted = []
  let clusterEnd = 0

  for (const item of sorted) {
    const startMs = item.start.getTime()
    const endMs = item.end.getTime()
    if (cluster.length === 0 || startMs < clusterEnd) {
      cluster.push(item)
      clusterEnd = Math.max(clusterEnd, endMs)
    } else {
      clusters.push(cluster)
      cluster = [item]
      clusterEnd = endMs
    }
  }
  if (cluster.length > 0) clusters.push(cluster)

  const result: TimedEventLayoutItem[] = []

  for (const group of clusters) {
    const columns: (typeof sorted)[] = []

    for (const item of group) {
      let placed = false
      for (const col of columns) {
        const last = col[col.length - 1]
        if (item.start.getTime() >= last.end.getTime()) {
          col.push(item)
          placed = true
          break
        }
      }
      if (!placed) columns.push([item])
    }

    const columnCount = columns.length
    columns.forEach((col, column) => {
      for (const item of col) {
        result.push({ ...item, column, columnCount })
      }
    })
  }

  return result
}

export type EventBlockSize = 'micro' | 'compact' | 'standard' | 'expanded'

export function eventBlockSize(heightPx: number): EventBlockSize {
  if (heightPx < 20) return 'micro'
  if (heightPx < 36) return 'compact'
  if (heightPx < 56) return 'standard'
  return 'expanded'
}

export function clampEventToDay(eventStart: Date, eventEnd: Date, day: Date): { start: Date; end: Date } | null {
  const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, 0, 0, 0)
  const dayEnd = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999)
  if (eventEnd < dayStart || eventStart > dayEnd) return null
  return {
    start: eventStart < dayStart ? dayStart : eventStart,
    end: eventEnd > dayEnd ? dayEnd : eventEnd,
  }
}

export function snapMinutes(minutes: number, step = CALENDAR_SNAP_MINUTES): number {
  return Math.round(minutes / step) * step
}

export function calendarDaySpanMinutes(dayStartHour: number, dayEndHour: number): number {
  return (dayEndHour + 1 - dayStartHour) * 60
}

/** Fraction 0..1 within the timed grid → snapped minutes from midnight. */
export function yFractionToMinutes(
  fraction: number,
  dayStartHour = CALENDAR_DAY_START_HOUR,
  dayEndHour = CALENDAR_DAY_END_HOUR,
): number {
  const startMin = dayStartHour * 60
  const endMin = (dayEndHour + 1) * 60
  const total = endMin - startMin
  const raw = startMin + fraction * total
  return snapMinutes(Math.max(startMin, Math.min(endMin - CALENDAR_SNAP_MINUTES, raw)))
}

export function minutesToDateOnDay(day: Date, minutesFromMidnight: number): Date {
  const h = Math.floor(minutesFromMidnight / 60)
  const m = minutesFromMidnight % 60
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0, 0)
}

export function eventDurationMinutes(start: Date, end: Date): number {
  return Math.max(CALENDAR_SNAP_MINUTES, minutesFromMidnight(end) - minutesFromMidnight(start))
}

export function moveEventPreservingDuration(event: { start: Date; end: Date }, newStart: Date): { start: Date; end: Date } {
  const durationMs = event.end.getTime() - event.start.getTime()
  return { start: newStart, end: new Date(newStart.getTime() + durationMs) }
}

export function moveAllDayEvent(event: { start: Date; end: Date }, targetDay: Date): { start: Date; end: Date } {
  const dayCount = Math.max(
    1,
    Math.round((startOfDay(event.end).getTime() - startOfDay(event.start).getTime()) / 86_400_000) + 1,
  )
  const newStart = startOfDay(targetDay)
  const newEnd = addDays(newStart, dayCount - 1)
  newEnd.setHours(23, 59, 59, 999)
  return { start: newStart, end: newEnd }
}
