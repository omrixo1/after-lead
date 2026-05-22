import { apiFetch } from '@/lib/api'
import type { EventColor } from '@/lib/calendar-types'

export type CalendarEventRecord = {
  id: string
  tenantId: string
  title: string
  notes: string | null
  startAt: string
  endAt: string
  allDay: boolean
  color: EventColor
  archived: boolean
  createdById: string | null
  createdAt: string
  updatedAt: string
}

export type CreateCalendarEventBody = {
  title: string
  allDay: boolean
  color: EventColor
  notes?: string
  archived?: boolean
  startAt?: string
  endAt?: string
  startDate?: string
  endDate?: string
}

export type UpdateCalendarEventBody = Partial<CreateCalendarEventBody>

export function listCalendarEvents(
  token: string,
  params: { from: string; to: string; archived?: boolean },
) {
  const q = new URLSearchParams({ from: params.from, to: params.to })
  if (params.archived === true) q.set('archived', 'true')
  if (params.archived === false) q.set('archived', 'false')
  return apiFetch<CalendarEventRecord[]>(`/calendar/events?${q.toString()}`, { token })
}

export function createCalendarEvent(token: string, body: CreateCalendarEventBody) {
  return apiFetch<CalendarEventRecord>('/calendar/events', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function updateCalendarEvent(token: string, id: string, body: UpdateCalendarEventBody) {
  return apiFetch<CalendarEventRecord>(`/calendar/events/${id}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function deleteCalendarEvent(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/calendar/events/${id}`, {
    method: 'DELETE',
    token,
  })
}
