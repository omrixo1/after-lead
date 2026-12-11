import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, IconButton, SegmentedControl, surface, toast } from '@afterlead/ui'
import { ChevronLeft, ChevronRight, Filter, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { CalendarEventBlock } from '@/components/calendar/CalendarEventBlock'
import { CalendarEventModal, type EventDraft } from '@/components/calendar/CalendarEventModal'
import { TONE_DOT } from '@/components/calendar/calendar-tones'
import { useShellLayoutMode } from '@/components/layout/use-breakpoint'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { SkeletonBar } from '@afterlead/ui'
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
} from '@/lib/calendar-api'
import {
  CALENDAR_TZ,
  GRID_END_H,
  GRID_START_H,
  SLOT_MIN,
  addTunisDays,
  daysInTunisMonth,
  formatRangeLabel,
  formatTimeHm,
  minutesFromGridStart,
  startOfTunisDay,
  startOfTunisMonth,
  startOfTunisWeek,
  tunisDateKey,
  tunisParts,
} from '@/lib/calendar-time'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { PAGE_SCROLL_PAD } from '@/lib/page-layout'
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

function readSources(): CalendarSource[] {
  try {
    const raw = localStorage.getItem('calendarSources')
    if (!raw) return [...ALL_CALENDAR_SOURCES]
    const parsed = JSON.parse(raw) as CalendarSource[]
    return parsed.filter((s) => ALL_CALENDAR_SOURCES.includes(s))
  } catch {
    return [...ALL_CALENDAR_SOURCES]
  }
}

function eventRawId(id: string) {
  return id.startsWith('ev:') ? id.slice(3).split(':')[0]! : id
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
  const [editing, setEditing] = useState<CalendarEventDto | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)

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

  const q = useQuery({
    queryKey: scope
      ? queryKeys.calendar.range(scope, {
          from: range.from.toISOString(),
          to: range.to.toISOString(),
          sources: sources.join(','),
          boutiqueId: boutiqueId ?? null,
        })
      : ['calendar', 'idle'],
    enabled: Boolean(token && scope),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    queryFn: () =>
      fetchCalendarRange(token!, {
        from: range.from.toISOString(),
        to: range.to.toISOString(),
        sources,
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
          sources: sources.join(','),
          boutiqueId: boutiqueId ?? null,
        }),
        queryFn: () =>
          fetchCalendarRange(token, {
            from: from.toISOString(),
            to: to.toISOString(),
            sources,
            boutiqueId,
          }),
        staleTime: 60_000,
      })
    }
  }, [token, scope, q.data, range, sources, boutiqueId, qc])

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
      else if (k === 'j' || k === 'arrowleft') setCursor((c) => addTunisDays(c, view === 'month' ? -30 : view === 'day' ? -1 : -7))
      else if (k === 'k' || k === 'arrowright') setCursor((c) => addTunisDays(c, view === 'month' ? 30 : view === 'day' ? 1 : 7))
      else if (k === 'd' && !phone) setView('day')
      else if (k === 'w' && !phone) setView('week')
      else if (k === 'm' && !phone) setView('month')
      else if (k === 'l') setView('list')
      else if (k === 'n') {
        setEditing(null)
        setModalStart(new Date().toISOString())
        setModalOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, phone])

  useEffect(() => {
    if (!gridRef.current || (view !== 'week' && view !== 'day')) return
    const now = minutesFromGridStart(new Date())
    if (now < 0) return
    gridRef.current.scrollTop = Math.max(0, (now / SLOT_MIN) * 28 - 80)
  }, [view, range.from])

  const events = useMemo(() => {
    const list = q.data?.events ?? []
    const s = search.trim().toLowerCase()
    if (!s) return list
    return list.filter((e) => e.title.toLowerCase().includes(s))
  }, [q.data?.events, search])

  const todayKey = tunisDateKey(new Date())
  const todayEvents = events.filter((e) => tunisDateKey(new Date(e.start)) === todayKey)

  const saveMut = useMutation({
    mutationFn: async (draft: EventDraft) => {
      if (!token) throw new Error('auth')
      const body = {
        title: draft.title,
        description: draft.description || null,
        startAt: new Date(draft.startAt).toISOString(),
        endAt: draft.kind === 'task' ? null : new Date(draft.endAt).toISOString(),
        allDay: draft.allDay,
        calendar: draft.calendar,
        recurrenceFreq: draft.recurrenceFreq,
        reminderMinutes: draft.reminderMinutes,
        colour: draft.colour,
        kind: draft.kind,
        location: draft.location || null,
      }
      if (editing?.href?.kind === 'event') {
        return updateCalendarEvent(token, eventRawId(editing.href.id || editing.id), body)
      }
      return createCalendarEvent(token, body)
    },
    onSuccess: () => {
      toast.success(t('calendar.saved'))
      setModalOpen(false)
      void q.refetch()
    },
    onError: (err: Error) => toast.error(err.message),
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

  function toggleSource(s: CalendarSource) {
    setSources((prev) => {
      const next = prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]
      const final = next.length ? next : [...ALL_CALENDAR_SOURCES]
      localStorage.setItem('calendarSources', JSON.stringify(final))
      return final
    })
  }

  function openEvent(ev: CalendarEventDto) {
    if (ev.editable || ev.source === 'personal' || ev.source === 'team') {
      setEditing(ev)
      setModalOpen(true)
      return
    }
    if (ev.href?.kind === 'order') navigate(`/app/orders?orderId=${ev.href.id}`)
    else if (ev.href?.kind === 'handout') navigate('/app/wms/dotations')
    else if (ev.href?.kind === 'manifest') navigate('/app/orders/expedition')
    else if (ev.href?.kind === 'purchase') navigate('/app/finance?tab=achats')
  }

  function step(dir: -1 | 1) {
    if (view === 'day') setCursor((c) => addTunisDays(c, dir))
    else if (view === 'month') setCursor((c) => addTunisDays(startOfTunisMonth(c), dir * daysInTunisMonth(c)))
    else setCursor((c) => addTunisDays(c, dir * 7))
  }

  const loading = q.isPending && !q.data
  const callHours = q.data?.callHours

  const leftCol = (
    <aside
      className={cn(
        'flex shrink-0 flex-col gap-4 border-e border-surface-border bg-surface-1 p-4',
        phone ? 'w-full border-e-0' : 'w-[260px]',
      )}
    >
      <Button
        type="button"
        variant="primary"
        className="w-full"
        onClick={() => {
          setEditing(null)
          setModalStart(new Date().toISOString())
          setModalOpen(true)
        }}
      >
        {t('calendar.create')}
      </Button>
      <MiniMonth
        cursor={cursor}
        selectedWeekStart={startOfTunisWeek(cursor)}
        eventDays={new Set(events.map((e) => tunisDateKey(new Date(e.start))))}
        onSelect={(d) => setCursor(d)}
        locale={dateLocale}
      />
      <div>
        <p className="mb-2 text-label text-content-secondary">{t('calendar.calendars')}</p>
        <ul className="flex flex-col gap-1.5">
          {ALL_CALENDAR_SOURCES.map((s) => (
            <li key={s}>
              <label className="flex cursor-pointer items-center gap-2 text-body-sm text-content">
                <input
                  type="checkbox"
                  checked={sources.includes(s)}
                  onChange={() => toggleSource(s)}
                  className="size-3.5 accent-neutral-900"
                />
                <span className={cn('size-2.5 rounded-full', TONE_DOT[s === 'team' ? 'violet' : s === 'personal' ? 'info' : sourceTone(s)])} />
                {t(SOURCE_LABEL[s])}
              </label>
            </li>
          ))}
        </ul>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <p className="mb-2 text-label text-content-secondary">{t('calendar.today')}</p>
        {todayEvents.length === 0 ? (
          <p className="text-body-sm text-content-secondary">{t('calendar.empty.today')}</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {todayEvents.slice(0, 12).map((e) => (
              <li key={e.id} className="flex items-start gap-2">
                <button type="button" className="min-w-0 flex-1 text-start" onClick={() => openEvent(e)}>
                  <span className="text-details text-content-secondary">
                    {e.allDay ? t('calendar.allDay') : formatTimeHm(new Date(e.start), dateLocale)}
                  </span>
                  <span className="ms-1 inline-block size-1.5 rounded-full align-middle" style={{}} />
                  <span className={cn('ms-1 inline-block size-1.5 rounded-full align-middle', TONE_DOT[e.tone])} />
                  <span className="ms-1 text-body-sm text-content">{e.title}</span>
                </button>
                {e.source === 'callbacks' && e.href?.id ? (
                  <Link
                    to={`/app/orders/confirmation?orderId=${e.href.id}`}
                    className="shrink-0 text-details text-brand-orange"
                  >
                    {t('calendar.call')}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  )

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden bg-surface-1">
      {!phone ? leftCol : null}
      <div className={cn('flex min-h-0 min-w-0 flex-1 flex-col', surface.card, 'm-3 overflow-hidden rounded-[20px] shadow-card')}>
        <header className="flex flex-wrap items-center gap-2 border-b border-surface-border px-4 py-3">
          {phone ? (
            <Button type="button" size="sm" variant="secondary" onClick={() => setSheetOpen(true)}>
              {t('calendar.sheet.calendars')}
            </Button>
          ) : null}
          <div className="flex items-center gap-1">
            <IconButton type="button" size="icon-sm" variant="tertiary" label={t('calendar.prev')} onClick={() => step(-1)} icon={<ChevronLeft className="size-4" />} />
            <IconButton type="button" size="icon-sm" variant="tertiary" label={t('calendar.next')} onClick={() => step(1)} icon={<ChevronRight className="size-4" />} />
          </div>
          <p className="text-body-md font-medium text-content">
            {formatRangeLabel(range.from, addTunisDays(range.to, -1), dateLocale)}
          </p>
          <Button type="button" size="sm" variant="secondary" onClick={() => setCursor(new Date())}>
            {t('calendar.today')}
          </Button>
          <div className="ms-auto flex flex-wrap items-center gap-2">
            <SegmentedControl
              variant="pill"
              value={view}
              onChange={(v) => setView(v as View)}
              items={(phone ? (['day', 'list'] as View[]) : (['day', 'week', 'month', 'list'] as View[])).map(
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
              )}
            />
            <Filter className="size-4 text-content-secondary" aria-hidden />
            <div className="relative">
              <Search className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-content-secondary" />
              <input
                className="h-8 w-40 rounded-full border border-surface-border bg-surface-1 pe-3 ps-7 text-body-sm"
                placeholder={t('calendar.search.placeholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label={t('calendar.search')}
              />
            </div>
          </div>
        </header>

        <div className={cn('min-h-0 flex-1 overflow-auto', PAGE_SCROLL_PAD)}>
          {loading ? (
            <CalendarSkeleton view={view} />
          ) : view === 'month' ? (
            <MonthView
              cursor={cursor}
              events={events}
              onOpen={openEvent}
              locale={dateLocale}
              moreLabel={(n) => t('calendar.more', { n })}
            />
          ) : view === 'list' ? (
            <ListView events={events} onOpen={openEvent} locale={dateLocale} empty={t('calendar.empty.range')} />
          ) : (
            <TimeGrid
              ref={gridRef}
              days={
                view === 'day'
                  ? [startOfTunisDay(cursor)]
                  : Array.from({ length: 7 }, (_, i) => addTunisDays(startOfTunisWeek(cursor), i))
              }
              events={events}
              callHours={callHours}
              onOpen={openEvent}
              onSlotClick={(iso) => {
                setEditing(null)
                setModalStart(iso)
                setModalOpen(true)
              }}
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

      {phone ? (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent
            side="top"
            showCloseButton={false}
            className="max-h-[80vh] overflow-auto rounded-b-[20px] p-0"
          >
            {leftCol}
          </SheetContent>
        </Sheet>
      ) : null}

      <CalendarEventModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        initialStart={modalStart}
        editing={editing}
        busy={saveMut.isPending}
        onSave={async (d) => {
          await saveMut.mutateAsync(d)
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

function sourceTone(s: CalendarSource): keyof typeof TONE_DOT {
  const map: Record<CalendarSource, keyof typeof TONE_DOT> = {
    callbacks: 'info',
    deliveries: 'success',
    pickups: 'warning',
    handouts: 'violet',
    purchases: 'caution',
    expenses: 'critical',
    closed: 'neutral',
    personal: 'info',
    team: 'violet',
  }
  return map[s]
}

function MiniMonth({
  cursor,
  selectedWeekStart,
  eventDays,
  onSelect,
  locale,
}: {
  cursor: Date
  selectedWeekStart: Date
  eventDays: Set<string>
  onSelect: (d: Date) => void
  locale: string
}) {
  const monthStart = startOfTunisMonth(cursor)
  const start = startOfTunisWeek(monthStart)
  const days = Array.from({ length: 42 }, (_, i) => addTunisDays(start, i))
  const weekStartKey = tunisDateKey(selectedWeekStart)
  const today = tunisDateKey(new Date())
  const title = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: CALENDAR_TZ }).format(
    cursor,
  )
  const wd = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2024, 0, 1 + i)), // Mon-first: 2024-01-01 was Monday
    ),
  )

  return (
    <div>
      <p className="mb-2 text-body-sm font-medium capitalize text-content">{title}</p>
      {/* typography-ignore — mini-month weekday labels */}
      <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] text-content-secondary">
        {wd.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-0.5">
        {days.map((d) => {
          const key = tunisDateKey(d)
          const inMonth = tunisParts(d).m === tunisParts(cursor).m
          const inWeek = (() => {
            const ws = startOfTunisWeek(d)
            return tunisDateKey(ws) === weekStartKey
          })()
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelect(d)}
              className={cn(
                // typography-ignore — mini-month day numbers
                'relative flex h-7 flex-col items-center justify-center rounded-md text-[11px]',
                inWeek && 'bg-surface-secondary',
                key === today && 'ring-1 ring-brand-orange',
                !inMonth && 'text-content-secondary/50',
                inMonth && 'text-content',
              )}
            >
              {tunisParts(d).day}
              {eventDays.has(key) ? (
                <span className="absolute bottom-0.5 size-1 rounded-full bg-brand-orange" />
              ) : null}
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
  ref,
  days,
  events,
  callHours,
  onOpen,
  onSlotClick,
  onMoveResize,
  locale,
  allDayLabel,
}: {
  ref?: React.Ref<HTMLDivElement>
  days: Date[]
  events: CalendarEventDto[]
  callHours?: { start: string; end: string; workDays: string[] }
  onOpen: (e: CalendarEventDto) => void
  onSlotClick: (iso: string) => void
  onMoveResize?: (e: CalendarEventDto, startAt: string, endAt: string | null) => void
  locale: string
  allDayLabel: string
}) {
  const slots = ((GRID_END_H - GRID_START_H) * 60) / SLOT_MIN
  const now = new Date()
  const nowMin = minutesFromGridStart(now)
  const nowKey = tunisDateKey(now)
  const px = 28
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

  const parseHm = (hm: string) => {
    const [h, m] = hm.split(':').map(Number)
    return (h! - GRID_START_H) * 60 + (m || 0)
  }
  const openMin = callHours ? parseHm(callHours.start) : 0
  const closeMin = callHours ? parseHm(callHours.end) : slots * SLOT_MIN

  useEffect(() => {
    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      const dy = ev.clientY - d.startY
      const slotDelta = Math.round(dy / px) * SLOT_MIN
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
    const onUp = () => {
      const d = dragRef.current
      dragRef.current = null
      if (!d) return
      setDraft(null)
      if (!d.moved) {
        onOpenRef.current(d.event)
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
  }, [px, slots])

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
      onOpen(e)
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

  return (
    <div ref={ref} className="relative max-h-full overflow-auto">
      <div className="sticky top-0 z-10 grid border-b border-surface-border bg-surface-1" style={{ gridTemplateColumns: `56px repeat(${days.length}, 1fr)` }}>
        <div />
        {days.map((d) => (
          <div key={tunisDateKey(d)} className="px-2 py-2 text-center text-body-sm text-content">
            {new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', timeZone: CALENDAR_TZ }).format(d)}
          </div>
        ))}
      </div>
      <div className="grid border-b border-surface-border" style={{ gridTemplateColumns: `56px repeat(${days.length}, 1fr)` }}>
        {/* typography-ignore — all-day row label */}
        <div className="px-1 py-1 text-[10px] text-content-secondary">{allDayLabel}</div>
        {days.map((d) => {
          const key = tunisDateKey(d)
          const allDay = events.filter((e) => e.allDay && tunisDateKey(new Date(e.start)) === key)
          return (
            <div key={key} className="flex flex-col gap-0.5 border-s border-surface-border-subtle p-1">
              {allDay.map((e, i) => (
                <CalendarEventBlock key={e.id} event={e} compact staggerIndex={i} onClick={() => onOpen(e)} />
              ))}
            </div>
          )
        })}
      </div>
      <div className="relative grid" style={{ gridTemplateColumns: `56px repeat(${days.length}, 1fr)`, height: slots * px }}>
        <div className="relative">
          {Array.from({ length: GRID_END_H - GRID_START_H + 1 }, (_, i) => (
            <div
              key={i}
              className={
                // typography-ignore — time-gutter hour labels
                'absolute end-1 text-[10px] text-content-secondary'
              }
              style={{ top: i * 2 * px - 6 }}
            >
              {String(GRID_START_H + i).padStart(2, '0')}:00
            </div>
          ))}
        </div>
        {days.map((d) => {
          const key = tunisDateKey(d)
          const dayEvents = events.filter((e) => !e.allDay && tunisDateKey(new Date(e.start)) === key)
          return (
            <div key={key} className="relative border-s border-surface-border-subtle">
              {Array.from({ length: slots }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  className="absolute inset-x-0 border-b border-surface-border-subtle/60"
                  style={{ top: i * px, height: px }}
                  onClick={() => onSlotClick(tunisIsoAt(d, i * SLOT_MIN))}
                />
              ))}
              <div
                className="pointer-events-none absolute inset-x-0 bg-surface-secondary/40"
                style={{ top: 0, height: Math.max(0, openMin) * (px / SLOT_MIN) }}
              />
              <div
                className="pointer-events-none absolute inset-x-0 bg-surface-secondary/40"
                style={{
                  top: closeMin * (px / SLOT_MIN),
                  bottom: 0,
                }}
              />
              {dayEvents.map((e, i) => {
                const baseTop = Math.max(0, minutesFromGridStart(new Date(e.start)))
                const baseDur = e.end
                  ? Math.max(SLOT_MIN, (new Date(e.end).getTime() - new Date(e.start).getTime()) / 60000)
                  : 60
                const live = draft?.id === e.id ? draft : null
                const topMin = live?.top ?? baseTop
                const dur = live?.height ?? baseDur
                return (
                  <div
                    key={e.id}
                    className={cn('absolute inset-x-1 z-[1]', e.editable && 'cursor-grab active:cursor-grabbing')}
                    style={{ top: topMin * (px / SLOT_MIN), height: dur * (px / SLOT_MIN) }}
                    onPointerDown={(pe) => beginDrag('move', e, d, baseTop, baseDur, pe.clientY, pe)}
                  >
                    <CalendarEventBlock event={e} staggerIndex={i} />
                    {e.editable && e.kind !== 'task' ? (
                      <span
                        className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize"
                        onPointerDown={(pe) => beginDrag('resize', e, d, baseTop, baseDur, pe.clientY, pe)}
                      />
                    ) : null}
                  </div>
                )
              })}
              {key === nowKey && nowMin >= 0 && nowMin <= (GRID_END_H - GRID_START_H) * 60 ? (
                <div
                  className="pointer-events-none absolute inset-x-0 z-[2] border-t-2 border-red-500"
                  style={{ top: nowMin * (px / SLOT_MIN) }}
                >
                  <span className="absolute -start-1 -top-1.5 size-2.5 rounded-full bg-red-500" />
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function MonthView({
  cursor,
  events,
  onOpen,
  locale,
  moreLabel,
}: {
  cursor: Date
  events: CalendarEventDto[]
  onOpen: (e: CalendarEventDto) => void
  locale: string
  moreLabel: (n: number) => string
}) {
  const start = startOfTunisWeek(startOfTunisMonth(cursor))
  const days = Array.from({ length: 42 }, (_, i) => addTunisDays(start, i))
  return (
    <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-surface-border bg-surface-border">
      {days.map((d) => {
        const key = tunisDateKey(d)
        const dayEv = events.filter((e) => tunisDateKey(new Date(e.start)) === key)
        const shown = dayEv.slice(0, 3)
        const more = dayEv.length - shown.length
        return (
          <div key={key} className="min-h-[100px] bg-surface-1 p-1.5">
            <p className="mb-1 text-details text-content-secondary">
              {new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone: CALENDAR_TZ }).format(d)}
            </p>
            <div className="flex flex-col gap-0.5">
              {shown.map((e, i) => (
                <CalendarEventBlock key={e.id} event={e} compact staggerIndex={i} onClick={() => onOpen(e)} />
              ))}
              {more > 0 ? <span className="text-details text-content-secondary">{moreLabel(more)}</span> : null}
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
  onOpen: (e: CalendarEventDto) => void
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
  if (!groups.size) return <p className="py-12 text-center text-body-md text-content-secondary">{empty}</p>
  return (
    <div className="flex flex-col gap-4">
      {[...groups.entries()].map(([k, list]) => (
        <section key={k}>
          <h3 className="mb-2 text-body-md font-medium text-content">
            {new Intl.DateTimeFormat(locale, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              timeZone: CALENDAR_TZ,
            }).format(new Date(list[0]!.start))}
          </h3>
          <div className="flex flex-col gap-1">
            {list.map((e, i) => (
              <CalendarEventBlock key={e.id} event={e} staggerIndex={i} onClick={() => onOpen(e)} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function CalendarSkeleton({ view }: { view: View }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-3">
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
            <div key={i} className="h-7 rounded bg-surface-secondary/50" />
          ))}
        </div>
      )}
    </div>
  )
}
