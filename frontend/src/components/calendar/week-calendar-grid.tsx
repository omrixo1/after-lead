import { Plus } from 'lucide-react'
import { useCallback, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'

import { CalendarTimedEvent } from '@/components/calendar/calendar-timed-event'
import type { CalendarEvent } from '@/lib/calendar-types'
import { EVENT_COLOR_CLASS } from '@/lib/calendar-types'
import {
  CALENDAR_EVENT_INSET_X_PX,
  CALENDAR_DAY_END_HOUR,
  CALENDAR_DAY_START_HOUR,
  CALENDAR_DRAG_THRESHOLD_PX,
  CALENDAR_HOUR_HEIGHT_PX,
  CALENDAR_SNAP_MINUTES,
  calendarDaySpanMinutes,
  calendarHours,
  clampEventToDay,
  eventHeightPx,
  eventTopPx,
  formatHourLabel,
  formatTime,
  formatTimeRange,
  isPastSlot,
  isSameDay,
  isWeekend,
  layoutTimedEventsForDay,
  minutesFromMidnight,
  minutesRangeOverlaps,
  minutesToDateOnDay,
  moveAllDayEvent,
  moveEventPreservingDuration,
  yFractionToMinutes,
} from '@/lib/calendar-utils'
import { cn } from '@/lib/utils'

export type CalendarEventMovePayload = {
  event: CalendarEvent
  newStart: Date
  newEnd: Date
}

type WeekCalendarGridProps = {
  weekDays: Date[]
  events: CalendarEvent[]
  now: Date
  focusDayIndex?: number | null
  onEventClick?: (event: CalendarEvent) => void
  onEventMove?: (payload: CalendarEventMovePayload) => void
  onSlotClick?: (day: Date, startMinutes: number) => void
}

const ALL_DAY_BAND_PX = 40
const DEFAULT_SLOT_MINUTES = 60

type ColumnMetrics = {
  dayIndex: number
  gridTop: number
  gridHeight: number
  left: number
  width: number
  allDayTop: number
}

type HoverSlot = {
  dayIndex: number
  startMinutes: number
  endMinutes: number
  occupied: boolean
  past: boolean
}

type DragState = {
  event: CalendarEvent
  pointerId: number
  originX: number
  originY: number
  grabOffsetY: number
  eventHeight: number
  dayIndex: number
  minutes: number
  active: boolean
  previewLeft: number
  previewTop: number
  previewWidth: number
  previewHeight: number
}

function findColumnAt(columns: ColumnMetrics[], clientX: number, clientY?: number): ColumnMetrics | null {
  for (const col of columns) {
    if (clientX >= col.left && clientX <= col.left + col.width) {
      if (clientY != null && (clientY < col.allDayTop || clientY > col.gridTop + col.gridHeight)) {
        continue
      }
      return col
    }
  }
  return null
}

function minutesFromPointer(clientY: number, col: ColumnMetrics, grabOffsetY: number): number {
  const eventTop = clientY - grabOffsetY
  const fraction = (eventTop - col.gridTop) / col.gridHeight
  return yFractionToMinutes(fraction)
}

function slotFromPointerY(col: ColumnMetrics, clientY: number): { startMinutes: number; endMinutes: number } | null {
  if (clientY < col.gridTop || clientY > col.gridTop + col.gridHeight) return null
  const fraction = (clientY - col.gridTop) / col.gridHeight
  const startMinutes = yFractionToMinutes(fraction)
  const dayEndMinutes = (CALENDAR_DAY_END_HOUR + 1) * 60
  const endMinutes = Math.min(startMinutes + DEFAULT_SLOT_MINUTES, dayEndMinutes)
  return { startMinutes, endMinutes: Math.max(startMinutes + CALENDAR_SNAP_MINUTES, endMinutes) }
}

function isInteractiveEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  return Boolean(target.closest('[data-calendar-event]'))
}

function slotOccupied(
  startMinutes: number,
  endMinutes: number,
  timed: Array<{ start: Date; end: Date }>,
): boolean {
  return timed.some(({ start, end }) =>
    minutesRangeOverlaps(startMinutes, endMinutes, minutesFromMidnight(start), minutesFromMidnight(end)),
  )
}

type SlotPreviewProps = {
  day: Date
  slot: HoverSlot
  variant: 'create' | 'drop'
  className?: string
}

function SlotPreview({ day, slot, variant, className }: SlotPreviewProps) {
  const start = minutesToDateOnDay(day, slot.startMinutes)
  const end = minutesToDateOnDay(day, slot.endMinutes)
  const topPx = eventTopPx(start) + 1
  const heightPx = Math.max(20, eventHeightPx(start, end) - 2)
  const isCreate = variant === 'create'

  return (
    <div
      className={cn(
        'pointer-events-none absolute z-[4] overflow-hidden rounded-md border-2 border-dashed transition-all duration-75',
        isCreate && !slot.occupied && !slot.past && 'border-[#1A73E8] bg-[#1A73E8]/12 shadow-[inset_0_0_0_1px_rgba(26,115,232,0.15)]',
        isCreate && slot.occupied && 'border-[#F59E0B] bg-[#FEF3C7]/50',
        isCreate && slot.past && !slot.occupied && 'border-[#94A3B8] bg-[#F1F5F9]/70',
        variant === 'drop' && 'border-[#1A73E8] bg-[#1A73E8]/18 shadow-md ring-1 ring-[#1A73E8]/30',
        className,
      )}
      style={{
        top: topPx,
        height: heightPx,
        left: CALENDAR_EVENT_INSET_X_PX,
        right: CALENDAR_EVENT_INSET_X_PX,
      }}
    >
      <div className="flex h-full flex-col justify-center gap-0.5 px-2 py-1">
        <p
          className={cn(
            'text-[11px] font-semibold tabular-nums',
            isCreate && slot.occupied && 'text-[#B45309]',
            isCreate && slot.past && !slot.occupied && 'text-[#64748B]',
            (isCreate && !slot.occupied && !slot.past) || variant === 'drop'
              ? 'text-[#1A73E8] dark:text-primary'
              : '',
          )}
        >
          {formatTimeRange(start, end)}
        </p>
        {isCreate ? (
          <p
            className={cn(
              'flex items-center gap-1 text-[10px] font-medium',
              slot.occupied ? 'text-[#B45309]' : slot.past ? 'text-[#64748B]' : 'text-[#1A73E8]/90',
            )}
          >
            <Plus className="size-3 shrink-0" aria-hidden />
            {slot.occupied ? 'Créneau occupé — clic pour ajouter quand même' : slot.past ? 'Créneau passé' : 'Cliquer pour créer'}
          </p>
        ) : (
          <p className="text-[10px] font-medium text-[#1A73E8]/90">Déposer ici</p>
        )}
      </div>
    </div>
  )
}

export function WeekCalendarGrid({
  weekDays,
  events,
  now,
  focusDayIndex,
  onEventClick,
  onEventMove,
  onSlotClick,
}: WeekCalendarGridProps) {
  const hours = calendarHours()
  const gridHeight = hours.length * CALENDAR_HOUR_HEIGHT_PX
  const visibleDays =
    focusDayIndex != null ? [weekDays[focusDayIndex]].filter(Boolean) : weekDays
  const dayIndices =
    focusDayIndex != null ? [focusDayIndex] : weekDays.map((_, i) => i)

  const columnRefs = useRef<(HTMLDivElement | null)[]>([])
  const timedGridRefs = useRef<(HTMLDivElement | null)[]>([])
  const gridSurfaceRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [hoverSlot, setHoverSlot] = useState<HoverSlot | null>(null)
  const [hoveredDayIndex, setHoveredDayIndex] = useState<number | null>(null)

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
      return { allDay, timed: layoutTimedEventsForDay(timed) }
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

  const measureColumns = useCallback((): ColumnMetrics[] => {
    return dayIndices.map((dayIndex, colIndex) => {
      const colEl = columnRefs.current[colIndex]
      const gridEl = timedGridRefs.current[colIndex]
      if (!colEl || !gridEl) {
        return {
          dayIndex,
          gridTop: 0,
          gridHeight,
          left: 0,
          width: 0,
          allDayTop: 0,
        }
      }
      const colRect = colEl.getBoundingClientRect()
      const gridRect = gridEl.getBoundingClientRect()
      return {
        dayIndex,
        gridTop: gridRect.top,
        gridHeight: gridRect.height,
        left: colRect.left,
        width: colRect.width,
        allDayTop: colRect.top,
      }
    })
  }, [dayIndices, gridHeight])

  const buildHoverSlot = useCallback(
    (col: ColumnMetrics, clientY: number): HoverSlot | null => {
      const slot = slotFromPointerY(col, clientY)
      if (!slot) return null
      const day = weekDays[col.dayIndex]
      const colIndex = dayIndices.indexOf(col.dayIndex)
      const timed = colIndex >= 0 ? eventsByDay[colIndex]?.timed ?? [] : []
      return {
        dayIndex: col.dayIndex,
        startMinutes: slot.startMinutes,
        endMinutes: slot.endMinutes,
        occupied: slotOccupied(slot.startMinutes, slot.endMinutes, timed),
        past: isPastSlot(day, slot.startMinutes, now),
      }
    },
    [dayIndices, eventsByDay, now, weekDays],
  )

  const clearHover = useCallback(() => {
    setHoverSlot(null)
    setHoveredDayIndex(null)
  }, [])

  const updateHoverFromPointer = useCallback(
    (clientX: number, clientY: number, target: EventTarget | null) => {
      if (isInteractiveEventTarget(target)) {
        clearHover()
        return
      }

      const columns = measureColumns()
      const col = findColumnAt(columns, clientX, clientY)
      if (!col) {
        clearHover()
        return
      }

      const slot = buildHoverSlot(col, clientY)
      if (!slot) {
        clearHover()
        return
      }

      setHoveredDayIndex(col.dayIndex)
      setHoverSlot(slot)
    },
    [buildHoverSlot, clearHover, measureColumns],
  )

  const computePreview = useCallback((col: ColumnMetrics, minutes: number, event: CalendarEvent) => {
    const span = calendarDaySpanMinutes(CALENDAR_DAY_START_HOUR, CALENDAR_DAY_END_HOUR)
    const durationMin = event.allDay
      ? 60
      : Math.max(15, (event.end.getTime() - event.start.getTime()) / 60_000)
    const heightPx = event.allDay ? 28 : (durationMin / span) * col.gridHeight
    const topPx = event.allDay
      ? col.gridTop - ALL_DAY_BAND_PX + 4
      : col.gridTop + ((minutes - CALENDAR_DAY_START_HOUR * 60) / span) * col.gridHeight
    return {
      previewLeft: col.left + 4,
      previewTop: topPx,
      previewWidth: col.width - 8,
      previewHeight: Math.max(heightPx, event.allDay ? 28 : 24),
    }
  }, [])

  const finishDrag = useCallback(
    (state: DragState, clientX: number, clientY: number) => {
      const moved =
        Math.hypot(clientX - state.originX, clientY - state.originY) >= CALENDAR_DRAG_THRESHOLD_PX

      if (!moved) {
        onEventClick?.(state.event)
        return
      }

      if (!state.active || !onEventMove) return

      const columns = measureColumns()
      const col = findColumnAt(columns, clientX)
      if (!col) return

      const minutes = minutesFromPointer(clientY, col, state.grabOffsetY)
      const targetDay = weekDays[col.dayIndex]

      if (state.event.allDay) {
        const { start, end } = moveAllDayEvent(state.event, targetDay)
        onEventMove?.({ event: state.event, newStart: start, newEnd: end })
        return
      }

      const newStart = minutesToDateOnDay(targetDay, minutes)
      const { start, end } = moveEventPreservingDuration(state.event, newStart)
      onEventMove?.({ event: state.event, newStart: start, newEnd: end })
    },
    [measureColumns, onEventClick, onEventMove, weekDays],
  )

  const handleTimedPointerDown = (
    e: ReactPointerEvent<HTMLButtonElement>,
    ev: CalendarEvent,
    dayIndex: number,
    segmentStart: Date,
  ) => {
    if (ev.allDay) return
    e.preventDefault()
    e.stopPropagation()
    clearHover()
    const rect = e.currentTarget.getBoundingClientRect()
    const columns = measureColumns()
    const col = columns.find((c) => c.dayIndex === dayIndex) ?? columns[0]
    const preview = computePreview(
      col,
      segmentStart.getHours() * 60 + segmentStart.getMinutes(),
      ev,
    )
    setDrag({
      event: ev,
      pointerId: e.pointerId,
      originX: e.clientX,
      originY: e.clientY,
      grabOffsetY: e.clientY - rect.top,
      eventHeight: rect.height,
      dayIndex,
      minutes: segmentStart.getHours() * 60 + segmentStart.getMinutes(),
      active: false,
      ...preview,
    })
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handleAllDayPointerDown = (
    e: ReactPointerEvent<HTMLButtonElement>,
    ev: CalendarEvent,
    dayIndex: number,
  ) => {
    e.preventDefault()
    e.stopPropagation()
    clearHover()
    const rect = e.currentTarget.getBoundingClientRect()
    const columns = measureColumns()
    const col = columns.find((c) => c.dayIndex === dayIndex) ?? columns[0]
    const preview = computePreview(col, 0, ev)
    setDrag({
      event: ev,
      pointerId: e.pointerId,
      originX: e.clientX,
      originY: e.clientY,
      grabOffsetY: e.clientY - rect.top,
      eventHeight: rect.height,
      dayIndex,
      minutes: 0,
      active: false,
      ...preview,
    })
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: ReactPointerEvent) => {
    if (!drag || e.pointerId !== drag.pointerId) return

    const moved =
      Math.hypot(e.clientX - drag.originX, e.clientY - drag.originY) >= CALENDAR_DRAG_THRESHOLD_PX
    if (!moved) return

    const columns = measureColumns()
    const col = findColumnAt(columns, e.clientX)
    if (!col) return

    const minutes = drag.event.allDay ? 0 : minutesFromPointer(e.clientY, col, drag.grabOffsetY)
    const preview = computePreview(col, minutes, drag.event)

    setHoveredDayIndex(col.dayIndex)

    setDrag((prev) =>
      prev
        ? {
            ...prev,
            active: true,
            dayIndex: col.dayIndex,
            minutes,
            ...preview,
          }
        : null,
    )
  }

  const handlePointerUp = (e: ReactPointerEvent) => {
    if (!drag || e.pointerId !== drag.pointerId) return
    finishDrag(drag, e.clientX, e.clientY)
    setDrag(null)
    clearHover()
  }

  const handleSurfacePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (drag?.active) return
    if (!onSlotClick) return
    updateHoverFromPointer(e.clientX, e.clientY, e.target)
  }

  const handleSurfacePointerLeave = () => {
    if (!drag?.active) clearHover()
  }

  const handleGridClick = (dayIndex: number, e: React.MouseEvent<HTMLDivElement>) => {
    if (!onSlotClick || drag?.active || isInteractiveEventTarget(e.target)) return
    const gridEl = timedGridRefs.current[dayIndices.indexOf(dayIndex)]
    if (!gridEl) return
    const rect = gridEl.getBoundingClientRect()
    const fraction = (e.clientY - rect.top) / rect.height
    const minutes = yFractionToMinutes(fraction)
    onSlotClick(weekDays[dayIndex], minutes)
  }

  const dropHoverSlot = useMemo((): HoverSlot | null => {
    if (!drag?.active || drag.event.allDay) return null
    const day = weekDays[drag.dayIndex]
    const durationMin = Math.max(
      CALENDAR_SNAP_MINUTES,
      (drag.event.end.getTime() - drag.event.start.getTime()) / 60_000,
    )
    const dayEndMinutes = (CALENDAR_DAY_END_HOUR + 1) * 60
    const endMinutes = Math.min(drag.minutes + durationMin, dayEndMinutes)
    return {
      dayIndex: drag.dayIndex,
      startMinutes: drag.minutes,
      endMinutes: Math.max(drag.minutes + CALENDAR_SNAP_MINUTES, endMinutes),
      occupied: false,
      past: isPastSlot(day, drag.minutes, now),
    }
  }, [drag, now, weekDays])

  const dragPreview = drag?.active
    ? {
        left: drag.previewLeft,
        top: drag.previewTop,
        width: drag.previewWidth,
        height: drag.previewHeight,
        styles: EVENT_COLOR_CLASS[drag.event.color],
        title: drag.event.title,
        time: drag.event.allDay
          ? null
          : formatTimeRange(
              minutesToDateOnDay(weekDays[drag.dayIndex], drag.minutes),
              minutesToDateOnDay(
                weekDays[drag.dayIndex],
                drag.minutes +
                  Math.max(
                    CALENDAR_SNAP_MINUTES,
                    (drag.event.end.getTime() - drag.event.start.getTime()) / 60_000,
                  ),
              ),
            ),
        dayLabel: new Intl.DateTimeFormat('fr-FR', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        })
          .format(weekDays[drag.dayIndex])
          .replace('.', ''),
      }
    : null

  const hoverAnnouncement = hoverSlot
    ? (() => {
        const day = weekDays[hoverSlot.dayIndex]
        const start = minutesToDateOnDay(day, hoverSlot.startMinutes)
        const end = minutesToDateOnDay(day, hoverSlot.endMinutes)
        const dayLabel = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric' }).format(day)
        return `${dayLabel}, ${formatTimeRange(start, end)}${hoverSlot.occupied ? ', créneau occupé' : ''}`
      })()
    : ''

  return (
    <div
      className="relative min-w-0 select-none"
      onPointerMove={drag ? handlePointerMove : undefined}
      onPointerUp={drag ? handlePointerUp : undefined}
      onPointerCancel={drag ? handlePointerUp : undefined}
    >
      <div aria-live="polite" className="sr-only">
        {hoverAnnouncement}
      </div>

      {/* Header row */}
      <div
        className={cn(
          'sticky top-0 z-30 grid border-b border-[#DADCE0] bg-white dark:border-border dark:bg-card',
          focusDayIndex != null ? 'grid-cols-[56px_1fr]' : 'grid-cols-[56px_repeat(7,minmax(0,1fr))]',
        )}
      >
        <div className="border-r border-[#DADCE0] dark:border-border" />
        {visibleDays.map((day, i) => {
          const dayIndex = dayIndices[i]
          const isToday = isSameDay(day, now)
          const isHovered = hoveredDayIndex === dayIndex && !drag?.active
          const isDropTarget = drag?.active && drag.dayIndex === dayIndex
          return (
            <div
              key={day.toISOString()}
              className={cn(
                'border-r border-[#DADCE0] py-2 text-center transition-colors duration-100 last:border-r-0 dark:border-border',
                isHovered && 'bg-[#E8F0FE]/80 dark:bg-primary/10',
                isDropTarget && 'bg-[#D2E3FC]/90 dark:bg-primary/15',
                isWeekend(day) && !isHovered && !isDropTarget && 'bg-[#FAFAFA]/80 dark:bg-muted/10',
              )}
            >
              <span
                className={cn(
                  'text-[11px] font-medium uppercase tracking-wide transition-colors',
                  isHovered || isDropTarget
                    ? 'text-[#1A73E8] dark:text-primary'
                    : 'text-[#70757A] dark:text-muted-foreground',
                )}
              >
                {new Intl.DateTimeFormat('fr-FR', { weekday: 'short' }).format(day).replace('.', '')}
              </span>
              <span
                className={cn(
                  'mt-0.5 inline-flex items-center justify-center rounded-full font-semibold tabular-nums transition-all duration-100',
                  isToday
                    ? 'size-7 text-base'
                    : 'size-9 text-xl font-normal',
                  isToday
                    ? isHovered || isDropTarget
                      ? 'bg-[var(--brand-orange)] text-white shadow-md ring-2 ring-[var(--brand-orange)]/25'
                      : 'bg-[var(--brand-orange)] text-white shadow-sm'
                    : isHovered || isDropTarget
                      ? 'bg-[#1A73E8] text-white shadow-sm dark:bg-primary dark:text-primary-foreground'
                      : 'text-[#3C4043] dark:text-foreground',
                )}
              >
                {day.getDate()}
              </span>
            </div>
          )
        })}
      </div>

      {/* Scrollable time grid */}
      <div
        ref={gridSurfaceRef}
        className="max-h-[calc(100vh-280px)] overflow-y-auto overflow-x-auto"
        onPointerMove={handleSurfacePointerMove}
        onPointerLeave={handleSurfacePointerLeave}
      >
        <div
          className={cn(
            'grid',
            focusDayIndex != null ? 'grid-cols-[56px_1fr]' : 'grid-cols-[56px_repeat(7,minmax(100px,1fr))]',
          )}
        >
          {/* Time labels */}
          <div className="relative border-r border-[#DADCE0] bg-white dark:border-border dark:bg-card">
            {hours.map((hour, i) => (
              <div
                key={hour}
                className="relative border-b border-[#DADCE0]/60 dark:border-border/50"
                style={{ height: CALENDAR_HOUR_HEIGHT_PX }}
              >
                {i > 0 ? (
                  <span className="absolute -top-2.5 right-2 text-[11px] font-normal text-[#70757A] dark:text-muted-foreground">
                    {formatHourLabel(hour)}
                  </span>
                ) : null}
                <span
                  className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dotted border-[#E8EAED]/80 dark:border-border/40"
                  aria-hidden
                />
              </div>
            ))}
            {nowLine != null ? (
              <div
                className="pointer-events-none absolute right-0 z-20 flex w-full translate-y-[-50%] items-center justify-end pr-1"
                style={{ top: `${nowLine}%` }}
              >
                <span className="rounded bg-[#EA4335] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white shadow-sm">
                  {formatTime(now)}
                </span>
              </div>
            ) : null}
          </div>

          {eventsByDay.map((daySlice, colIndex) => {
            const day = visibleDays[colIndex]
            const dayIndex = dayIndices[colIndex]
            const hasAllDay = daySlice.allDay.length > 0
            const totalHeight = gridHeight + (hasAllDay ? ALL_DAY_BAND_PX : 0)
            const isHoveredCol = hoveredDayIndex === dayIndex && !drag?.active
            const isDropCol = drag?.active && drag.dayIndex === dayIndex
            const showCreatePreview =
              hoverSlot?.dayIndex === dayIndex && !drag?.active && onSlotClick
            const showDropPreview = dropHoverSlot?.dayIndex === dayIndex

            return (
              <div
                key={day.toISOString()}
                ref={(el) => {
                  columnRefs.current[colIndex] = el
                }}
                className={cn(
                  'relative border-r border-[#DADCE0] last:border-r-0 dark:border-border',
                  'transition-colors duration-100',
                  isTodayCol(day, now) && !isHoveredCol && !isDropCol && 'bg-[#FAFCFF]/60 dark:bg-primary/[0.03]',
                  isWeekend(day) && !isHoveredCol && !isDropCol && 'bg-[#FAFAFA]/50 dark:bg-muted/[0.04]',
                  isHoveredCol && 'bg-[#E8F0FE]/35 dark:bg-primary/[0.06]',
                  isDropCol && 'bg-[#D2E3FC]/45 dark:bg-primary/10',
                  !isHoveredCol && !isDropCol && !isTodayCol(day, now) && !isWeekend(day) && 'bg-white dark:bg-card',
                )}
                style={{ height: totalHeight }}
              >
                {hasAllDay ? (
                  <div
                    className="absolute left-0 right-0 top-0 z-[6] flex flex-col gap-0.5 overflow-hidden border-b border-[#DADCE0] bg-[#FAFBFC] p-1 dark:border-border dark:bg-muted/20"
                    style={{ height: ALL_DAY_BAND_PX }}
                  >
                    {daySlice.allDay.map(({ ev }) => {
                      const styles = EVENT_COLOR_CLASS[ev.color]
                      const isGhost = drag?.active && drag.event.id === ev.id
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          data-calendar-event
                          onPointerDown={(e) => handleAllDayPointerDown(e, ev, dayIndex)}
                          className={cn(
                            'min-h-[24px] truncate rounded border-l-[3px] px-2 py-0.5 text-left text-[11px] font-medium shadow-sm',
                            'cursor-grab active:cursor-grabbing touch-none',
                            'hover:brightness-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A73E8]/40',
                            styles.card,
                            styles.stripe,
                            styles.title,
                            isGhost && 'opacity-30',
                          )}
                        >
                          {ev.title}
                        </button>
                      )
                    })}
                  </div>
                ) : null}

                <div
                  ref={(el) => {
                    timedGridRefs.current[colIndex] = el
                  }}
                  data-calendar-slot-grid
                  className={cn(
                    'absolute left-0 right-0 bottom-0',
                    onSlotClick && !drag?.active && 'cursor-cell',
                  )}
                  style={{ top: hasAllDay ? ALL_DAY_BAND_PX : 0, height: gridHeight }}
                  onClick={(e) => handleGridClick(dayIndex, e)}
                >
                  {hours.map((hour) => (
                    <div
                      key={hour}
                      className="relative border-b border-[#DADCE0]/60 dark:border-border/50"
                      style={{ height: CALENDAR_HOUR_HEIGHT_PX }}
                    >
                      <span
                        className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dotted border-[#E8EAED]/70 dark:border-border/35"
                        aria-hidden
                      />
                    </div>
                  ))}

                  {showCreatePreview && hoverSlot ? (
                    <SlotPreview day={day} slot={hoverSlot} variant="create" />
                  ) : null}

                  {showDropPreview && dropHoverSlot ? (
                    <SlotPreview day={day} slot={dropHoverSlot} variant="drop" />
                  ) : null}

                  {nowLine != null && isSameDay(day, now) ? (
                    <div
                      className="pointer-events-none absolute left-0 right-0 z-10 border-t-2 border-[#EA4335]"
                      style={{ top: `${nowLine}%` }}
                    >
                      <span className="absolute -left-1.5 top-0 size-3 -translate-y-1/2 rounded-full bg-[#EA4335]" />
                    </div>
                  ) : null}

                  {daySlice.timed.map(({ ev, start, end, column, columnCount }) => {
                    const isGhost = drag?.active && drag.event.id === ev.id

                    return (
                      <CalendarTimedEvent
                        key={`${ev.id}-${day.toISOString()}`}
                        ev={ev}
                        start={start}
                        end={end}
                        column={column}
                        columnCount={columnCount}
                        isGhost={isGhost}
                        onPointerDown={(e) => handleTimedPointerDown(e, ev, dayIndex, start)}
                      />
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Drag preview (fixed position) */}
      {dragPreview ? (
        <div
          className="pointer-events-none fixed z-50 overflow-hidden rounded-md border-l-[3px] shadow-xl ring-2 ring-[#1A73E8]/50"
          style={{
            left: dragPreview.left,
            top: dragPreview.top,
            width: dragPreview.width,
            height: dragPreview.height,
          }}
        >
          <div className={cn('h-full rounded-md px-2 py-1', dragPreview.styles.card, dragPreview.styles.stripe)}>
            <p className={cn('truncate text-[11px] font-semibold', dragPreview.styles.title)}>
              {dragPreview.title}
            </p>
            {dragPreview.time ? (
              <p className="truncate text-[10px] font-medium text-[#1A73E8]">{dragPreview.time}</p>
            ) : null}
            <p className="truncate text-[10px] text-[#70757A]">{dragPreview.dayLabel}</p>
          </div>
        </div>
      ) : null}

      {/* Floating time chip near cursor column */}
      {hoverSlot && !drag?.active && onSlotClick ? (
        <HoverTimeChip weekDays={weekDays} hoverSlot={hoverSlot} measureColumns={measureColumns} />
      ) : null}
    </div>
  )
}

function isTodayCol(day: Date, now: Date): boolean {
  return isSameDay(day, now)
}

type HoverTimeChipProps = {
  weekDays: Date[]
  hoverSlot: HoverSlot
  measureColumns: () => ColumnMetrics[]
}

function HoverTimeChip({ weekDays, hoverSlot, measureColumns }: HoverTimeChipProps) {
  const day = weekDays[hoverSlot.dayIndex]
  const start = minutesToDateOnDay(day, hoverSlot.startMinutes)
  const end = minutesToDateOnDay(day, hoverSlot.endMinutes)
  const columns = measureColumns()
  const col = columns.find((c) => c.dayIndex === hoverSlot.dayIndex)
  if (!col) return null

  const topPx = col.gridTop + eventTopPx(start) + eventHeightPx(start, end) / 2
  const flipChip = col.left < 80

  return (
    <div
      className="pointer-events-none fixed z-40 rounded-md bg-[#1A73E8] px-2 py-1 text-[10px] font-semibold tabular-nums text-white shadow-lg dark:bg-primary"
      style={{
        left: flipChip ? col.left + 8 : col.left - 8,
        top: topPx,
        transform: flipChip ? 'translateY(-50%)' : 'translate(-100%, -50%)',
      }}
    >
      {formatTimeRange(start, end)}
    </div>
  )
}
