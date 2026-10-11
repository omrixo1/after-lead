import type { PointerEvent as ReactPointerEvent } from 'react'

import type { CalendarEvent } from '@/lib/calendar-types'
import { EVENT_COLOR_CLASS } from '@/lib/calendar-types'
import {
  CALENDAR_EVENT_GAP_PX,
  CALENDAR_EVENT_INSET_X_PX,
  CALENDAR_HOUR_HEIGHT_PX,
  eventBlockSize,
  eventHeightPx,
  eventTopPx,
  formatTimeCompact,
  formatTimeRange,
  type EventBlockSize,
} from '@/lib/calendar-utils'
import { cn } from '@/lib/utils'

type CalendarTimedEventProps = {
  ev: CalendarEvent
  start: Date
  end: Date
  column: number
  columnCount: number
  isGhost?: boolean
  onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => void
}

function columnStyle(column: number, columnCount: number): { left: string; width: string } {
  if (columnCount <= 1) {
    return {
      left: `${CALENDAR_EVENT_INSET_X_PX}px`,
      width: `calc(100% - ${CALENDAR_EVENT_INSET_X_PX * 2}px)`,
    }
  }
  const colWidth = 100 / columnCount
  const overlap = Math.min(8, colWidth * 0.12)
  return {
    left: `calc(${column * colWidth}% + ${CALENDAR_EVENT_INSET_X_PX}px - ${column * overlap}px)`,
    width: `calc(${colWidth}% + ${overlap}px - ${CALENDAR_EVENT_INSET_X_PX}px)`,
  }
}

function sizeClasses(size: EventBlockSize) {
  switch (size) {
    case 'micro':
      return {
        root: 'rounded-[4px] px-1 py-0',
        title: 'text-[9px] font-semibold leading-none',
        meta: 'hidden',
        stripe: 'border-l-[2px]',
      }
    case 'compact':
      return {
        root: 'rounded-[5px] px-1.5 py-0',
        title: 'text-[10px] font-semibold leading-tight',
        meta: 'hidden',
        stripe: 'border-l-[3px]',
      }
    case 'standard':
      return {
        root: 'rounded-md px-1.5 py-0.5',
        title: 'text-[11px] font-semibold leading-tight',
        meta: 'text-[10px] leading-tight',
        stripe: 'border-l-[3px]',
      }
    default:
      return {
        root: 'rounded-md px-2 py-1',
        title: 'text-xs font-semibold leading-snug',
        meta: 'text-[10px] leading-snug',
        stripe: 'border-l-4',
      }
  }
}

export function CalendarTimedEvent({
  ev,
  start,
  end,
  column,
  columnCount,
  isGhost,
  onPointerDown,
}: CalendarTimedEventProps) {
  const styles = EVENT_COLOR_CLASS[ev.color]
  const rawHeight = eventHeightPx(start, end, CALENDAR_HOUR_HEIGHT_PX)
  const heightPx = Math.max(3, rawHeight - CALENDAR_EVENT_GAP_PX)
  const topPx = eventTopPx(start) + CALENDAR_EVENT_GAP_PX / 2
  const size = eventBlockSize(heightPx)
  const sizing = sizeClasses(size)
  const pos = columnStyle(column, columnCount)
  const durationMin = Math.max(1, (end.getTime() - start.getTime()) / 60_000)

  const timeLabel =
    size === 'expanded' || durationMin >= 60
      ? formatTimeRange(start, end)
      : formatTimeCompact(start)

  const showTitle = heightPx >= 12

  return (
    <button
      type="button"
      data-calendar-event
      onPointerDown={onPointerDown}
      title={`${ev.title} · ${formatTimeRange(start, end)}`}
      className={cn(
        'absolute z-[5] overflow-hidden text-left',
        'cursor-grab touch-none',
        'shadow-[0_1px_2px_rgba(60,64,67,0.12)]',
        'transition-[box-shadow,transform,filter] duration-150',
        'hover:z-[6] hover:brightness-[0.98] hover:shadow-[0_2px_6px_rgba(60,64,67,0.18)]',
        'active:cursor-grabbing active:scale-[0.99]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]/50 focus-visible:ring-offset-1',
        styles.card,
        styles.stripe,
        sizing.root,
        sizing.stripe,
        isGhost && 'opacity-25 saturate-50',
      )}
      style={{
        top: topPx,
        height: heightPx,
        left: pos.left,
        width: pos.width,
      }}
    >
      {showTitle ? (
        <div className="flex h-full min-w-0 items-start gap-1">
          <div className="min-w-0 flex-1 overflow-hidden">
            <p className={cn('truncate', sizing.title, styles.title)}>{ev.title}</p>
            {size !== 'micro' && size !== 'compact' ? (
              <p className={cn('truncate tabular-nums text-[#5F6368] dark:text-muted-foreground', sizing.meta)}>
                {timeLabel}
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <span className="sr-only">{ev.title}</span>
      )}

      {/* Resize affordance hint on taller blocks */}
      {size === 'expanded' ? (
        <span
          className="pointer-events-none absolute inset-x-3 bottom-0.5 h-0.5 rounded-full bg-current opacity-10"
          aria-hidden
        />
      ) : null}
    </button>
  )
}
