import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatedTabs, SkeletonBar, toast } from '@afterlead/ui'
import { ChevronLeft, ChevronRight, Filter, Search } from 'lucide-react'
import { dateFormatter } from '@afterlead/shared'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { CalendarCollectionsPanel } from '@/components/calendar/CalendarCollectionsPanel'
import { CalendarAllDayChip, CalendarEventBlock } from '@/components/calendar/CalendarEventBlock'
import { CalendarEventModal, type EventDraft } from '@/components/calendar/CalendarEventModal'
import { getCalendarCollectionsAdapter } from '@/lib/calendar-collections-adapter'
import { CALENDAR_COLLECTIONS_ENABLED } from '@/lib/calendar-collections-features'
import {
  CalendarQuickCreate,
  type QuickCreateGhostBounds,
  type QuickCreateState,
} from '@/components/calendar/CalendarQuickCreate'
import { CalendarPopover } from '@/components/calendar/CalendarPopover'
import '@/components/calendar/calendar.css'
import '@/components/calendar/event-modal.css'
import { toneBarClass } from '@/components/calendar/calendar-tones'
import { useShellLayoutMode } from '@/components/layout/use-breakpoint'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import {
  ALL_CALENDAR_SOURCES,
  createCalendarEvent,
  deleteCalendarEvent,
  fetchCalendarRange,
  fetchCalendarReminders,
  restoreCalendarEvent,
  updateCalendarEvent,
  type CalendarEventDto,
  type CalendarSource,
  type CalendarTone,
} from '@/lib/calendar-api'
import {
  CALENDAR_TZ,
  GRID_END_H,
  GRID_ROW_PX,
  GRID_START_H,
  SLOT_MIN,
  addTunisDays,
  daysInTunisMonth,
  formatRangeLabel,
  formatTimeHm,
  isoWeekNumber,
  minutesFromGridStart,
  startOfTunisDay,
  startOfTunisMonth,
  startOfTunisWeek,
  tunisDateKey,
  tunisParts,
} from '@/lib/calendar-time'
import { weekdayKey } from '@/lib/confirmation-schedule'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { useStoreScope } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'

type View = 'day' | 'week' | 'month' | 'list'

const SOURCE_LABEL: Record<CalendarSource, MessageKey> = {
  callbacks: 'calendar.source.callbacks',
  deliveries: 'calendar.source.deliveries',
  pickups: 'calendar.source.pickups',
  handouts: 'calendar.source.handouts',
  purchases: 'calendar.source.purchases',
  expenses: 'calendar.source.expenses',
  closed: 'calendar.source.closed',
  personal: 'calendar.source.personal',
  team: 'calendar.source.team',
}

const SOURCE_TONE: Record<CalendarSource, CalendarTone> = {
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

function sourceChkClass(s: CalendarSource): string {
  return toneBarClass(SOURCE_TONE[s])
}

function readSources(): CalendarSource[] {
  try {
    const raw = localStorage.getItem('calendarSources')
    if (!raw) return [...ALL_CALENDAR_SOURCES]
    const parsed = JSON.parse(raw) as CalendarSource[]
    if (!parsed.length) return []
    return parsed.filter((s) => ALL_CALENDAR_SOURCES.includes(s))
  } catch {
    return [...ALL_CALENDAR_SOURCES]
  }
}

function eventRawId(id: string) {
  return id.startsWith('ev:') ? id.slice(3).split(':')[0]! : id
}

function isClosedDay(d: Date, workDays?: string[]): boolean {
  if (!workDays?.length) return false
  return !workDays.includes(weekdayKey(d, CALENDAR_TZ))
}

function overlapColumns(events: CalendarEventDto[]): Map<string, 0 | 1> {
  const sorted = [...events].sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())
  const out = new Map<string, 0 | 1>()
  const active: { id: string; end: number; col: 0 | 1 }[] = []

  for (const e of sorted) {
    const start = minutesFromGridStart(new Date(e.start))
    const endMin = e.end
      ? minutesFromGridStart(new Date(e.end))
      : start + (e.kind === 'task' ? 30 : 60)
    const ongoing = active.filter((a) => a.end > start)
    const used = new Set(ongoing.map((a) => a.col))
    let col: 0 | 1 = 0
    if (used.has(0) && !used.has(1)) col = 1
    out.set(e.id, col)
    active.length = 0
    active.push(...ongoing, { id: e.id, end: endMin, col })
  }
  return out
}

function CalCheckSvg() {
  return (
    <svg viewBox="0 0 10 10" aria-hidden>
      <path
        d="M2 5.2 4.2 7.3 8 2.8"
        fill="none"
        stroke="#fff"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function CalendarPage() {
  const { t, locale } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const { boutiqueId } = useStoreScope()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const layout = useShellLayoutMode()
  const phone = layout === 'phone'
  const dateLocale = locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-TN'

  const [cursor, setCursor] = useState(() => new Date())
  const [view, setView] = useState<View>(phone ? 'day' : 'week')
  const [sources, setSources] = useState<CalendarSource[]>(readSources)
  const [search, setSearch] = useState('')
  const [sheetOpen, setSheetOpen] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [modalStart, setModalStart] = useState<string | undefined>()
  const [modalEnd, setModalEnd] = useState<string | undefined>()
  const [modalExpanded, setModalExpanded] = useState(false)
  const [editing, setEditing] = useState<CalendarEventDto | null>(null)
  const [popover, setPopover] = useState<{ event: CalendarEventDto; x: number; y: number } | null>(null)
  const [quick, setQuick] = useState<QuickCreateState | null>(null)
  const [modalSeedTitle, setModalSeedTitle] = useState<string | undefined>()
  const gridRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLDivElement>(null)

  const fetchSources = sources.length ? sources : ALL_CALENDAR_SOURCES

  useEffect(() => {
    if (phone && (view === 'week' || view === 'month')) setView('day')
  }, [phone, view])

  const range = useMemo(() => {
    if (view === 'day') {
      const from = startOfTunisDay(cursor)
      return { from, to: addTunisDays(from, 1) }
    }
    if (view === 'week' || view === 'list') {
      const from = startOfTunisWeek(cursor)
      return { from, to: addTunisDays(from, 7) }
    }
    const from = startOfTunisMonth(cursor)
    const days = daysInTunisMonth(cursor)
    return { from, to: addTunisDays(from, days) }
  }, [cursor, view])

  const qKey = scope
    ? queryKeys.calendar.range(scope, {
        from: range.from.toISOString(),
        to: range.to.toISOString(),
        sources: fetchSources.join(','),
        boutiqueId: boutiqueId ?? null,
      })
    : (['calendar', 'idle'] as const)

  const q = useQuery({
    queryKey: qKey,
    enabled: Boolean(token && scope),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    queryFn: () =>
      fetchCalendarRange(token!, {
        from: range.from.toISOString(),
        to: range.to.toISOString(),
        sources: fetchSources,
        boutiqueId,
      }),
  })

  useEffect(() => {
    if (!token || !scope || !q.data) return
    const span = range.to.getTime() - range.from.getTime()
    for (const dir of [-1, 1] as const) {
      const from = new Date(range.from.getTime() + dir * span)
      const to = new Date(range.to.getTime() + dir * span)
      void qc.prefetchQuery({
        queryKey: queryKeys.calendar.range(scope, {
          from: from.toISOString(),
          to: to.toISOString(),
          sources: fetchSources.join(','),
          boutiqueId: boutiqueId ?? null,
        }),
        queryFn: () =>
          fetchCalendarRange(token, {
            from: from.toISOString(),
            to: to.toISOString(),
            sources: fetchSources,
            boutiqueId,
          }),
        staleTime: 60_000,
      })
    }
  }, [token, scope, q.data, range, fetchSources, boutiqueId, qc])

  useEffect(() => {
    if (!token) return
    const tick = () => {
      void fetchCalendarReminders(token)
        .then((res) => {
          for (const item of res.items) {
            toast.info(item.title, {
              durationMs: 8000,
              action:
                item.kind === 'callback' && item.href?.id
                  ? {
                      label: t('calendar.call'),
                      onClick: () => navigate(`/app/orders/confirmation?orderId=${item.href!.id}`),
                    }
                  : undefined,
            })
          }
        })
        .catch(() => undefined)
    }
    tick()
    const id = window.setInterval(tick, 60_000)
    return () => window.clearInterval(id)
  }, [token, navigate, t])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')) return
      const k = e.key.toLowerCase()
      if (k === 't') setCursor(new Date())
      else if (k === 'j' || k === 'arrowleft')
        setCursor((c) => addTunisDays(c, view === 'month' ? -30 : view === 'day' ? -1 : -7))
      else if (k === 'k' || k === 'arrowright')
        setCursor((c) => addTunisDays(c, view === 'month' ? 30 : view === 'day' ? 1 : 7))
      else if (k === 'd' && !phone) setView('day')
      else if (k === 'w' && !phone) setView('week')
      else if (k === 'm' && !phone) setView('month')
      else if (k === 'l') setView('list')
      else if (k === 'n') {
        setEditing(null)
        setModalStart(new Date().toISOString())
        setModalOpen(true)
      } else if (k === 'escape') setPopover(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, phone])

  useEffect(() => {
    if (!gridRef.current || (view !== 'week' && view !== 'day')) return
    const now = minutesFromGridStart(new Date())
    if (now < 0) return
    const slotPx = GRID_ROW_PX / 2
    gridRef.current.scrollTop = Math.max(0, (now / SLOT_MIN) * slotPx - 80)
  }, [view, range.from])

  useEffect(() => {
    if (!popover) return
    const onDoc = (e: MouseEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('.cal-pop')) return
      setPopover(null)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [popover])

  const rawEvents = q.data?.events ?? []

  const eventDays = useMemo(
    () => new Set(rawEvents.map((e) => tunisDateKey(new Date(e.start)))),
    [rawEvents],
  )
  const events = useMemo(() => {
    let list =
      sources.length === 0
        ? []
        : sources.length === ALL_CALENDAR_SOURCES.length
          ? rawEvents
          : rawEvents.filter((e) => sources.includes(e.source))
    const s = search.trim().toLowerCase()
    if (s) list = list.filter((e) => e.title.toLowerCase().includes(s))
    return list
  }, [rawEvents, sources, search])

  const saveMut = useMutation({
    mutationFn: async (draft: EventDraft) => {
      if (!token) throw new Error('auth')
      const recurrenceFreq =
        draft.recurrenceFreq === 'weekdays' ? 'weekly' : draft.recurrenceFreq
      const body = {
        title: draft.title,
        description: draft.description || null,
        startAt: new Date(draft.startAt).toISOString(),
        endAt: draft.kind === 'task' ? null : new Date(draft.endAt).toISOString(),
        allDay: draft.allDay,
        calendar: draft.calendar,
        recurrenceFreq,
        reminderMinutes: draft.reminderMinutes,
        colour: draft.colour,
        kind: draft.kind,
        location: draft.location || null,
        visibility: draft.visibility,
        attendeeMembershipIds: draft.attendeeMembershipIds,
        boutiqueId: draft.boutiqueId,
        taskDone: draft.taskDone,
      }
      if (editing?.href?.kind === 'event') {
        const updated = await updateCalendarEvent(token, eventRawId(editing.href.id || editing.id), body)
        if (CALENDAR_COLLECTIONS_ENABLED && draft.collectionId) {
          getCalendarCollectionsAdapter(token).bindEvent(
            eventRawId(updated.href?.id || updated.id),
            draft.collectionId,
          )
        }
        return updated
      }
      const created = await createCalendarEvent(token, body)
      if (CALENDAR_COLLECTIONS_ENABLED && draft.collectionId) {
        getCalendarCollectionsAdapter(token).bindEvent(
          eventRawId(created.href?.id || created.id),
          draft.collectionId,
        )
      }
      return created
    },
    onMutate: async (draft) => {
      await qc.cancelQueries({ queryKey: qKey })
      const prev = qc.getQueryData<typeof q.data>(qKey)
      const optimisticId = `optimistic:${Date.now()}`
      const optimistic: CalendarEventDto = {
        id: optimisticId,
        source: draft.calendar === 'team' ? 'team' : 'personal',
        tone: draft.colour,
        colour: draft.colour,
        title: draft.title || t('calendar.untitled'),
        start: new Date(draft.startAt).toISOString(),
        end: draft.kind === 'task' ? null : new Date(draft.endAt).toISOString(),
        allDay: draft.allDay,
        editable: true,
        kind: draft.kind,
        taskDone: draft.taskDone,
        calendar: draft.calendar,
        description: draft.description,
        location: draft.location,
        reminderMinutes: draft.reminderMinutes,
        attendeeMembershipIds: draft.attendeeMembershipIds,
        visibility: draft.visibility,
        href: { kind: 'event', id: optimisticId },
      }
      qc.setQueryData(qKey, (old: typeof q.data) => {
        if (!old) return old
        return { ...old, events: [...old.events, optimistic] }
      })
      return { prev, optimisticId }
    },
    onSuccess: () => {
      toast.success(t('calendar.saved'))
      setModalOpen(false)
      setQuick(null)
      setEditing(null)
      void q.refetch()
    },
    onError: (err: Error, _d, ctx) => {
      if (ctx?.prev) qc.setQueryData(qKey, ctx.prev)
      toast.error(err.message || t('calendar.saveFailed'))
    },
  })

  const deleteMut = useMutation({
    mutationFn: async (ev: CalendarEventDto) => {
      if (!token) throw new Error('auth')
      const id = eventRawId(ev.href?.id || ev.id)
      await deleteCalendarEvent(token, id)
      return id
    },
    onSuccess: (id) => {
      void q.refetch()
      toast.info(t('calendar.deleted'), {
        action: {
          label: t('calendar.undo'),
          onClick: () => {
            if (!token) return
            void restoreCalendarEvent(token, id).then(() => void q.refetch())
          },
        },
      })
    },
  })

  const moveMut = useMutation({
    mutationFn: async (payload: { id: string; startAt: string; endAt: string | null }) => {
      if (!token) throw new Error('auth')
      return updateCalendarEvent(token, payload.id, {
        startAt: payload.startAt,
        endAt: payload.endAt,
      })
    },
    onSuccess: () => void q.refetch(),
    onError: (err: Error) => toast.error(err.message),
  })

  function persistSources(next: CalendarSource[]) {
    localStorage.setItem('calendarSources', JSON.stringify(next))
    setSources(next)
  }

  const onCollectionsVisibility = useCallback((next: CalendarSource[]) => {
    localStorage.setItem('calendarSources', JSON.stringify(next))
    setSources(next)
  }, [])

  function toggleSource(s: CalendarSource) {
    setSources((prev) => {
      const next = prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]
      localStorage.setItem('calendarSources', JSON.stringify(next))
      return next
    })
  }

  function openPopover(ev: CalendarEventDto, clientX: number, clientY: number) {
    const pad = 12
    const w = 340
    const maxX = (typeof window !== 'undefined' ? window.innerWidth : 1440) - w - pad
    const x = Math.min(Math.max(pad, clientX), maxX)
    const y = Math.min(clientY, (typeof window !== 'undefined' ? window.innerHeight : 900) - 280)
    setPopover({ event: ev, x, y })
  }

  function popoverNav(ev: CalendarEventDto) {
    setPopover(null)
    if (ev.href?.kind === 'order') navigate(`/app/orders?orderId=${ev.href.id}`)
    else if (ev.href?.kind === 'handout') navigate(ev.href.id ? `/app/wms/dotations/${ev.href.id}` : '/app/wms/dotations')
    else if (ev.href?.kind === 'manifest') navigate('/app/orders/expedition')
    else if (ev.href?.kind === 'purchase') navigate('/app/finance?tab=achats')
  }

  function step(dir: -1 | 1) {
    if (view === 'day') setCursor((c) => addTunisDays(c, dir))
    else if (view === 'month')
      setCursor((c) => addTunisDays(startOfTunisMonth(c), dir * daysInTunisMonth(c)))
    else setCursor((c) => addTunisDays(c, dir * 7))
  }

  const loading = q.isPending && !q.data
  const callHours = q.data?.callHours
  const allSourcesVisible = sources.length === ALL_CALENDAR_SOURCES.length
  const rangeEndIncl = addTunisDays(range.to, -1)
  const weekNum = view === 'week' || view === 'list' ? isoWeekNumber(range.from) : null

  const viewItems = (phone ? (['day', 'list'] as View[]) : (['day', 'week', 'month', 'list'] as View[])).map(
    (id) => ({
      id,
      label: t(
        id === 'day'
          ? 'calendar.view.day'
          : id === 'week'
            ? 'calendar.view.week'
            : id === 'month'
              ? 'calendar.view.month'
              : 'calendar.view.list',
      ),
    }),
  )

  const leftCol = (
    <aside className={cn('flex w-full shrink-0 flex-col gap-3', phone ? '' : 'w-[252px]')}>
      <button
        type="button"
        // typography-ignore — calendar mockup
        className="cal-pill primary flex h-[34px] w-full items-center justify-center text-[13px] font-medium"
        onClick={() => {
          setEditing(null)
          setModalStart(new Date().toISOString())
          setModalOpen(true)
        }}
      >
        {t('calendar.create')}
      </button>
      <MiniMonth
        cursor={cursor}
        selectedWeekStart={startOfTunisWeek(cursor)}
        eventDays={eventDays}
        onSelect={(d) => setCursor(d)}
        onMonthStep={(dir) => {
          const ms = startOfTunisMonth(cursor)
          setCursor(addTunisDays(ms, dir === -1 ? -1 : daysInTunisMonth(cursor)))
        }}
        locale={dateLocale}
        prevLabel={t('calendar.prev')}
        nextLabel={t('calendar.next')}
      />
      {CALENDAR_COLLECTIONS_ENABLED ? (
        <CalendarCollectionsPanel onVisibilityChange={onCollectionsVisibility} />
      ) : (
        <div className="cal-card sect p-3">
          {/* typography-ignore — calendar mockup */}
          <h4 className="mb-1.5 flex items-center justify-between px-1 text-[12px] font-semibold text-[color:var(--cal-ink2)]">
            {t('calendar.calendars')}
            <button
              type="button"
              className="font-medium text-[color:var(--cal-ink3)]"
              onClick={() =>
                allSourcesVisible ? persistSources([]) : persistSources([...ALL_CALENDAR_SOURCES])
              }
            >
              {allSourcesVisible ? t('calendar.hideAll') : t('calendar.showAll')}
            </button>
          </h4>
          <div className="flex flex-col">
            {ALL_CALENDAR_SOURCES.map((s) => {
              const on = sources.includes(s)
              return (
                <button
                  key={s}
                  type="button"
                  className={cn('cal-src', !on && 'is-off')}
                  onClick={() => toggleSource(s)}
                >
                  <span className={cn('cal-chk', sourceChkClass(s), !on && 'off')}>
                    {on ? <CalCheckSvg /> : null}
                  </span>
                  {t(SOURCE_LABEL[s])}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </aside>
  )

  const selectedId = popover?.event.id ?? null

  return (
    <div className="calendar-page flex h-full min-h-0 flex-1 overflow-hidden">
      <div className="flex min-h-0 min-w-0 flex-1 gap-4 p-4 px-5 pb-5">
        {!phone ? leftCol : null}
        <div ref={mainRef} className="cal-card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <header className="mhead flex flex-wrap items-center gap-2.5 border-b border-[color:var(--cal-line)] px-4 py-3.5">
            {phone ? (
              <button
                type="button"
                className="cal-pill"
                onClick={() => setSheetOpen(true)}
              >
                {t('calendar.sheet.calendars')}
              </button>
            ) : null}
            <button
              type="button"
              className="cal-iconbtn"
              aria-label={t('calendar.prev')}
              onClick={() => step(-1)}
            >
              <ChevronLeft className="size-3.5" />
            </button>
            <button
              type="button"
              className="cal-iconbtn"
              aria-label={t('calendar.next')}
              onClick={() => step(1)}
            >
              <ChevronRight className="size-3.5" />
            </button>
            <button
              type="button"
              className="cal-pill ms-0"
              onClick={() => setCursor(new Date())}
            >
              {t('calendar.today')}
            </button>
            <MotionTitle
              title={formatRangeLabel(range.from, rangeEndIncl, dateLocale)}
              weekNum={weekNum}
              weekLabel={weekNum != null ? t('calendar.weekOf', { n: weekNum }) : null}
            />
            <span className="spacer min-w-2 flex-1" />
            {/* typography-ignore — calendar mockup */}
            <label className="cal-pill relative flex h-7 w-[180px] items-center gap-1.5 px-2.5 text-[12px] text-[color:var(--cal-ink3)]">
              <Search className="size-3.5 shrink-0" aria-hidden />
              <input
                // typography-ignore — calendar mockup
                className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[12px] text-[color:var(--cal-ink)] outline-none placeholder:text-[color:var(--cal-ink3)]"
                placeholder={t('calendar.search.placeholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label={t('calendar.search')}
              />
            </label>
            <button type="button" className="cal-iconbtn" aria-label={t('calendar.filter')}>
              <Filter className="size-3.5" />
            </button>
            <AnimatedTabs
              className="cal-seg"

              // typography-ignore — calendar mockup
              itemClassName="h-6 px-3 py-0 text-[12px] font-medium text-[color:var(--cal-ink2)] aria-selected:text-[color:var(--cal-ink)]"
              indicatorClassName="bg-[var(--cal-card)] shadow-[0_1px_2px_rgba(0,0,0,0.12),0_0_0_1px_rgba(0,0,0,0.04)] dark:bg-[var(--cal-card)]"
              ariaLabel={t('calendar.title')}
              items={viewItems}
              value={view}
              onChange={(id) => setView(id as View)}
            />
          </header>

          <div ref={gridRef} className="flex min-h-0 flex-1 flex-col overflow-auto">
            {loading ? (
              <CalendarSkeleton view={view} />
            ) : view === 'month' ? (
              <MonthView
                cursor={cursor}
                events={events}
                onOpen={(e, ev) => openPopover(e, ev.clientX, ev.clientY)}
                onDayClick={(day, anchor) => {
                  const start = startOfTunisDay(day)
                  const end = addTunisDays(start, 1)
                  setPopover(null)
                  setEditing(null)
                  setQuick({
                    startIso: start.toISOString(),
                    endIso: end.toISOString(),
                    allDay: true,
                    x: anchor.x,
                    y: anchor.y,
                  })
                }}
                locale={dateLocale}
                moreLabel={(n) => t('calendar.more', { n })}
              />
            ) : view === 'list' ? (
              <ListView
                events={events}
                onOpen={(e, ev) => openPopover(e, ev.clientX, ev.clientY)}
                locale={dateLocale}
                empty={t('calendar.empty.range')}
              />
            ) : (
              <TimeGrid
                key={range.from.toISOString()}
                days={
                  view === 'day'
                    ? [startOfTunisDay(cursor)]
                    : Array.from({ length: 7 }, (_, i) => addTunisDays(startOfTunisWeek(cursor), i))
                }
                events={events}
                callHours={callHours}
                selectedId={selectedId}
                onOpen={(e, pe) => openPopover(e, pe.clientX, pe.clientY)}
                onSlotClick={(iso, endIso, anchor) => {
                  setPopover(null)
                  setEditing(null)
                  const end = endIso ?? new Date(new Date(iso).getTime() + 60 * 60_000).toISOString()
                  setQuick({
                    startIso: iso,
                    endIso: end,
                    allDay: false,
                    x: anchor?.x ?? 160,
                    y: anchor?.y ?? 160,
                    ghost: anchor?.ghost,
                  })
                }}
                ghost={
                  quick
                    ? { startIso: quick.startIso, endIso: quick.endIso, title: t('calendar.untitled') }
                    : null
                }
                onMoveResize={(ev, startAt, endAt) => {
                  if (!ev.editable) return
                  moveMut.mutate({ id: eventRawId(ev.href?.id || ev.id), startAt, endAt })
                }}
                locale={dateLocale}
                allDayLabel={t('calendar.allDay')}
              />
            )}
          </div>
        </div>
      </div>

      {phone ? (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent
            side="top"
            showCloseButton={false}
            className="calendar-page max-h-[80vh] overflow-auto rounded-b-[20px] bg-[var(--cal-panel)] p-4"
          >
            {leftCol}
          </SheetContent>
        </Sheet>
      ) : null}

      <Popover open={Boolean(popover)} onOpenChange={(open) => !open && setPopover(null)}>
        <PopoverAnchor asChild>
          <span
            className="pointer-events-none fixed size-px"
            style={{ left: popover?.x ?? 0, top: popover?.y ?? 0 }}
            aria-hidden
          />
        </PopoverAnchor>
        <PopoverContent
          align="start"
          side="bottom"
          sideOffset={8}
          className="cal-pop-shell w-[340px] border-0 bg-transparent p-0 shadow-none"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          {popover ? (
            <CalendarPopover
              event={popover.event}
              onClose={() => setPopover(null)}
              onCall={
                popover.event.source === 'callbacks' && popover.event.href?.id
                  ? () => {
                      setPopover(null)
                      navigate(`/app/orders/confirmation?orderId=${popover.event.href!.id}`)
                    }
                  : undefined
              }
              onOpenOrder={
                popover.event.href?.kind === 'order'
                  ? () => popoverNav(popover.event)
                  : undefined
              }
              onReschedule={
                popover.event.source === 'callbacks'
                  ? () => {
                      setPopover(null)
                      setEditing(popover.event)
                      setModalOpen(true)
                    }
                  : undefined
              }
              onOpenManifest={
                popover.event.source === 'pickups'
                  ? () => popoverNav(popover.event)
                  : undefined
              }
              onOpenHandout={
                popover.event.source === 'handouts'
                  ? () => popoverNav(popover.event)
                  : undefined
              }
              onCloseHandout={
                popover.event.source === 'handouts'
                  ? () => popoverNav(popover.event)
                  : undefined
              }
              onOpenPurchase={
                popover.event.source === 'purchases'
                  ? () => popoverNav(popover.event)
                  : undefined
              }
              onEdit={
                popover.event.editable
                  ? () => {
                      setPopover(null)
                      setEditing(popover.event)
                      setModalOpen(true)
                    }
                  : undefined
              }
              onDelete={
                popover.event.editable
                  ? async () => {
                      setPopover(null)
                      await deleteMut.mutateAsync(popover.event)
                    }
                  : undefined
              }
            />
          ) : null}
        </PopoverContent>
      </Popover>

      {quick ? (
        <CalendarQuickCreate
          state={quick}
          calendarLabel={t('calendar.source.personal')}
          busy={saveMut.isPending}
          onClose={() => setQuick(null)}
          onSave={async (title) => {
            const draft: EventDraft = {
              title,
              description: '',
              startAt: (() => {
                const d = new Date(quick.startIso)
                const pad = (n: number) => String(n).padStart(2, '0')
                return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
              })(),
              endAt: (() => {
                const d = new Date(quick.endIso)
                const pad = (n: number) => String(n).padStart(2, '0')
                return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
              })(),
              allDay: quick.allDay,
              calendar: 'personal',
              recurrenceFreq: 'none',
              reminderMinutes: [15],
              colour: 'info',
              kind: 'event',
              location: '',
              visibility: 'team',
              attendeeMembershipIds: [],
              boutiqueId: null,
              taskDone: false,
            }
            await saveMut.mutateAsync(draft)
            setQuick(null)
          }}
          onMoreOptions={(title) => {
            setModalStart(quick.startIso)
            setModalEnd(quick.endIso)
            setModalSeedTitle(title || undefined)
            setEditing(null)
            setQuick(null)
            setModalOpen(true)
          }}
        />
      ) : null}

      <CalendarEventModal
        open={modalOpen}
        onOpenChange={(o) => {
          setModalOpen(o)
          if (!o) {
            setModalEnd(undefined)
            setModalSeedTitle(undefined)
            setModalExpanded(false)
          }
        }}
        initialStart={modalStart}
        initialEnd={modalEnd}
        initialTitle={modalSeedTitle}
        editing={editing}
        visibleEvents={events}
        busy={saveMut.isPending}
        expanded={modalExpanded}
        onToggleExpand={() => setModalExpanded((v) => !v)}
        onSave={async (d) => {
          await saveMut.mutateAsync(d)
        }}
        onDuplicate={async (d) => {
          setEditing(null)
          await saveMut.mutateAsync({ ...d, title: `${d.title}` })
        }}
        onDelete={
          editing?.editable
            ? async () => {
                await deleteMut.mutateAsync(editing)
                setModalOpen(false)
              }
            : undefined
        }
      />
    </div>
  )
}

function MotionTitle({
  title,
  weekLabel,
}: {
  title: string
  weekNum?: number | null
  weekLabel: string | null
}) {
  return (
    <div className="ms-1.5 flex min-w-0 items-baseline gap-2">
      {/* typography-ignore — calendar mockup */}
      <h2 className="truncate text-[17px] font-semibold tracking-[-0.02em] text-[color:var(--cal-ink)]">
        {title}
      </h2>
      {weekLabel ? (
        // typography-ignore — calendar mockup
        <span className="sub shrink-0 text-[12px] font-medium text-[color:var(--cal-ink3)]">{weekLabel}</span>
      ) : null}
    </div>
  )
}

function MiniMonth({
  cursor,
  selectedWeekStart,
  eventDays,
  onSelect,
  onMonthStep,
  locale,
  prevLabel,
  nextLabel,
}: {
  cursor: Date
  selectedWeekStart: Date
  eventDays: Set<string>
  onSelect: (d: Date) => void
  onMonthStep: (dir: -1 | 1) => void
  locale: string
  prevLabel: string
  nextLabel: string
}) {
  const { t } = useI18n()
  const monthStart = startOfTunisMonth(cursor)
  const gridStart = startOfTunisWeek(monthStart)
  const days = Array.from({ length: 42 }, (_, i) => addTunisDays(gridStart, i))
  const weekStartKey = tunisDateKey(selectedWeekStart)
  const weekEndKey = tunisDateKey(addTunisDays(selectedWeekStart, 6))
  const today = tunisDateKey(new Date())
  const title = dateFormatter(locale, { month: 'long', year: 'numeric', timeZone: CALENDAR_TZ }).format(
    cursor,
  )
  const dayLabelFmt = useMemo(
    () =>
      dateFormatter(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: CALENDAR_TZ,
      }),
    [locale],
  )
  const wd = Array.from({ length: 7 }, (_, i) =>
    dateFormatter(locale, { weekday: 'short', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2024, 0, 1 + i)),
    ),
  )

  return (
    <div className="cal-card mini p-3">
      <div className="mini-h mb-1.5 flex items-center justify-between font-semibold text-[color:var(--cal-ink)]">
        <span className="capitalize">{title}</span>
        <div className="arr flex gap-0.5">
          <button
            type="button"
            className="grid size-6 place-items-center rounded-lg text-[color:var(--cal-ink2)] hover:bg-[var(--cal-hover)]"
            aria-label={prevLabel}
            onClick={() => onMonthStep(-1)}
          >
            <ChevronLeft className="size-3.5" />
          </button>
          <button
            type="button"
            className="grid size-6 place-items-center rounded-lg text-[color:var(--cal-ink2)] hover:bg-[var(--cal-hover)]"
            aria-label={nextLabel}
            onClick={() => onMonthStep(1)}
          >
            <ChevronRight className="size-3.5" />
          </button>
        </div>
      </div>
      <div className="cal-mini-grid">
        {wd.map((d) => (
          <span key={d} className="cal-mini-dow">
            {d}
          </span>
        ))}
        {days.map((d) => {
          const key = tunisDateKey(d)
          const inMonth = tunisParts(d).m === tunisParts(cursor).m
          const inWeek = key >= weekStartKey && key <= weekEndKey
          const isToday = key === today
          const n = tunisParts(d).day
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelect(d)}
              aria-label={t('calendar.miniDay', { date: dayLabelFmt.format(d) })}
              className={cn(
                'cal-mini-d motion-press',
                !inMonth && 'is-out',
                inWeek && 'is-wk',
                inWeek && key === weekStartKey && 'is-wk-first',
                inWeek && key === weekEndKey && 'is-wk-last',
                inWeek && key !== weekStartKey && key !== weekEndKey && 'is-wk-mid',
                isToday && 'is-today',
              )}
            >
              {isToday ? <span>{n}</span> : n}
              {eventDays.has(key) && !isToday ? <i className="cal-mini-dot" /> : null}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function tunisIsoAt(day: Date, gridMinutes: number): string {
  const p = tunisParts(day)
  const total = GRID_START_H * 60 + gridMinutes
  const h = Math.floor(total / 60)
  const m = total % 60
  return new Date(Date.UTC(p.y, p.m - 1, p.day, h - 1, m)).toISOString()
}

function TimeGrid({
  days,
  events,
  callHours,
  selectedId,
  onOpen,
  onSlotClick,
  onMoveResize,
  locale,
  allDayLabel,
  ghost,
}: {
  days: Date[]
  events: CalendarEventDto[]
  callHours?: { start: string; end: string; workDays: string[] }
  selectedId: string | null
  onOpen: (e: CalendarEventDto, pe: React.MouseEvent) => void
  onSlotClick: (
    iso: string,
    endIso?: string,
    anchor?: { x: number; y: number; ghost?: QuickCreateGhostBounds },
  ) => void
  onMoveResize?: (e: CalendarEventDto, startAt: string, endAt: string | null) => void
  locale: string
  allDayLabel: string
  ghost?: { startIso: string; endIso: string; title: string } | null
}) {
  const { t } = useI18n()
  const slots = ((GRID_END_H - GRID_START_H) * 60) / SLOT_MIN
  const slotPx = GRID_ROW_PX / 2
  const gridHeight = (GRID_END_H - GRID_START_H + 1) * GRID_ROW_PX
  const now = new Date()
  const nowMin = minutesFromGridStart(now)
  const nowKey = tunisDateKey(now)
  const dayDateFmt = useMemo(
    () =>
      dateFormatter(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        timeZone: CALENDAR_TZ,
      }),
    [locale],
  )

  const eventsByDay = useMemo(() => {
    const byDay = new Map<string, { allDay: CalendarEventDto[]; timed: CalendarEventDto[] }>()
    for (const e of events) {
      const key = tunisDateKey(new Date(e.start))
      let bucket = byDay.get(key)
      if (!bucket) byDay.set(key, (bucket = { allDay: [], timed: [] }))
      ;(e.allDay ? bucket.allDay : bucket.timed).push(e)
    }
    return byDay
  }, [events])

  const parseHm = (hm: string) => {
    const [h, m] = hm.split(':').map(Number)
    return (h! - GRID_START_H) * 60 + (m || 0)
  }
  const openMin = callHours ? parseHm(callHours.start) : 0
  const closeMin = callHours ? parseHm(callHours.end) : slots * SLOT_MIN

  const shadeTopPx = (openMin / 60) * GRID_ROW_PX
  const shadeBottomTopPx = (closeMin / 60) * GRID_ROW_PX
  const shadeBottomHeightPx = gridHeight - shadeBottomTopPx

  const dragRef = useRef<{
    mode: 'move' | 'resize'
    event: CalendarEventDto
    day: Date
    startY: number
    origTop: number
    origHeight: number
    moved: boolean
    top: number
    height: number
  } | null>(null)
  const [draft, setDraft] = useState<{ id: string; top: number; height: number } | null>(null)
  const onMoveResizeRef = useRef(onMoveResize)
  const onOpenRef = useRef(onOpen)
  onMoveResizeRef.current = onMoveResize
  onOpenRef.current = onOpen

  useEffect(() => {
    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      const dy = ev.clientY - d.startY
      const slotDelta = Math.round(dy / slotPx) * SLOT_MIN
      d.moved = d.moved || Math.abs(dy) > 4
      if (d.mode === 'move') {
        d.top = Math.max(0, Math.min((slots - 1) * SLOT_MIN, d.origTop + slotDelta))
        d.height = d.origHeight
      } else {
        d.top = d.origTop
        d.height = Math.max(SLOT_MIN, d.origHeight + slotDelta)
      }
      setDraft({ id: d.event.id, top: d.top, height: d.height })
    }
    const onUp = (ev: PointerEvent) => {
      const d = dragRef.current
      dragRef.current = null
      if (!d) return
      setDraft(null)
      if (!d.moved) {
        onOpenRef.current(d.event, {
          clientX: ev.clientX,
          clientY: ev.clientY,
        } as React.MouseEvent)
        return
      }
      const startAt = tunisIsoAt(d.day, d.top)
      const endAt = d.event.kind === 'task' ? null : tunisIsoAt(d.day, d.top + d.height)
      onMoveResizeRef.current?.(d.event, startAt, endAt)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [slotPx, slots])

  function beginDrag(
    mode: 'move' | 'resize',
    e: CalendarEventDto,
    day: Date,
    top: number,
    height: number,
    clientY: number,
    pe: React.PointerEvent,
  ) {
    if (!e.editable || !onMoveResize) {
      onOpen(e, pe as unknown as React.MouseEvent)
      return
    }
    pe.preventDefault()
    pe.stopPropagation()
    dragRef.current = {
      mode,
      event: e,
      day,
      startY: clientY,
      origTop: top,
      origHeight: height,
      moved: false,
      top,
      height,
    }
    setDraft({ id: e.id, top, height })
  }

  // Always set explicit tracks so the nested hours grid (and day columns) align with
  // the header — week CSS alone is not inherited by the `col-span-full` hours subgrid.
  const cols = `56px repeat(${days.length}, minmax(0, 1fr))`

  return (
    <div
      className="calendar-week-slide cal-week-grid grid min-h-0 flex-1"
      style={{ gridTemplateColumns: cols }}
    >
      <div />
      {days.map((d) => {
        const key = tunisDateKey(d)
        const closed = isClosedDay(d, callHours?.workDays)
        const isToday = key === nowKey
        const dn = dateFormatter(locale, {
          weekday: 'short',
          timeZone: CALENDAR_TZ,
        }).format(d)
        const dd = dateFormatter(locale, { day: 'numeric', timeZone: CALENDAR_TZ }).format(d)
        return (
          <div
            key={key}
            className={cn('cal-dh', isToday && 'is-today', closed && 'is-closed')}
          >
            <span className="cal-dn">{dn}</span>
            <span className="cal-dd">{dd}</span>
          </div>
        )
      })}
      {/* typography-ignore — all-day row label */}
      <div className="allday-l border-t border-[color:var(--cal-line)] pe-1.5 ps-0 pt-1.5 text-end text-[10.5px] leading-[13px] text-[color:var(--cal-ink3)]">
        {allDayLabel}
      </div>
      {days.map((d) => {
        const key = tunisDateKey(d)
        const allDay = eventsByDay.get(key)?.allDay ?? []
        return (
          <div
            key={`ad-${key}`}
            className="allday flex min-h-[34px] min-w-0 flex-col gap-0.5 border-s border-t border-[color:var(--cal-line2)] p-1"
          >
            {allDay.map((e, i) => (
              <CalendarAllDayChip key={e.id} event={e} staggerIndex={i} onClick={(ev) => onOpen(e, ev)} />
            ))}
          </div>
        )
      })}
      <div
        className="hours relative col-span-full grid min-h-0 overflow-hidden border-t border-[color:var(--cal-line)] pt-2"
        style={{ gridColumn: '1 / -1', gridTemplateColumns: cols }}
      >
        <div className="tcol relative">
          {Array.from({ length: GRID_END_H - GRID_START_H + 1 }, (_, i) => (
            <div
              key={i}
              // typography-ignore — calendar mockup
              className="text-end text-[10.5px] tabular-nums text-[color:var(--cal-ink3)]"
              style={{ height: GRID_ROW_PX, transform: 'translateY(-7px)', paddingRight: 8 }}
            >
              {String(GRID_START_H + i).padStart(2, '0')}:00
            </div>
          ))}
        </div>
        {days.map((d) => {
          const key = tunisDateKey(d)
          const closed = isClosedDay(d, callHours?.workDays)
          const dayEvents = eventsByDay.get(key)?.timed ?? []
          const columns = overlapColumns(dayEvents)
          const showNow = key === nowKey && nowMin >= 0 && nowMin <= (GRID_END_H - GRID_START_H) * 60
          const nowTop = (nowMin / 60) * GRID_ROW_PX + 1

          return (
            <div
              key={key}
              className={cn('cal-dcol relative', closed && 'closedcol')}
              style={{ height: gridHeight }}
            >
              {Array.from({ length: slots }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  data-no-press=""
                  className="cal-slot absolute inset-x-0 z-0"
                  style={{ top: i * slotPx, height: slotPx }}
                  aria-label={t('calendar.slotCreate', {
                    date: dayDateFmt.format(d),
                    time: formatTimeHm(new Date(tunisIsoAt(d, i * SLOT_MIN)), locale),
                  })}
                  onPointerDown={(pe) => {
                    if (pe.button !== 0) return
                    pe.preventDefault()
                    const colEl = pe.currentTarget.parentElement as HTMLElement | null
                    const startSlot = i
                    const startIso = tunisIsoAt(d, startSlot * SLOT_MIN)
                    let endSlot = startSlot
                    let moved = false
                    const onMove = (ev: PointerEvent) => {
                      if (!colEl) return
                      const rect = colEl.getBoundingClientRect()
                      const rel = Math.max(
                        0,
                        Math.min(slots - 1, Math.floor((ev.clientY - rect.top) / slotPx)),
                      )
                      if (Math.abs(rel - startSlot) > 0) moved = true
                      endSlot = Math.max(startSlot, rel)
                    }
                    const onUp = (ev: PointerEvent) => {
                      window.removeEventListener('pointermove', onMove)
                      window.removeEventListener('pointerup', onUp)
                      // Click → 1 h; drag → selected span (inclusive end slot).
                      const endExclusive = moved ? endSlot + 1 : startSlot + 60 / SLOT_MIN
                      const endIso = tunisIsoAt(d, Math.min(slots, endExclusive) * SLOT_MIN)
                      let ghost: QuickCreateGhostBounds | undefined
                      if (colEl) {
                        const topMin = Math.max(0, minutesFromGridStart(new Date(startIso)))
                        const dur = Math.max(
                          SLOT_MIN,
                          (new Date(endIso).getTime() - new Date(startIso).getTime()) / 60000,
                        )
                        const topPx = (topMin / 60) * GRID_ROW_PX + 1
                        const hPx = Math.max(26, (dur / 60) * GRID_ROW_PX - 3)
                        const colRect = colEl.getBoundingClientRect()
                        const inset = 4
                        ghost = {
                          left: colRect.left + inset,
                          top: colRect.top + topPx,
                          right: colRect.right - inset,
                          bottom: colRect.top + topPx + hPx,
                        }
                      }
                      onSlotClick(startIso, endIso, { x: ev.clientX, y: ev.clientY, ghost })
                    }
                    window.addEventListener('pointermove', onMove)
                    window.addEventListener('pointerup', onUp)
                  }}
                />
              ))}
              {ghost && tunisDateKey(new Date(ghost.startIso)) === key
                ? (() => {
                    const topMin = Math.max(0, minutesFromGridStart(new Date(ghost.startIso)))
                    const dur = Math.max(
                      SLOT_MIN,
                      (new Date(ghost.endIso).getTime() - new Date(ghost.startIso).getTime()) / 60000,
                    )
                    const topPx = (topMin / 60) * GRID_ROW_PX + 1
                    const hPx = Math.max(26, (dur / 60) * GRID_ROW_PX - 3)
                    return (
                      <div className="cal-ghost" style={{ top: topPx, height: hPx }}>
                        <b>{ghost.title}</b>
                        {formatTimeHm(new Date(ghost.startIso), locale)}
                        {' – '}
                        {formatTimeHm(new Date(ghost.endIso), locale)}
                      </div>
                    )
                  })()
                : null}
              {callHours ? (
                <>
                  <div className="cal-shade" style={{ top: 0, height: Math.max(0, shadeTopPx), opacity: 0.6 }} />
                  <div
                    className="cal-shade"
                    style={{
                      top: shadeBottomTopPx,
                      height: Math.max(0, shadeBottomHeightPx),
                      opacity: 0.6,
                    }}
                  />
                </>
              ) : null}
              {dayEvents.map((e, i) => {
                const baseTop = Math.max(0, minutesFromGridStart(new Date(e.start)))
                const baseDur = e.end
                  ? Math.max(SLOT_MIN, (new Date(e.end).getTime() - new Date(e.start).getTime()) / 60000)
                  : 60
                const live = draft?.id === e.id ? draft : null
                const topMin = live?.top ?? baseTop
                const dur = live?.height ?? baseDur
                const topPx = (topMin / 60) * GRID_ROW_PX + 1
                const hPx = Math.max(26, (dur / 60) * GRID_ROW_PX - 3)
                const col = columns.get(e.id) ?? 0
                const overlapCol = dayEvents.some((other) => {
                  if (other.id === e.id) return false
                  const os = minutesFromGridStart(new Date(other.start))
                  const oe = other.end
                    ? minutesFromGridStart(new Date(other.end))
                    : os + 60
                  const es = topMin
                  const ee = topMin + dur
                  return os < ee && oe > es
                })
                  ? col
                  : null

                return (
                  <div
                    key={e.id}
                    className={cn('absolute inset-x-1 z-[1]', e.editable && 'cursor-grab active:cursor-grabbing')}
                    style={{ top: topPx, height: hPx }}
                    onPointerDown={(pe) => beginDrag('move', e, d, baseTop, baseDur, pe.clientY, pe)}
                  >
                    <CalendarEventBlock
                      event={e}
                      fill
                      staggerIndex={i}
                      selected={selectedId === e.id}
                      column={overlapCol}
                      showSubtitle={hPx > 34}
                      onClick={(ev) => onOpen(e, ev)}
                    />
                    {e.editable && e.kind !== 'task' ? (
                      <span
                        className="absolute inset-x-0 bottom-0 z-[2] h-2 cursor-ns-resize"
                        onPointerDown={(pe) => beginDrag('resize', e, d, baseTop, baseDur, pe.clientY, pe)}
                      />
                    ) : null}
                  </div>
                )
              })}
              {showNow ? (
                <>
                  <div className="cal-now" style={{ top: nowTop }} />
                  <MotionNowLabel top={nowTop} locale={locale} />
                </>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function MotionNowLabel({ top, locale }: { top: number; locale: string }) {
  return (
    <div className="cal-nowlbl" style={{ top }}>
      {formatTimeHm(new Date(), locale)}
    </div>
  )
}

function MonthView({
  cursor,
  events,
  onOpen,
  onDayClick,
  locale,
  moreLabel,
}: {
  cursor: Date
  events: CalendarEventDto[]
  onOpen: (e: CalendarEventDto, ev: React.MouseEvent) => void
  onDayClick?: (day: Date, anchor: { x: number; y: number }) => void
  locale: string
  moreLabel: (n: number) => string
}) {
  const start = startOfTunisWeek(startOfTunisMonth(cursor))
  const days = Array.from({ length: 42 }, (_, i) => addTunisDays(start, i))
  return (
    <div className="grid grid-cols-7 gap-px overflow-hidden border border-[color:var(--cal-line)] bg-[color:var(--cal-line)] p-1">
      {days.map((d) => {
        const key = tunisDateKey(d)
        const dayEv = events.filter((e) => tunisDateKey(new Date(e.start)) === key)
        const shown = dayEv.slice(0, 3)
        const more = dayEv.length - shown.length
        return (
          <div
            key={key}
            className="min-h-[100px] cursor-pointer bg-[color:var(--cal-card)] p-1.5"
            onClick={(ev) => {
              if ((ev.target as HTMLElement).closest('button,a')) return
              onDayClick?.(d, { x: ev.clientX, y: ev.clientY })
            }}
          >
            {/* typography-ignore — calendar mockup */}
            <p className="mb-1 text-[11px] text-[color:var(--cal-ink3)]">
              {dateFormatter(locale, { day: 'numeric', timeZone: CALENDAR_TZ }).format(d)}
            </p>
            <div className="flex flex-col gap-0.5">
              {shown.map((e, i) =>
                e.allDay ? (
                  <CalendarAllDayChip
                    key={e.id}
                    event={e}
                    staggerIndex={i}
                    onClick={(ev) => onOpen(e, ev)}
                  />
                ) : (
                  <CalendarEventBlock
                    key={e.id}
                    event={e}
                    compact
                    staggerIndex={i}
                    onClick={(ev) => onOpen(e, ev)}
                  />
                ),
              )}
              {more > 0 ? (
                // typography-ignore — calendar mockup
                <span className="text-[11px] text-[color:var(--cal-ink3)]">{moreLabel(more)}</span>
              ) : null}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function ListView({
  events,
  onOpen,
  locale,
  empty,
}: {
  events: CalendarEventDto[]
  onOpen: (e: CalendarEventDto, ev: React.MouseEvent) => void
  locale: string
  empty: string
}) {
  const groups = new Map<string, CalendarEventDto[]>()
  for (const e of events) {
    const k = tunisDateKey(new Date(e.start))
    const arr = groups.get(k) ?? []
    arr.push(e)
    groups.set(k, arr)
  }
  if (!groups.size)
    // typography-ignore — calendar mockup
    return <p className="py-12 text-center text-[13px] text-[color:var(--cal-ink3)]">{empty}</p>
  return (
    <div className="flex flex-col gap-4 p-2">
      {[...groups.entries()].map(([k, list]) => (
        <section key={k}>
          {/* typography-ignore — calendar mockup */}
          <h3 className="mb-2 text-[14px] font-medium text-[color:var(--cal-ink)]">
            {dateFormatter(locale, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              timeZone: CALENDAR_TZ,
            }).format(new Date(list[0]!.start))}
          </h3>
          <div className="flex flex-col gap-1">
            {list.map((e, i) => (
              <CalendarEventBlock
                key={e.id}
                event={e}
                inline
                staggerIndex={i}
                onClick={(ev) => onOpen(e, ev)}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function CalendarSkeleton({ view }: { view: View }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-3 p-3">
      {view === 'list' ? (
        Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <SkeletonBar width={140} />
            <SkeletonBar width="100%" className="h-10" />
          </div>
        ))
      ) : (
        <div className="grid gap-1" style={{ gridTemplateColumns: '56px repeat(7, 1fr)' }}>
          {Array.from({ length: 8 * 12 }).map((_, i) => (
            <div key={i} className="h-7 rounded bg-[var(--cal-hover)]" />
          ))}
        </div>
      )}
    </div>
  )
}
