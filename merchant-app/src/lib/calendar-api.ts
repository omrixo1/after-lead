/* i18n-ignore-file — API DTOs / IANA timezone id, not UI copy. */
import { apiFetch } from '@/lib/api'

export type CalendarSource =
  | 'callbacks'
  | 'deliveries'
  | 'pickups'
  | 'handouts'
  | 'purchases'
  | 'expenses'
  | 'closed'
  | 'personal'
  | 'team'

export type CalendarTone =
  | 'info'
  | 'warning'
  | 'success'
  | 'caution'
  | 'critical'
  | 'neutral'
  | 'violet'

export type CalendarEventDto = {
  id: string
  source: CalendarSource
  tone: CalendarTone
  title: string
  start: string
  end: string | null
  allDay: boolean
  href?: { kind: string; id: string }
  meta?: Record<string, string | number | boolean | null>
  editable?: boolean
  kind?: 'event' | 'task'
  taskDone?: boolean
  calendar?: 'personal' | 'team'
  colour?: CalendarTone
  description?: string | null
  location?: string | null
  recurrence?: string | null
  reminderMinutes?: number[]
  attendeeMembershipIds?: string[]
  visibility?: 'private' | 'team'
}

export type CalendarRangeResponse = {
  from: string
  to: string
  timezone: 'Africa/Tunis'
  events: CalendarEventDto[]
  callHours: { start: string; end: string; workDays: string[] }
  sources: CalendarSource[]
}

export const ALL_CALENDAR_SOURCES: CalendarSource[] = [
  'callbacks',
  'deliveries',
  'pickups',
  'handouts',
  'purchases',
  'expenses',
  'closed',
  'personal',
  'team',
]

export function fetchCalendarRange(
  token: string,
  q: { from: string; to: string; sources?: CalendarSource[]; boutiqueId?: string | null },
) {
  const params = new URLSearchParams()
  params.set('from', q.from)
  params.set('to', q.to)
  if (q.sources?.length) params.set('sources', q.sources.join(','))
  if (q.boutiqueId) params.set('boutiqueId', q.boutiqueId)
  return apiFetch<CalendarRangeResponse>(`/calendar?${params}`, { token })
}

export function fetchCalendarReminders(token: string) {
  return apiFetch<{ items: Array<{ id: string; title: string; kind: string; href?: { kind: string; id: string } }> }>(
    '/calendar/reminders',
    { token },
  )
}

export function createCalendarEvent(
  token: string,
  body: {
    title: string
    description?: string | null
    startAt: string
    endAt?: string | null
    allDay?: boolean
    location?: string | null
    calendar?: 'personal' | 'team'
    attendeeMembershipIds?: string[]
    reminderMinutes?: number[]
    recurrenceFreq?: 'none' | 'daily' | 'weekly' | 'monthly'
    recurrenceUntil?: string | null
    colour?: CalendarTone
    visibility?: 'private' | 'team'
    kind?: 'event' | 'task'
    boutiqueId?: string | null
    taskDone?: boolean
  },
) {
  return apiFetch<CalendarEventDto>('/calendar/events', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function updateCalendarEvent(token: string, id: string, body: Record<string, unknown>) {
  return apiFetch<CalendarEventDto>(`/calendar/events/${id}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function deleteCalendarEvent(token: string, id: string) {
  return apiFetch<{ ok: boolean; id: string }>(`/calendar/events/${id}`, { method: 'DELETE', token })
}

export function restoreCalendarEvent(token: string, id: string) {
  return apiFetch<CalendarEventDto>(`/calendar/events/${id}/restore`, { method: 'POST', token })
}
