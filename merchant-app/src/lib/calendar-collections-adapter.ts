import { CALENDAR_COLLECTIONS_USE_MOCK } from '@/lib/calendar-collections-features'
import { createCalendarCollectionsApiAdapter } from '@/lib/calendar-collections-api-adapter'
import {
  createCalendarCollectionsMockAdapter,
  type CalendarCollectionsAdapter,
} from '@/lib/calendar-collections-mock-adapter'

let cached: CalendarCollectionsAdapter | null = null
let cachedToken: string | null = null

export function getCalendarCollectionsAdapter(token: string | null): CalendarCollectionsAdapter {
  const want: 'mock' | 'api' = CALENDAR_COLLECTIONS_USE_MOCK ? 'mock' : 'api'
  if (!CALENDAR_COLLECTIONS_USE_MOCK && !token) {
    return createCalendarCollectionsMockAdapter()
  }
  if (!cached || cached.mode !== want || cachedToken !== token) {
    cached = want === 'mock' ? createCalendarCollectionsMockAdapter() : createCalendarCollectionsApiAdapter(token!)
    cachedToken = token
  }
  return cached
}

export type { CalendarCollectionsAdapter }
