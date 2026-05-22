import type { CalendarEvent, EventColor } from '@/lib/calendar-types'
import { addDays, startOfDay } from '@/lib/calendar-utils'

function at(day: Date, hour: number, minute = 0): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, 0, 0)
}

/** Demo events anchored to the week of `anchor` (matches reference layout). */
export function buildDemoCalendarEvents(anchor: Date): CalendarEvent[] {
  const monday = startOfDay(anchor)
  const d = (offset: number) => addDays(monday, offset)

  const mk = (
    id: string,
    dayOffset: number,
    title: string,
    startH: number,
    startM: number,
    endH: number,
    endM: number,
    color: EventColor,
    category: CalendarEvent['category'] = 'shared',
    showDot = false,
  ): CalendarEvent => ({
    id,
    title,
    start: at(d(dayOffset), startH, startM),
    end: at(d(dayOffset), endH, endM),
    color,
    category,
    showDot,
  })

  return [
    mk('1', 0, 'Monday standup', 9, 0, 9, 30, 'gray', 'shared'),
    mk('2', 0, 'Content planning', 11, 0, 12, 0, 'blue', 'shared', true),
    mk('3', 1, 'One-on-one with Eva', 10, 0, 10, 45, 'pink', 'shared', true),
    mk('4', 1, 'Catch up w/ Alex', 15, 30, 16, 15, 'purple', 'shared'),
    mk('5', 2, 'Deep work', 9, 0, 10, 0, 'blue', 'shared', true),
    mk('6', 2, 'Design sync', 10, 30, 11, 15, 'blue', 'shared'),
    mk('7', 2, 'Meetup event', 15, 0, 16, 0, 'yellow', 'public', true),
    mk('8', 2, 'SEO planning', 13, 30, 14, 30, 'blue', 'shared'),
    mk('9', 3, 'Lunch with Olivia', 12, 0, 13, 0, 'green', 'shared'),
    mk('10', 4, 'Friday standup', 9, 0, 9, 30, 'gray', 'shared'),
    mk('11', 4, 'Olivia x Riley', 10, 0, 10, 45, 'purple', 'shared', true),
    mk('12', 4, 'Product demo', 13, 30, 14, 30, 'blue', 'public', true),
    mk('13', 5, 'House inspection', 11, 0, 12, 30, 'orange', 'archived'),
    mk('14', 6, "Ava's engagement party", 13, 30, 15, 0, 'purple', 'public', true),
  ]
}
