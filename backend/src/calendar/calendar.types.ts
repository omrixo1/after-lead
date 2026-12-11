export const CALENDAR_SOURCES = [
  'callbacks',
  'deliveries',
  'pickups',
  'handouts',
  'purchases',
  'expenses',
  'closed',
  'personal',
  'team',
] as const

export type CalendarSource = (typeof CALENDAR_SOURCES)[number]

export type CalendarTone =
  | 'info'
  | 'warning'
  | 'success'
  | 'caution'
  | 'critical'
  | 'neutral'
  | 'violet'

/** Mockup tones: rappels=warn, livraisons=info, ramassages=ok, dotations=vio… */
export const SOURCE_TONE: Record<CalendarSource, CalendarTone> = {
  callbacks: 'warning',
  deliveries: 'info',
  pickups: 'success',
  handouts: 'violet',
  purchases: 'caution',
  expenses: 'critical',
  closed: 'neutral',
  personal: 'info',
  team: 'violet',
}

export type CalendarEventDto = {
  id: string
  source: CalendarSource
  tone: CalendarTone
  title: string
  start: string
  end: string | null
  allDay: boolean
  /** Derived object deep-link payload. */
  href?: {
    kind: 'order' | 'manifest' | 'handout' | 'purchase' | 'expense' | 'event'
    id: string
  }
  meta?: Record<string, string | number | boolean | null>
  /** Manual event fields. */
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
