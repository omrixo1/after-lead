/* i18n-ignore-file — API adapter stub until Nest /calendar/collections ships. */
import { apiFetch } from '@/lib/api'
import type {
  CalendarCollectionsSnapshot,
  CalendarCustomRow,
  CreateCalendarCollectionInput,
  DeleteCalendarMode,
  DeleteCalendarResult,
  PatchCalendarCollectionInput,
  PatchCalendarPrefInput,
} from '@/lib/calendar-collections-types'
import type { CalendarCollectionsAdapter } from '@/lib/calendar-collections-mock-adapter'

/**
 * Live HTTP adapter. Only used when VITE_CALENDAR_COLLECTIONS_API_LIVE=true
 * after the pending migration + Nest routes exist.
 */
export function createCalendarCollectionsApiAdapter(token: string): CalendarCollectionsAdapter {
  return {
    mode: 'api',

    list() {
      return apiFetch<CalendarCollectionsSnapshot>('/calendar/collections', { token })
    },

    create(_ctx, input: CreateCalendarCollectionInput) {
      return apiFetch<CalendarCustomRow>('/calendar/collections', {
        method: 'POST',
        token,
        body: JSON.stringify(input),
      })
    },

    patch(_ctx, id, input: PatchCalendarCollectionInput) {
      return apiFetch<CalendarCustomRow>(`/calendar/collections/${id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify(input),
      })
    },

    patchPref(_ctx, sourceKey, input: PatchCalendarPrefInput) {
      return apiFetch<void>(`/calendar/collections/prefs/${encodeURIComponent(sourceKey)}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify(input),
      })
    },

    reorder(_ctx, group, orderedIds) {
      return apiFetch<void>('/calendar/collections/reorder', {
        method: 'POST',
        token,
        body: JSON.stringify({ group, orderedIds }),
      })
    },

    delete(_ctx, id, mode: DeleteCalendarMode) {
      return apiFetch<DeleteCalendarResult>(`/calendar/collections/${id}?mode=${mode}`, {
        method: 'DELETE',
        token,
      })
    },

    undoDelete(_ctx, undoToken) {
      return apiFetch<void>(`/calendar/collections/undo/${encodeURIComponent(undoToken)}`, {
        method: 'POST',
        token,
      })
    },

    bindEvent() {
      /* server owns calendarId once live */
    },

    getEventCalendarId() {
      return null
    },
  }
}
