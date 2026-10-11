import type { CalendarEventRecord } from '@/lib/calendar-api'
import type { CalendarEvent, EventColor } from '@/lib/calendar-types'

export type CalendarEventFormState = {
  title: string
  date: string
  endDate: string
  allDay: boolean
  startTime: string
  endTime: string
  color: EventColor
  notes: string
  archived: boolean
}

export function dateInputValue(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function timeInputValue(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0')
  const m = String(d.getMinutes()).padStart(2, '0')
  return `${h}:${m}`
}

export function defaultFormState(anchor?: Date): CalendarEventFormState {
  const base = anchor ?? new Date()
  const date = dateInputValue(base)
  const hasExplicitTime = anchor != null && (anchor.getHours() !== 0 || anchor.getMinutes() !== 0)
  const end = hasExplicitTime ? new Date(base.getTime() + 60 * 60 * 1000) : null
  return {
    title: '',
    date,
    endDate: date,
    allDay: false,
    startTime: hasExplicitTime ? timeInputValue(base) : '09:00',
    endTime: hasExplicitTime && end ? timeInputValue(end) : '10:00',
    color: 'blue',
    notes: '',
    archived: false,
  }
}

export function formStateFromRecord(record: CalendarEventRecord): CalendarEventFormState {
  const start = new Date(record.startAt)
  const end = new Date(record.endAt)
  return {
    title: record.title,
    date: dateInputValue(start),
    endDate: dateInputValue(end),
    allDay: record.allDay,
    startTime: timeInputValue(start),
    endTime: timeInputValue(end),
    color: record.color,
    notes: record.notes ?? '',
    archived: record.archived,
  }
}

export function formStateToApiBody(form: CalendarEventFormState) {
  if (form.allDay) {
    return {
      title: form.title.trim(),
      allDay: true,
      color: form.color,
      notes: form.notes.trim() || undefined,
      archived: form.archived,
      startDate: form.date,
      endDate: form.endDate || form.date,
    }
  }
  const [y, m, d] = form.date.split('-').map((x) => Number.parseInt(x, 10))
  const [sh, sm] = form.startTime.split(':').map((x) => Number.parseInt(x, 10))
  const [eh, em] = form.endTime.split(':').map((x) => Number.parseInt(x, 10))
  const start = new Date(y, m - 1, d, sh, sm, 0, 0)
  const end = new Date(y, m - 1, d, eh, em, 0, 0)
  return {
    title: form.title.trim(),
    allDay: false,
    color: form.color,
    notes: form.notes.trim() || undefined,
    archived: form.archived,
    startAt: start.toISOString(),
    endAt: end.toISOString(),
  }
}

export function recordToCalendarEvent(record: CalendarEventRecord): CalendarEvent {
  return {
    id: record.id,
    title: record.title,
    start: new Date(record.startAt),
    end: new Date(record.endAt),
    color: record.color,
    category: record.archived ? 'archived' : 'shared',
    allDay: record.allDay,
    notes: record.notes,
  }
}

function parseFormDateTime(date: string, time: string): Date {
  const [y, m, d] = date.split('-').map((x) => Number.parseInt(x, 10))
  const [h, min] = time.split(':').map((x) => Number.parseInt(x, 10))
  return new Date(y, m - 1, d, h, min, 0, 0)
}

export function addMinutesToTime(time: string, minutes: number): string {
  const [h, m] = time.split(':').map((x) => Number.parseInt(x, 10))
  const total = h * 60 + m + minutes
  const nh = Math.floor(total / 60) % 24
  const nm = ((total % 60) + 60) % 60
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`
}

export function formDurationMinutes(form: CalendarEventFormState): number | null {
  if (form.allDay) return null
  const start = parseFormDateTime(form.date, form.startTime)
  const end = parseFormDateTime(form.date, form.endTime)
  return Math.round((end.getTime() - start.getTime()) / 60_000)
}

export function formEndTimeInvalid(form: CalendarEventFormState): boolean {
  const minutes = formDurationMinutes(form)
  return minutes !== null && minutes <= 0
}

export function formatFormWhenLabel(form: CalendarEventFormState, locale = 'fr-FR'): string {
  const [y, m, d] = form.date.split('-').map((x) => Number.parseInt(x, 10))
  const day = new Date(y, m - 1, d)

  if (form.allDay) {
    const startLabel = new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(day)
    if (!form.endDate || form.endDate === form.date) return startLabel
    const [ey, em, ed] = form.endDate.split('-').map((x) => Number.parseInt(x, 10))
    const endDay = new Date(ey, em - 1, ed)
    const endLabel = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(endDay)
    return `${startLabel} → ${endLabel}`
  }

  const start = parseFormDateTime(form.date, form.startTime)
  const end = parseFormDateTime(form.date, form.endTime)
  const dateLabel = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(start)
  const timeFmt = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false })
  return `${dateLabel} · ${timeFmt.format(start)} – ${timeFmt.format(end)}`
}

export function formatDurationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (m === 0) return h === 1 ? '1 h' : `${h} h`
  return `${h} h ${m} min`
}
