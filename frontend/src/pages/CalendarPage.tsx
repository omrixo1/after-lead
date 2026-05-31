import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, Loader2 } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'

import { CalendarEventDialog } from '@/components/calendar/calendar-event-dialog'
import {
  CalendarToolbar,
  calendarFocusDayIndex,
  type CalendarEventTypeFilter,
  type CalendarViewMode,
} from '@/components/calendar/calendar-toolbar'
import {
  WeekCalendarGrid,
  type CalendarEventMovePayload,
} from '@/components/calendar/week-calendar-grid'
import { useAuth } from '@/auth/auth-context'
import { academyCard } from '@/lib/academy-ui'
import { listCalendarEvents, updateCalendarEvent, type CalendarEventRecord } from '@/lib/calendar-api'
import { dateInputValue, recordToCalendarEvent } from '@/lib/calendar-event-form'
import type { CalendarEvent, EventColor } from '@/lib/calendar-types'
import {
  addDays,
  isSameDay,
  minutesToDateOnDay,
  startOfDay,
  weekDaysMonday,
} from '@/lib/calendar-utils'
import { cn } from '@/lib/utils'

function weekRangeIso(weekStart: Date) {
  const from = startOfDay(weekStart)
  const to = addDays(from, 7)
  return { from: from.toISOString(), to: to.toISOString() }
}

export function CalendarPage() {
  const { token } = useAuth()
  const queryClient = useQueryClient()
  const [viewDate, setViewDate] = useState(() => startOfDay(new Date()))
  const [search, setSearch] = useState('')
  const [viewMode, setViewMode] = useState<CalendarViewMode>('week')
  const [typeFilter, setTypeFilter] = useState<CalendarEventTypeFilter>('all')
  const [colorFilters, setColorFilters] = useState<Set<EventColor>>(() => new Set())
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingRecord, setEditingRecord] = useState<CalendarEventRecord | null>(null)
  const [dialogDefaultDate, setDialogDefaultDate] = useState<Date | undefined>()

  const now = useMemo(() => new Date(), [])
  const weekDays = useMemo(() => weekDaysMonday(viewDate), [viewDate])
  const range = useMemo(() => weekRangeIso(weekDays[0]), [weekDays])
  const focusDayIndex = calendarFocusDayIndex(viewDate, weekDays, viewMode)

  const eventsQuery = useQuery({
    queryKey: ['calendar-events', range.from, range.to],
    queryFn: () =>
      listCalendarEvents(token!, {
        from: range.from,
        to: range.to,
        archived: false,
      }),
    enabled: !!token,
    staleTime: 30_000,
  })

  const allEvents = useMemo(
    () => (eventsQuery.data ?? []).map(recordToCalendarEvent),
    [eventsQuery.data],
  )

  const filteredEvents = useMemo(() => {
    let list = allEvents
    const q = search.trim().toLowerCase()
    if (q) {
      list = list.filter(
        (ev) =>
          ev.title.toLowerCase().includes(q) ||
          (ev.notes?.toLowerCase().includes(q) ?? false),
      )
    }
    if (typeFilter === 'timed') list = list.filter((ev) => !ev.allDay)
    if (typeFilter === 'allDay') list = list.filter((ev) => ev.allDay)
    if (colorFilters.size > 0) list = list.filter((ev) => colorFilters.has(ev.color))
    return list
  }, [allEvents, search, typeFilter, colorFilters])

  const activeFilterCount = useMemo(() => {
    let n = 0
    if (typeFilter !== 'all') n += 1
    if (colorFilters.size > 0) n += 1
    return n
  }, [typeFilter, colorFilters])

  const recordsById = useMemo(() => {
    const map = new Map<string, CalendarEventRecord>()
    for (const r of eventsQuery.data ?? []) map.set(r.id, r)
    return map
  }, [eventsQuery.data])

  const handleViewDateChange = useCallback((date: Date) => {
    setViewDate(startOfDay(date))
  }, [])

  const handleViewModeChange = useCallback((mode: CalendarViewMode) => {
    setViewMode(mode)
  }, [])

  const clearFilters = useCallback(() => {
    setSearch('')
    setTypeFilter('all')
    setColorFilters(new Set())
  }, [])

  const openCreate = () => {
    setEditingRecord(null)
    const anchor =
      viewMode === 'day'
        ? viewDate
        : weekDays[focusDayIndex ?? weekDays.findIndex((d) => isSameDay(d, new Date()))] ?? viewDate
    setDialogDefaultDate(anchor)
    setDialogOpen(true)
  }

  const openEdit = (ev: CalendarEvent) => {
    const record = recordsById.get(ev.id)
    if (!record) return
    setEditingRecord(record)
    setDialogDefaultDate(undefined)
    setDialogOpen(true)
  }

  const invalidateEvents = () => {
    void queryClient.invalidateQueries({ queryKey: ['calendar-events'] })
  }

  const moveMutation = useMutation({
    mutationFn: async ({ event, newStart, newEnd }: CalendarEventMovePayload) => {
      if (!token) throw new Error('Non authentifié')
      if (event.allDay) {
        return updateCalendarEvent(token, event.id, {
          allDay: true,
          startDate: dateInputValue(newStart),
          endDate: dateInputValue(newEnd),
        })
      }
      return updateCalendarEvent(token, event.id, {
        allDay: false,
        startAt: newStart.toISOString(),
        endAt: newEnd.toISOString(),
      })
    },
    onMutate: async (payload) => {
      await queryClient.cancelQueries({ queryKey: ['calendar-events', range.from, range.to] })
      const previous = queryClient.getQueryData<CalendarEventRecord[]>([
        'calendar-events',
        range.from,
        range.to,
      ])
      queryClient.setQueryData<CalendarEventRecord[]>(
        ['calendar-events', range.from, range.to],
        (old) =>
          (old ?? []).map((r) =>
            r.id === payload.event.id
              ? {
                  ...r,
                  startAt: payload.newStart.toISOString(),
                  endAt: payload.newEnd.toISOString(),
                }
              : r,
          ),
      )
      return { previous }
    },
    onError: (_err, _payload, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['calendar-events', range.from, range.to], context.previous)
      }
    },
    onSettled: invalidateEvents,
  })

  const handleEventMove = (payload: CalendarEventMovePayload) => {
    if (!token) return
    moveMutation.mutate(payload)
  }

  const openCreateAtSlot = (day: Date, startMinutes: number) => {
    setEditingRecord(null)
    setDialogDefaultDate(minutesToDateOnDay(day, startMinutes))
    setDialogOpen(true)
  }

  const gridProps = {
    weekDays,
    events: filteredEvents,
    now,
    onEventClick: openEdit,
    onEventMove: handleEventMove,
    onSlotClick: openCreateAtSlot,
  }

  return (
    <div className="mx-auto w-full min-w-0 space-y-5 sm:space-y-6">
      <article className={cn(academyCard, 'overflow-hidden p-0')}>
        <CalendarToolbar
          viewDate={viewDate}
          weekDays={weekDays}
          viewMode={viewMode}
          search={search}
          colorFilters={colorFilters}
          typeFilter={typeFilter}
          activeFilterCount={activeFilterCount}
          filteredCount={filteredEvents.length}
          totalCount={allEvents.length}
          tokenReady={!!token}
          onViewDateChange={handleViewDateChange}
          onViewModeChange={handleViewModeChange}
          onSearchChange={setSearch}
          onColorFiltersChange={setColorFilters}
          onTypeFilterChange={setTypeFilter}
          onClearFilters={clearFilters}
          onCreate={openCreate}
        />

        {eventsQuery.isPending ? (
          <div className="flex justify-center py-20">
            <Loader2 className="size-8 animate-spin text-muted-foreground" aria-hidden />
          </div>
        ) : eventsQuery.isError ? (
          <p className="px-5 py-10 text-center text-sm text-destructive" role="alert">
            Impossible de charger les événements.
          </p>
        ) : (
          <>
            {viewMode === 'day' ? (
              <div className="flex gap-1 overflow-x-auto border-b border-[#E8EAED] px-3 py-2 md:hidden dark:border-border">
                {weekDays.map((day) => {
                  const active = isSameDay(day, viewDate)
                  return (
                    <button
                      key={day.toISOString()}
                      type="button"
                      onClick={() => handleViewDateChange(day)}
                      className={cn(
                        'shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium',
                        active
                          ? 'bg-[var(--brand-orange)] text-white'
                          : 'text-[#525866] hover:bg-[#F5F5F5]',
                      )}
                    >
                      {new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric' }).format(day)}
                    </button>
                  )
                })}
              </div>
            ) : null}

            <div className="hidden md:block">
              <WeekCalendarGrid
                {...gridProps}
                focusDayIndex={viewMode === 'day' ? focusDayIndex : null}
              />
            </div>

            <div className="md:hidden">
              {viewMode === 'day' ? (
                <WeekCalendarGrid {...gridProps} focusDayIndex={focusDayIndex} />
              ) : (
                <div className="overflow-x-auto">
                  <div className="min-w-[700px]">
                    <WeekCalendarGrid {...gridProps} />
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </article>

      <p className="flex items-center gap-2 text-xs text-[#868C98] dark:text-muted-foreground">
        <CalendarDays className="size-3.5 shrink-0" aria-hidden />
        Survolez un créneau pour voir l&apos;horaire, cliquez pour créer — glissez un événement pour le déplacer.
      </p>

      <CalendarEventDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        token={token}
        editing={editingRecord}
        defaultDate={dialogDefaultDate}
        onSaved={invalidateEvents}
      />
    </div>
  )
}
