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

export function minutesFromMidnight(d: Date): number {
  return d.getHours() * 60 + d.getMinutes()
}

export const CALENDAR_DAY_START_HOUR = 9
export const CALENDAR_DAY_END_HOUR = 17
export const CALENDAR_HOUR_HEIGHT_PX = 64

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
  return Math.max(8, Math.min(100, (duration / total) * 100))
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
