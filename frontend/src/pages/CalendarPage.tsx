import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  Search,
} from 'lucide-react'
import { useMemo, useState } from 'react'

import { CalendarEventDialog } from '@/components/calendar/calendar-event-dialog'
import { WeekCalendarGrid } from '@/components/calendar/week-calendar-grid'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { academyCard, academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { listCalendarEvents, type CalendarEventRecord } from '@/lib/calendar-api'
import { recordToCalendarEvent } from '@/lib/calendar-event-form'
import type { CalendarEvent } from '@/lib/calendar-types'
import {
  addDays,
  formatDayNumber,
  formatMonthRange,
  formatMonthShortUpper,
  formatMonthYear,
  isSameDay,
  startOfDay,
  weekDaysMonday,
} from '@/lib/calendar-utils'
import { cn } from '@/lib/utils'

type ViewMode = 'week' | 'day'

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
  const [viewMode, setViewMode] = useState<ViewMode>('week')
  const [mobileDayIndex, setMobileDayIndex] = useState(0)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingRecord, setEditingRecord] = useState<CalendarEventRecord | null>(null)
  const [dialogDefaultDate, setDialogDefaultDate] = useState<Date | undefined>()

  const now = useMemo(() => new Date(), [])
  const weekDays = useMemo(() => weekDaysMonday(viewDate), [viewDate])
  const range = useMemo(() => weekRangeIso(weekDays[0]), [weekDays])

  const displayDay = useMemo(() => {
    const today = startOfDay(new Date())
    return weekDays.find((d) => isSameDay(d, today)) ?? weekDays[0]
  }, [weekDays])

  const monthLabel = formatMonthYear(weekDays[3])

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
    const q = search.trim().toLowerCase()
    if (!q) return allEvents
    return allEvents.filter(
      (ev) =>
        ev.title.toLowerCase().includes(q) ||
        (ev.notes?.toLowerCase().includes(q) ?? false),
    )
  }, [allEvents, search])

  const recordsById = useMemo(() => {
    const map = new Map<string, CalendarEventRecord>()
    for (const r of eventsQuery.data ?? []) map.set(r.id, r)
    return map
  }, [eventsQuery.data])

  const goToday = () => {
    const today = startOfDay(new Date())
    setViewDate(today)
    const week = weekDaysMonday(today)
    const idx = week.findIndex((d) => isSameDay(d, today))
    setMobileDayIndex(idx >= 0 ? idx : 0)
  }

  const shiftWeek = (delta: number) => {
    setViewDate((d) => addDays(d, delta * 7))
  }

  const openCreate = () => {
    setEditingRecord(null)
    setDialogDefaultDate(weekDays[mobileDayIndex] ?? viewDate)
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

  return (
    <div className="mx-auto w-full min-w-0 space-y-5 sm:space-y-6">
      <article className={cn(academyCard, 'overflow-hidden p-0')}>
        <div className="flex flex-col gap-4 border-b border-[#E8EAED] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5 dark:border-border">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-14 shrink-0 flex-col items-center justify-center rounded-xl border border-[#E8EAED] bg-white shadow-sm dark:border-border dark:bg-card">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#868C98]">
                {formatMonthShortUpper(displayDay)}
              </span>
              <span className="text-2xl font-bold leading-none text-[#121212] dark:text-foreground">
                {formatDayNumber(displayDay)}
              </span>
            </div>
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold text-[#121212] dark:text-foreground">
                {monthLabel}
              </p>
              <p className="truncate text-sm text-[#6B7280] dark:text-muted-foreground">
                {formatMonthRange(weekDays)}
              </p>
            </div>
          </div>

          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
            <div className="relative w-full sm:max-w-[220px] lg:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#868C98]"
                aria-hidden
              />
              <input
                type="search"
                placeholder="Rechercher…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={cn(
                  'h-9 w-full rounded-xl border border-[#E8EAED] bg-white pl-9 pr-14 text-sm shadow-sm outline-none',
                  'placeholder:text-[#868C98] focus:border-[#1F2937]/30 focus:ring-2 focus:ring-[#1F2937]/10',
                  'dark:border-border dark:bg-card dark:focus:border-primary/40',
                )}
              />
              <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-[#E8EAED] bg-[#F5F6F8] px-1.5 py-0.5 font-mono text-[10px] text-[#868C98] sm:inline dark:border-border dark:bg-muted">
                ⌘K
              </kbd>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={() => shiftWeek(-1)}
                aria-label="Semaine précédente"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={goToday}>
                Aujourd&apos;hui
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                onClick={() => shiftWeek(1)}
                aria-label="Semaine suivante"
              >
                <ChevronRight className="size-4" />
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" size="sm" className="gap-1">
                    {viewMode === 'week' ? 'Vue semaine' : 'Vue jour'}
                    <ChevronDown className="size-3.5 opacity-70" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => setViewMode('week')}>Vue semaine</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setViewMode('day')}>Vue jour</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                type="button"
                className={cn('gap-1.5 px-3', academyPrimarySolidButtonClass)}
                size="sm"
                onClick={openCreate}
                disabled={!token}
              >
                <Plus className="size-4" />
                <span className="hidden sm:inline">Ajouter un événement</span>
                <span className="sm:hidden">Ajouter</span>
              </Button>
            </div>
          </div>
        </div>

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
                {weekDays.map((day, i) => {
                  const active = i === mobileDayIndex
                  return (
                    <button
                      key={day.toISOString()}
                      type="button"
                      onClick={() => setMobileDayIndex(i)}
                      className={cn(
                        'shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium',
                        active
                          ? 'bg-[#121212] text-white dark:bg-primary'
                          : 'text-[#525866] hover:bg-[#F5F5F5]',
                      )}
                    >
                      {new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric' }).format(
                        day,
                      )}
                    </button>
                  )
                })}
              </div>
            ) : null}

            <div className="hidden md:block">
              <WeekCalendarGrid
                weekDays={weekDays}
                events={filteredEvents}
                now={now}
                onEventClick={openEdit}
              />
            </div>

            <div className="md:hidden">
              {viewMode === 'day' ? (
                <WeekCalendarGrid
                  weekDays={weekDays}
                  events={filteredEvents}
                  now={now}
                  focusDayIndex={mobileDayIndex}
                  onEventClick={openEdit}
                />
              ) : (
                <div className="overflow-x-auto">
                  <div className="min-w-[700px]">
                    <WeekCalendarGrid
                      weekDays={weekDays}
                      events={filteredEvents}
                      now={now}
                      onEventClick={openEdit}
                    />
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </article>

      <p className="flex items-center gap-2 text-xs text-[#868C98] dark:text-muted-foreground">
        <CalendarDays className="size-3.5" aria-hidden />
        Événements enregistrés pour votre organisation — cliquez sur un événement pour le modifier.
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
