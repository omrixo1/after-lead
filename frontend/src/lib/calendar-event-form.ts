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
  return {
    title: '',
    date,
    endDate: date,
    allDay: false,
    startTime: '09:00',
    endTime: '10:00',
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
