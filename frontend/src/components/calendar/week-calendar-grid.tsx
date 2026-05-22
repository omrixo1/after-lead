import { useMemo } from 'react'

import type { CalendarEvent } from '@/lib/calendar-types'
import { EVENT_COLOR_CLASS } from '@/lib/calendar-types'
import {
  CALENDAR_DAY_END_HOUR,
  CALENDAR_DAY_START_HOUR,
  CALENDAR_HOUR_HEIGHT_PX,
  calendarHours,
  clampEventToDay,
  eventLayoutHeightPercent,
  eventLayoutTopPercent,
  formatHourLabel,
  formatTime,
  isSameDay,
} from '@/lib/calendar-utils'
import { cn } from '@/lib/utils'

type WeekCalendarGridProps = {
  weekDays: Date[]
  events: CalendarEvent[]
  now: Date
  /** Mobile / day mode: single column index 0..6 */
  focusDayIndex?: number | null
  onEventClick?: (event: CalendarEvent) => void
}

const ALL_DAY_BAND_PX = 36

export function WeekCalendarGrid({ weekDays, events, now, focusDayIndex, onEventClick }: WeekCalendarGridProps) {
  const hours = calendarHours()
  const gridHeight = hours.length * CALENDAR_HOUR_HEIGHT_PX
  const visibleDays =
    focusDayIndex != null ? [weekDays[focusDayIndex]].filter(Boolean) : weekDays
  const dayIndices =
    focusDayIndex != null ? [focusDayIndex] : weekDays.map((_, i) => i)

  const eventsByDay = useMemo(() => {
    return dayIndices.map((dayIndex) => {
      const day = weekDays[dayIndex]
      const allDay: Array<{ ev: CalendarEvent }> = []
      const timed: Array<{ ev: CalendarEvent; start: Date; end: Date }> = []
      for (const ev of events) {
        if (ev.allDay) {
          if (clampEventToDay(ev.start, ev.end, day)) allDay.push({ ev })
          continue
        }
        const clamped = clampEventToDay(ev.start, ev.end, day)
        if (clamped) timed.push({ ev, ...clamped })
      }
      return { allDay, timed }
    })
  }, [dayIndices, events, weekDays])

  const nowLine = useMemo(() => {
    const h = now.getHours() + now.getMinutes() / 60
    if (h < CALENDAR_DAY_START_HOUR || h > CALENDAR_DAY_END_HOUR + 1) return null
    const pct =
      ((h - CALENDAR_DAY_START_HOUR) / (CALENDAR_DAY_END_HOUR + 1 - CALENDAR_DAY_START_HOUR)) * 100
    const showToday = visibleDays.some((d) => isSameDay(d, now))
    if (!showToday) return null
    return pct
  }, [now, visibleDays])

  return (
    <div className="relative min-w-0">
      <div
        className={cn(
          'grid border-t border-[#E8EAED] dark:border-border',
          focusDayIndex != null ? 'grid-cols-[52px_1fr]' : 'grid-cols-[52px_repeat(7,minmax(0,1fr))]',
        )}
      >
        <div className="border-r border-[#E8EAED] bg-[#FAFBFC] dark:border-border dark:bg-muted/30" />
        {visibleDays.map((day) => {
          const isToday = isSameDay(day, now)
          return (
            <div
              key={day.toISOString()}
              className="border-r border-[#E8EAED] bg-[#FAFBFC] py-2 text-center last:border-r-0 dark:border-border dark:bg-muted/20"
            >
              <span className="text-[11px] font-medium uppercase tracking-wide text-[#868C98] dark:text-muted-foreground">
                {new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(day)}
              </span>
              <span
                className={cn(
                  'mt-0.5 inline-flex size-7 items-center justify-center rounded-full text-sm font-semibold tabular-nums',
                  isToday
                    ? 'bg-[#121212] text-white dark:bg-primary dark:text-primary-foreground'
                    : 'text-[#1F2937] dark:text-foreground',
                )}
              >
                {day.getDate()}
              </span>
            </div>
          )
        })}
      </div>

      <div
        className={cn(
          'grid overflow-x-auto',
          focusDayIndex != null ? 'grid-cols-[52px_1fr]' : 'grid-cols-[52px_repeat(7,minmax(88px,1fr))]',
        )}
      >
        <div className="relative border-r border-[#E8EAED] bg-white dark:border-border dark:bg-card">
          {hours.map((hour) => (
            <div
              key={hour}
              className="flex items-start justify-end border-b border-[#F0F1F3] pr-2 pt-1 text-[11px] font-medium text-[#868C98] dark:border-border/60 dark:text-muted-foreground"
              style={{ height: CALENDAR_HOUR_HEIGHT_PX }}
            >
              {formatHourLabel(hour)}
            </div>
          ))}
          {nowLine != null ? (
            <div
              className="pointer-events-none absolute right-0 z-20 flex w-full translate-y-[-50%] items-center justify-end pr-1"
              style={{ top: `${nowLine}%` }}
            >
              <span className="rounded bg-white px-1 text-[10px] font-semibold tabular-nums text-[#525866] shadow-sm ring-1 ring-[#E8EAED] dark:bg-card dark:ring-border">
                {formatTime(now)}
              </span>
            </div>
          ) : null}
        </div>

        {eventsByDay.map((daySlice, colIndex) => {
          const day = visibleDays[colIndex]
          const hasAllDay = daySlice.allDay.length > 0
          const totalHeight = gridHeight + (hasAllDay ? ALL_DAY_BAND_PX : 0)
          return (
            <div
              key={day.toISOString()}
              className="relative border-r border-[#E8EAED] bg-white last:border-r-0 dark:border-border dark:bg-card"
              style={{ height: totalHeight }}
            >
              {hasAllDay ? (
                <div
                  className="absolute left-0 right-0 top-0 z-[6] flex flex-col gap-0.5 overflow-hidden border-b border-[#E8EAED] bg-[#FAFBFC] p-0.5 dark:border-border dark:bg-muted/20"
                  style={{ height: ALL_DAY_BAND_PX }}
                >
                  <div className="flex h-full flex-col gap-0.5 overflow-hidden">
                    {daySlice.allDay.map(({ ev }) => {
                      const styles = EVENT_COLOR_CLASS[ev.color]
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => onEventClick?.(ev)}
                          className={cn(
                            'min-h-[22px] flex-1 truncate rounded border px-1.5 py-0.5 text-left text-[11px] font-semibold',
                            styles.card,
                            styles.title,
                          )}
                        >
                          {ev.title}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : null}
              <div
                className="absolute left-0 right-0 bottom-0"
                style={{ top: hasAllDay ? ALL_DAY_BAND_PX : 0, height: gridHeight }}
              >
                {hours.map((hour) => (
                  <div
                    key={hour}
                    className="border-b border-[#F0F1F3] dark:border-border/60"
                    style={{ height: CALENDAR_HOUR_HEIGHT_PX }}
                  />
                ))}

                {nowLine != null && isSameDay(day, now) ? (
                  <div
                    className="pointer-events-none absolute left-0 right-0 z-10 border-t-2 border-dotted border-[#94A3B8]"
                    style={{ top: `${nowLine}%` }}
                  >
                    <span className="absolute -left-1 top-0 size-2 -translate-y-1/2 rounded-full bg-[#94A3B8]" />
                  </div>
                ) : null}

                {daySlice.timed.map(({ ev, start, end }) => {
                  const styles = EVENT_COLOR_CLASS[ev.color]
                  const top = eventLayoutTopPercent(start, CALENDAR_DAY_START_HOUR, CALENDAR_DAY_END_HOUR)
                  const height = eventLayoutHeightPercent(
                    start,
                    end,
                    CALENDAR_DAY_START_HOUR,
                    CALENDAR_DAY_END_HOUR,
                  )
                  return (
                    <button
                      key={`${ev.id}-${day.toISOString()}`}
                      type="button"
                      onClick={() => onEventClick?.(ev)}
                      className={cn(
                        'absolute left-1 right-1 z-[5] overflow-hidden rounded-lg border px-2 py-1.5 text-left shadow-sm transition-shadow hover:shadow-md',
                        styles.card,
                      )}
                      style={{ top: `${top}%`, height: `${height}%`, minHeight: 44 }}
                    >
                      {ev.showDot ? (
                        <span
                          className={cn('absolute right-1.5 top-1.5 size-1.5 rounded-full', styles.dot)}
                        />
                      ) : null}
                      <p className={cn('truncate text-xs font-semibold leading-tight', styles.title)}>
                        {ev.title}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-[#6B7280] dark:text-muted-foreground">
                        {formatTime(start)}
                      </p>
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
