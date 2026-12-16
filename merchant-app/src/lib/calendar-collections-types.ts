/* i18n-ignore-file — DTO / keys; labels live in calendar-messages. */

import type { CalendarSource } from '@/lib/calendar-api'

/** App-derived calendar source keys (projected events). */
export type CalendarAppSourceKey =
  | Exclude<CalendarSource, 'personal' | 'team'>
  | 'leaves'

export type CalendarCollectionVisibility = 'PRIVATE' | 'TEAM' | 'MEMBERS'

export const CALENDAR_SWATCHES = [
  '#2bb3d6',
  '#46a31c',
  '#f08c35',
  '#e0453a',
  '#8a63f2',
  '#d9b400',
  '#9a9a9a',
  '#0ea5e9',
  '#ec4899',
  '#14b8a6',
  '#f97316',
  '#6366f1',
] as const

export const DEFAULT_APP_SOURCE_COLORS: Record<CalendarAppSourceKey, string> = {
  callbacks: '#f08c35',
  deliveries: '#2bb3d6',
  pickups: '#46a31c',
  handouts: '#8a63f2',
  purchases: '#d9b400',
  expenses: '#e0453a',
  closed: '#9a9a9a',
  leaves: '#14b8a6',
}

export type CalendarAppRow = {
  kind: 'app'
  id: string
  sourceKey: CalendarAppSourceKey
  color: string
  hidden: boolean
  sortOrder: number
}

export type CalendarCustomRow = {
  kind: 'custom'
  id: string
  name: string
  color: string
  visibility: CalendarCollectionVisibility
  memberUserIds: string[]
  sortOrder: number
  isDefault: boolean
  /** Maps to legacy CalendarEvent.calendar = personal | team */
  legacyKey: 'personal' | 'team' | null
  ownerUserId: string
  canEdit: boolean
  canDelete: boolean
  canShare: boolean
  hidden: boolean
  eventCount: number
  deletedAt?: string | null
}

export type CalendarCollectionsSnapshot = {
  app: CalendarAppRow[]
  custom: CalendarCustomRow[]
}

export type CreateCalendarCollectionInput = {
  name: string
  color: string
  visibility: CalendarCollectionVisibility
  memberUserIds?: string[]
}

export type PatchCalendarCollectionInput = {
  name?: string
  color?: string
  visibility?: CalendarCollectionVisibility
  memberUserIds?: string[]
  sortOrder?: number
}

export type PatchCalendarPrefInput = {
  color?: string
  hidden?: boolean
  sortOrder?: number
}

export type DeleteCalendarMode = 'move' | 'purge'

export type DeleteCalendarResult = {
  id: string
  mode: DeleteCalendarMode
  movedCount: number
  purgedCount: number
  /** Opaque undo token for mock/API restore within the toast window. */
  undoToken: string
}
