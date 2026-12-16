import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Bell,
  Calendar as CalIcon,
  Check,
  ChevronDown,
  Clock,
  Link2,
  Lock,
  MapPin,
  Maximize2,
  Plus,
  Repeat,
  Store,
  Text,
  Users,
  X,
  AlertTriangle,
  Sparkles,
  ListTodo,
} from 'lucide-react'
import { Button, SkeletonBar, toast } from '@afterlead/ui'

import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
} from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ConfirmDialog } from '@/components/ui/dialog'
import { useAuth } from '@/auth/auth-context'
import { DatePicker } from '@/components/ui/date-picker'
import '@/components/calendar/event-modal.css'
import { useWritableCalendars } from '@/components/calendar/CalendarCollectionsPanel'
import { COLOUR_HEX_FOR_TONE } from '@/components/calendar/calendar-event-colours'
import { CALENDAR_COLLECTIONS_ENABLED } from '@/lib/calendar-collections-features'
import type { CalendarEventDto, CalendarTone } from '@/lib/calendar-api'
import {
  applySmartTitlePatch,
  dayTimeSlots,
  formatDurationLabel,
  hmToMinutes,
  minutesToHm,
  parseSmartTitle,
} from '@/lib/calendar-smart-title'
import { CALENDAR_TZ, formatTimeHm } from '@/lib/calendar-time'
import { fetchWarehouses } from '@/lib/inventory-api'
import { useI18n } from '@/lib/i18n'
import { fetchTeam, type TeamMember } from '@/lib/team-api'
import { useQueryScope } from '@/lib/use-query-scope'
import { useStoreScope } from '@/lib/use-store-scope'
import { cn } from '@/lib/utils'

/** Phase 2 — hide « Lier à » until linkedType/linkedId migration is applied. */
export const CALENDAR_EVENT_LINK_ENABLED = false

export type EventDraft = {
  title: string
  description: string
  startAt: string
  endAt: string
  allDay: boolean
  calendar: 'personal' | 'team'
  /** User collection id when calendar collections UI is on (mock/API). */
  collectionId?: string | null
  recurrenceFreq: 'none' | 'daily' | 'weekly' | 'monthly' | 'weekdays'
  reminderMinutes: number[]
  colour: CalendarTone
  kind: 'event' | 'task'
  location: string
  visibility: 'private' | 'team'
  attendeeMembershipIds: string[]
  boutiqueId: string | null
  taskDone: boolean
}

const COLOURS: CalendarTone[] = [
  'info',
  'success',
  'warning',
  'critical',
  'violet',
  'caution',
  'neutral',
]

const COLOUR_HEX = COLOUR_HEX_FOR_TONE

const REMINDER_PRESETS = [0, 5, 10, 15, 30, 60, 1440, 2880]

function pad(n: number) {
  return String(n).padStart(2, '0')
}

function toLocalParts(isoOrLocal: string): { dateYmd: string; hm: string } {
  const d = new Date(isoOrLocal)
  if (Number.isNaN(d.getTime())) {
    const [date, time] = isoOrLocal.split('T')
    return { dateYmd: date ?? '', hm: (time ?? '09:00').slice(0, 5) }
  }
  return {
    dateYmd: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    hm: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  }
}

function joinLocal(dateYmd: string, hm: string) {
  return `${dateYmd}T${hm}`
}

function emptyDraft(startIso?: string, endIso?: string): EventDraft {
  const start = startIso ? new Date(startIso) : new Date()
  const end = endIso
    ? new Date(endIso)
    : new Date(start.getTime() + 60 * 60_000)
  const s = toLocalParts(start.toISOString())
  // Prefer local wall clock from the Date object
  const sp = {
    dateYmd: `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`,
    hm: `${pad(start.getHours())}:${pad(start.getMinutes())}`,
  }
  const ep = {
    dateYmd: `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}`,
    hm: `${pad(end.getHours())}:${pad(end.getMinutes())}`,
  }
  void s
  return {
    title: '',
    description: '',
    startAt: joinLocal(sp.dateYmd, sp.hm),
    endAt: joinLocal(ep.dateYmd, ep.hm),
    allDay: false,
    calendar: 'personal',
    collectionId: null,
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
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase()
}

function avatarColor(id: string) {
  const palette = ['#8a63f2', '#2bb3d6', '#46a31c', '#f08c35', '#e0453a', '#d9b400']
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return palette[h % palette.length]!
}

function findConflict(
  events: CalendarEventDto[],
  startAt: string,
  endAt: string,
  excludeId?: string | null,
): CalendarEventDto | null {
  const s = new Date(startAt).getTime()
  const e = new Date(endAt).getTime()
  if (!Number.isFinite(s) || !Number.isFinite(e)) return null
  for (const ev of events) {
    if (excludeId && (ev.id === excludeId || ev.href?.id === excludeId)) continue
    if (ev.allDay) continue
    const es = new Date(ev.start).getTime()
    const ee = ev.end ? new Date(ev.end).getTime() : es + 60 * 60_000
    if (es < e && ee > s) return ev
  }
  return null
}

export function CalendarEventModal({
  open,
  onOpenChange,
  initialStart,
  initialEnd,
  initialTitle,
  editing,
  visibleEvents = [],
  onSave,
  onDelete,
  onDuplicate,
  busy,
  expanded,
  onToggleExpand,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  initialStart?: string
  initialEnd?: string
  initialTitle?: string
  editing?: CalendarEventDto | null
  visibleEvents?: CalendarEventDto[]
  onSave: (draft: EventDraft) => void | Promise<void>
  onDelete?: () => void | Promise<void>
  onDuplicate?: (draft: EventDraft) => void | Promise<void>
  busy?: boolean
  expanded?: boolean
  onToggleExpand?: () => void
}) {
  const { t, locale } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const { boutiques, showSwitcher } = useStoreScope()
  const titleRef = useRef<HTMLInputElement>(null)
  const dateLocale = locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-TN'
  const loc = (locale === 'ar' || locale === 'en' ? locale : 'fr') as 'fr' | 'en' | 'ar'

  const writableCalendars = useWritableCalendars()
  const [draft, setDraft] = useState<EventDraft>(() => emptyDraft(initialStart, initialEnd))
  const [forKey, setForKey] = useState(
    `${open}:${editing?.id ?? initialStart ?? ''}:${initialEnd ?? ''}:${initialTitle ?? ''}`,
  )
  const [memberQ, setMemberQ] = useState('')
  const [memberOpen, setMemberOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [timePop, setTimePop] = useState<'start' | 'end' | null>(null)
  const [rawTitle, setRawTitle] = useState('')

  const key = `${open}:${editing?.id ?? initialStart ?? ''}:${initialEnd ?? ''}:${initialTitle ?? ''}`
  if (forKey !== key) {
    setForKey(key)
    if (editing) {
      const sp = toLocalParts(editing.start)
      const ep = editing.end ? toLocalParts(editing.end) : sp
      // Prefer local Date fields from ISO
      const sd = new Date(editing.start)
      const ed = editing.end ? new Date(editing.end) : new Date(sd.getTime() + 3600_000)
      const startAt = joinLocal(
        `${sd.getFullYear()}-${pad(sd.getMonth() + 1)}-${pad(sd.getDate())}`,
        `${pad(sd.getHours())}:${pad(sd.getMinutes())}`,
      )
      const endAt = joinLocal(
        `${ed.getFullYear()}-${pad(ed.getMonth() + 1)}-${pad(ed.getDate())}`,
        `${pad(ed.getHours())}:${pad(ed.getMinutes())}`,
      )
      void sp
      void ep
      const next: EventDraft = {
        title: editing.title,
        description: editing.description ?? '',
        startAt,
        endAt,
        allDay: editing.allDay,
        calendar: editing.calendar ?? 'personal',
        collectionId: null,
        recurrenceFreq: editing.recurrence?.includes('BYDAY=MO,TU,WE,TH,FR')
          ? 'weekdays'
          : editing.recurrence?.includes('DAILY')
            ? 'daily'
            : editing.recurrence?.includes('WEEKLY')
              ? 'weekly'
              : editing.recurrence?.includes('MONTHLY')
                ? 'monthly'
                : 'none',
        reminderMinutes: editing.reminderMinutes?.length ? [...editing.reminderMinutes] : [],
        colour: editing.colour ?? editing.tone ?? 'info',
        kind: editing.kind ?? 'event',
        location: editing.location ?? '',
        visibility: editing.visibility ?? 'team',
        attendeeMembershipIds: editing.attendeeMembershipIds ?? [],
        boutiqueId: null,
        taskDone: editing.taskDone ?? false,
      }
      setDraft(next)
      setRawTitle(editing.title)
    } else {
      const d = emptyDraft(initialStart, initialEnd)
      if (initialTitle) d.title = initialTitle
      setDraft(d)
      setRawTitle(initialTitle ?? '')
    }
  }

  useEffect(() => {
    if (!CALENDAR_COLLECTIONS_ENABLED || !open || !writableCalendars.length) return
    setDraft((d) => {
      if (d.collectionId) return d
      const match =
        writableCalendars.find((c) => c.legacyKey === d.calendar) ??
        writableCalendars.find((c) => c.legacyKey === 'personal') ??
        writableCalendars[0]
      if (!match) return d
      return { ...d, collectionId: match.id, calendar: match.legacyKey === 'team' ? 'team' : 'personal' }
    })
  }, [open, writableCalendars])

  const teamQ = useQuery({
    queryKey: ['team', scope?.tenantId ?? ''],
    queryFn: () => fetchTeam(token!),
    enabled: !!token && !!scope && open,
  })
  const whQ = useQuery({
    queryKey: ['warehouses', scope?.tenantId ?? ''],
    queryFn: () => fetchWarehouses(token!),
    enabled: !!token && !!scope && open,
  })

  const members = teamQ.data?.members?.filter((m) => !m.disabledAt) ?? []
  const filteredMembers = useMemo(() => {
    const q = memberQ.trim().toLowerCase()
    if (!q) return members
    return members.filter((m) => {
      const name = (m.user.fullName || m.user.email || '').toLowerCase()
      return name.includes(q)
    })
  }, [members, memberQ])

  const startParts = toLocalParts(draft.startAt)
  const endParts = toLocalParts(draft.endAt)
  const durationMin = Math.max(15, hmToMinutes(endParts.hm) - hmToMinutes(startParts.hm) || 60)

  const smart = useMemo(() => parseSmartTitle(rawTitle, new Date()), [rawTitle])

  useEffect(() => {
    if (!open) return
    const patch = parseSmartTitle(rawTitle, new Date())
    if (!patch.dateYmd && !patch.startHm && !patch.durationMinutes && patch.allDay == null) return
    setDraft((d) => {
      const sp = toLocalParts(d.startAt)
      const ep = toLocalParts(d.endAt)
      const next = applySmartTitlePatch(patch, {
        dateYmd: sp.dateYmd,
        startHm: sp.hm,
        endHm: ep.hm,
        allDay: d.allDay,
      })
      return {
        ...d,
        allDay: next.allDay,
        startAt: joinLocal(next.dateYmd, next.startHm),
        endAt: joinLocal(next.dateYmd, next.endHm),
      }
    })
  }, [rawTitle, open])

  const conflict = useMemo(() => {
    if (draft.allDay || draft.kind === 'task') return null
    return findConflict(
      visibleEvents,
      new Date(draft.startAt).toISOString(),
      new Date(draft.endAt).toISOString(),
      editing?.href?.id || editing?.id,
    )
  }, [visibleEvents, draft.startAt, draft.endAt, draft.allDay, draft.kind, editing])

  const canSave = draft.title.trim().length >= 1 || smart.cleanTitle.trim().length >= 1
  const saveDisabledReason = canSave ? undefined : t('calendar.modal.saveDisabled')

  function setStartHm(hm: string) {
    setDraft((d) => {
      const sp = toLocalParts(d.startAt)
      const ep = toLocalParts(d.endAt)
      const dur = Math.max(15, hmToMinutes(ep.hm) - hmToMinutes(sp.hm) || 60)
      return {
        ...d,
        startAt: joinLocal(sp.dateYmd, hm),
        endAt: joinLocal(sp.dateYmd, minutesToHm(hmToMinutes(hm) + dur)),
      }
    })
  }

  function setEndHm(hm: string) {
    setDraft((d) => {
      const sp = toLocalParts(d.startAt)
      let end = hm
      if (hmToMinutes(end) <= hmToMinutes(sp.hm)) {
        end = minutesToHm(hmToMinutes(sp.hm) + 15)
      }
      return { ...d, endAt: joinLocal(sp.dateYmd, end) }
    })
  }

  function setDateYmd(ymd: string) {
    setDraft((d) => {
      const sp = toLocalParts(d.startAt)
      const ep = toLocalParts(d.endAt)
      return {
        ...d,
        startAt: joinLocal(ymd, sp.hm),
        endAt: joinLocal(ymd, ep.hm),
      }
    })
  }

  function shiftAfterConflict() {
    if (!conflict?.end) return
    const end = new Date(conflict.end)
    const sp = toLocalParts(draft.startAt)
    const ep = toLocalParts(draft.endAt)
    const dur = Math.max(15, hmToMinutes(ep.hm) - hmToMinutes(sp.hm) || 60)
    const hm = `${pad(end.getHours())}:${pad(end.getMinutes())}`
    setDraft((d) => ({
      ...d,
      startAt: joinLocal(sp.dateYmd, hm),
      endAt: joinLocal(sp.dateYmd, minutesToHm(hmToMinutes(hm) + dur)),
    }))
  }

  function commitTitle(): string {
    const cleaned = parseSmartTitle(rawTitle, new Date()).cleanTitle.trim()
    return cleaned || rawTitle.trim()
  }

  async function handleSave() {
    const title = commitTitle()
    if (!title) {
      toast.error(t('calendar.modal.saveDisabled'))
      titleRef.current?.focus()
      return
    }
    await onSave({ ...draft, title })
  }

  const dateChipLabel = useMemo(() => {
    const d = new Date(`${startParts.dateYmd}T12:00:00`)
    return new Intl.DateTimeFormat(dateLocale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(d)
  }, [startParts.dateYmd, dateLocale])

  const weekdayName = useMemo(() => {
    const d = new Date(`${startParts.dateYmd}T12:00:00`)
    return new Intl.DateTimeFormat(dateLocale, { weekday: 'long' }).format(d)
  }, [startParts.dateYmd, dateLocale])

  const dayOfMonth = Number(startParts.dateYmd.slice(8, 10))

  const slots = useMemo(() => dayTimeSlots(15), [])

  const highlight = smart.highlight

  return (
    <>
      <Modal open={open} onOpenChange={onOpenChange}>
        <ModalContent
          size={expanded ? 'lg' : 'md'}
          className="ev-modal"
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            requestAnimationFrame(() => titleRef.current?.focus())
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault()
              if (canSave && !busy) void handleSave()
            }
          }}
        >
          <div className="ev-mh">
            {editing ? (
              <span className="me-2 text-[13px] font-semibold text-[color:var(--ev-ink)]"> {/* typography-ignore — event modal mockup */}
                {t('calendar.modal.edit')}
              </span>
            ) : null}
            <div className="ev-seg" role="radiogroup" aria-label={t('calendar.modal.field.kind')}>
              <button
                type="button"
                role="radio"
                className={cn(draft.kind === 'event' && 'on')}
                aria-checked={draft.kind === 'event'}
                onClick={() => setDraft((d) => ({ ...d, kind: 'event' }))}
              >
                <CalIcon className="size-3.5" />
                {t('calendar.modal.kind.event')}
              </button>
              <button
                type="button"
                role="radio"
                className={cn(draft.kind === 'task' && 'on')}
                aria-checked={draft.kind === 'task'}
                onClick={() => setDraft((d) => ({ ...d, kind: 'task', attendeeMembershipIds: [] }))}
              >
                <ListTodo className="size-3.5" />
                {t('calendar.modal.kind.task')}
              </button>
            </div>
            <div className="flex-1" />
            {onToggleExpand ? (
              <button
                type="button"
                className="ev-ib"
                aria-label={t('calendar.modal.expand')}
                onClick={onToggleExpand}
              >
                <Maximize2 className="size-4" />
              </button>
            ) : null}
            <button
              type="button"
              className="ev-ib"
              aria-label={t('calendar.modal.cancel')}
              onClick={() => onOpenChange(false)}
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="ev-title">
            <div className="relative">
              {highlight ? (
                <div className="ev-title-hl" aria-hidden>
                  {rawTitle.slice(0, highlight.start)}
                  <mark>{rawTitle.slice(highlight.start, highlight.end)}</mark>
                  {rawTitle.slice(highlight.end)}
                </div>
              ) : null}
              <input
                ref={titleRef}
                className="ev-title-in"
                value={rawTitle}
                placeholder={t('calendar.modal.titlePlaceholder')}
                onChange={(e) => {
                  setRawTitle(e.target.value)
                  setDraft((d) => ({ ...d, title: e.target.value }))
                }}
                aria-label={t('calendar.modal.field.title')}
              />
              <div className="ev-title-bar" />
            </div>
          </div>
          <div className="ev-hint">
            <Sparkles className="size-3.5" />
            <span>
              {t('calendar.modal.smartHint')}{' '}
              <b>{t('calendar.modal.smartHintEx1')}</b>
              {' '}
              {t('calendar.modal.smartHintOr')}{' '}
              <b>{t('calendar.modal.smartHintEx2')}</b>
            </span>
          </div>

          <ModalBody className="ev-rows !gap-0 !px-0 !py-0">
            {/* When */}
            <div className="ev-row">
              <div className="ev-ic">
                <Clock className="size-4" />
              </div>
              <div>
                <div className="ev-line">
                  <DatePicker
                    value={startParts.dateYmd}
                    onChange={setDateYmd}
                    // typography-ignore — calendar mockup
                    className="!h-[30px] !w-auto !rounded-lg !border-0 !bg-[var(--ev-chip)] !px-2.5 !text-[13px] !font-medium !shadow-none"
                  />
                  <span className="sr-only">{dateChipLabel}</span>

                  {!draft.allDay && draft.kind !== 'task' ? (
                    <>
                      <Popover open={timePop === 'start'} onOpenChange={(o) => setTimePop(o ? 'start' : null)}>
                        <PopoverTrigger asChild>
                          <button type="button" className={cn('ev-chip', timePop === 'start' && 'focus')}>
                            {startParts.hm}
                          </button>
                        </PopoverTrigger>
                        <PopoverContent className="ev-pop w-[200px] p-0" align="start">
                          <div className="ev-pop">
                            {slots.map((hm) => (
                              <button
                                key={hm}
                                type="button"
                                className={cn(hm === startParts.hm && 'on')}
                                onClick={() => {
                                  setStartHm(hm)
                                  setTimePop(null)
                                }}
                              >
                                {hm}
                              </button>
                            ))}
                          </div>
                        </PopoverContent>
                      </Popover>
                      <span className="text-[color:var(--ev-ink3)]" aria-hidden>
                        →
                      </span>
                      <Popover open={timePop === 'end'} onOpenChange={(o) => setTimePop(o ? 'end' : null)}>
                        <PopoverTrigger asChild>
                          <button type="button" className={cn('ev-chip', timePop === 'end' && 'focus')}>
                            {endParts.hm}
                          </button>
                        </PopoverTrigger>
                        <PopoverContent className="ev-pop w-[220px] p-0" align="start">
                          <div className="ev-pop">
                            {slots
                              .filter((hm) => hmToMinutes(hm) > hmToMinutes(startParts.hm))
                              .map((hm) => {
                                const dur = hmToMinutes(hm) - hmToMinutes(startParts.hm)
                                return (
                                  <button
                                    key={hm}
                                    type="button"
                                    className={cn(hm === endParts.hm && 'on')}
                                    onClick={() => {
                                      setEndHm(hm)
                                      setTimePop(null)
                                    }}
                                  >
                                    {hm}
                                    <span className="muted">{formatDurationLabel(dur, loc)}</span>
                                  </button>
                                )
                              })}
                          </div>
                        </PopoverContent>
                      </Popover>
                      <span className="ev-dur">{formatDurationLabel(durationMin, loc)}</span>
                    </>
                  ) : draft.kind === 'task' && !draft.allDay ? (
                    <Popover open={timePop === 'start'} onOpenChange={(o) => setTimePop(o ? 'start' : null)}>
                      <PopoverTrigger asChild>
                        <button type="button" className="ev-chip">
                          {t('calendar.modal.due')} · {startParts.hm}
                        </button>
                      </PopoverTrigger>
                      <PopoverContent className="ev-pop w-[200px] p-0" align="start">
                        <div className="ev-pop">
                          {slots.map((hm) => (
                            <button
                              key={hm}
                              type="button"
                              className={cn(hm === startParts.hm && 'on')}
                              onClick={() => {
                                setStartHm(hm)
                                setTimePop(null)
                              }}
                            >
                              {hm}
                            </button>
                          ))}
                        </div>
                      </PopoverContent>
                    </Popover>
                  ) : null}

                  <span className="ev-sw">
                    {t('calendar.allDay')}
                    <button
                      type="button"
                      className={cn('ev-tog', draft.allDay && 'on')}
                      aria-pressed={draft.allDay}
                      aria-label={t('calendar.modal.field.allDay')}
                      onClick={() => setDraft((d) => ({ ...d, allDay: !d.allDay }))}
                    />
                  </span>
                </div>

                <div className="ev-line mt-1.5">
                  <Popover>
                    <PopoverTrigger asChild>
                      <button type="button" className="ev-chip ghost">
                        <Repeat className="size-3.5" />
                        {t(`calendar.modal.recurrence.${draft.recurrenceFreq}` as 'calendar.modal.recurrence.none')}
                        <ChevronDown className="size-3.5" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="ev-pop w-[260px] p-0" align="start">
                      <div className="ev-pop">
                        {(
                          [
                            ['none', t('calendar.modal.recurrence.none')],
                            ['daily', t('calendar.modal.recurrence.daily')],
                            ['weekly', t('calendar.modal.recurrence.weeklyDay', { day: weekdayName })],
                            ['weekdays', t('calendar.modal.recurrence.weekdays')],
                            ['monthly', t('calendar.modal.recurrence.monthlyDay', { n: dayOfMonth })],
                          ] as const
                        ).map(([freq, label]) => (
                          <button
                            key={freq}
                            type="button"
                            className={cn(draft.recurrenceFreq === freq && 'on')}
                            onClick={() => setDraft((d) => ({ ...d, recurrenceFreq: freq }))}
                          >
                            {draft.recurrenceFreq === freq ? <Check className="size-3.5" /> : <span className="w-3.5" />}
                            {label}
                          </button>
                        ))}
                      </div>
                    </PopoverContent>
                  </Popover>
                  <span className="ev-chip ghost" title={CALENDAR_TZ}>
                    {CALENDAR_TZ}
                  </span>
                </div>

                {conflict ? (
                  <div className="ev-warn" role="status">
                    <AlertTriangle className="size-3.5 shrink-0" />
                    <span>
                      {t('calendar.modal.conflict', {
                        title: conflict.title,
                        range: `${formatTimeHm(new Date(conflict.start), dateLocale)}${
                          conflict.end ? ` – ${formatTimeHm(new Date(conflict.end), dateLocale)}` : ''
                        }`,
                      })}
                    </span>
                    <button type="button" onClick={shiftAfterConflict}>
                      {t('calendar.modal.shiftAfter')}
                    </button>
                  </div>
                ) : null}

                {draft.kind === 'task' ? (
                  <label className="ev-line mt-1.5 text-[13px] text-[color:var(--ev-ink2)]"> {/* typography-ignore — event modal mockup */}
                    <input
                      type="checkbox"
                      className="size-4 rounded"
                      checked={draft.taskDone}
                      onChange={(e) => setDraft((d) => ({ ...d, taskDone: e.target.checked }))}
                    />
                    {t('calendar.modal.taskDone')}
                  </label>
                ) : null}
              </div>
            </div>

            {/* Participants (events only) */}
            {draft.kind !== 'task' ? (
              <div className="ev-row">
                <div className="ev-ic">
                  <Users className="size-4" />
                </div>
                <div className="ev-line">
                  {draft.attendeeMembershipIds.map((id) => {
                    const m = members.find((x) => x.id === id)
                    const name = m?.user.fullName || m?.user.email || id
                    return (
                      <span key={id} className="ev-chip">
                        <span className="ev-av" style={{ background: avatarColor(id) }}>
                          {initials(name)}
                        </span>
                        {name}
                        <button
                          type="button"
                          className="x"
                          aria-label={t('calendar.modal.removeAttendee')}
                          onClick={() =>
                            setDraft((d) => ({
                              ...d,
                              attendeeMembershipIds: d.attendeeMembershipIds.filter((x) => x !== id),
                            }))
                          }
                        >
                          <X className="size-3.5" />
                        </button>
                      </span>
                    )
                  })}
                  <Popover open={memberOpen} onOpenChange={setMemberOpen}>
                    <PopoverTrigger asChild>
                      <button type="button" className="ev-chip ghost">
                        <Plus className="size-3.5" />
                        {t('calendar.modal.addAttendee')}
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="w-64 p-2" align="start">
                      <input
                        className="mb-2 h-8 w-full rounded-lg border border-surface-border bg-surface-1 px-2 text-body-sm"
                        placeholder={t('calendar.search.placeholder')}
                        value={memberQ}
                        onChange={(e) => setMemberQ(e.target.value)}
                        autoFocus
                      />
                      <div className="max-h-48 overflow-auto">
                        {teamQ.isPending ? (
                          <div className="flex flex-col gap-2 p-1">
                            <SkeletonBar className="h-7 w-full" />
                            <SkeletonBar className="h-7 w-full" />
                            <SkeletonBar className="h-7 w-3/4" />
                          </div>
                        ) : (
                          filteredMembers.map((m: TeamMember) => {
                            const name = m.user.fullName || m.user.email
                            const on = draft.attendeeMembershipIds.includes(m.id)
                            return (
                              <button
                                key={m.id}
                                type="button"
                                className={cn(
                                  'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-body-sm hover:bg-surface-2',
                                  on && 'bg-surface-2',
                                )}
                                onClick={() => {
                                  setDraft((d) => ({
                                    ...d,
                                    attendeeMembershipIds: on
                                      ? d.attendeeMembershipIds.filter((x) => x !== m.id)
                                      : [...d.attendeeMembershipIds, m.id],
                                  }))
                                }}
                              >
                                <span className="ev-av" style={{ background: avatarColor(m.id) }}>
                                  {initials(name)}
                                </span>
                                <span className="min-w-0 flex-1 truncate">{name}</span>
                                {on ? <Check className="size-3.5" /> : null}
                              </button>
                            )
                          })
                        )}
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
            ) : null}

            {/* Reminders */}
            <div className="ev-row">
              <div className="ev-ic">
                <Bell className="size-4" />
              </div>
              <div className="ev-line">
                {draft.reminderMinutes.map((n) => (
                  <span key={n} className="ev-chip">
                    {n < 60
                      ? t('calendar.modal.reminder.m', { n })
                      : n % 1440 === 0
                        ? t('calendar.modal.reminder.d', { n: n / 1440 })
                        : t('calendar.modal.reminder.h', { n: n / 60 })}
                    <button
                      type="button"
                      className="x"
                      aria-label={t('calendar.modal.removeReminder')}
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          reminderMinutes: d.reminderMinutes.filter((x) => x !== n),
                        }))
                      }
                    >
                      <X className="size-3.5" />
                    </button>
                  </span>
                ))}
                <Popover>
                  <PopoverTrigger asChild>
                    <button type="button" className="ev-chip ghost">
                      <Plus className="size-3.5" />
                      {t('calendar.modal.addReminder')}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="ev-pop w-[220px] p-0" align="start">
                    <div className="ev-pop">
                      {REMINDER_PRESETS.filter((n) => n > 0 && !draft.reminderMinutes.includes(n)).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            setDraft((d) => ({
                              ...d,
                              reminderMinutes: [...d.reminderMinutes, n].sort((a, b) => a - b),
                            }))
                          }
                        >
                          {n < 60
                            ? t('calendar.modal.reminder.m', { n })
                            : n % 1440 === 0
                              ? t('calendar.modal.reminder.d', { n: n / 1440 })
                              : t('calendar.modal.reminder.h', { n: n / 60 })}
                        </button>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            {/* Link — phase 2 */}
            {CALENDAR_EVENT_LINK_ENABLED ? (
              <div className="ev-row">
                <div className="ev-ic">
                  <Link2 className="size-4" />
                </div>
                <div className="ev-line">
                  <button type="button" className="ev-chip ghost" disabled>
                    <Plus className="size-3.5" />
                    {t('calendar.modal.linkPlaceholder')}
                  </button>
                </div>
              </div>
            ) : null}

            {/* Location */}
            <div className="ev-row">
              <div className="ev-ic">
                <MapPin className="size-4" />
              </div>
              <div className="ev-line w-full">
                <input
                  className="ev-place"
                  value={draft.location}
                  placeholder={t('calendar.modal.locationPlaceholder')}
                  onChange={(e) => setDraft((d) => ({ ...d, location: e.target.value }))}
                />
                {(whQ.data ?? []).slice(0, 3).map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className="ev-chip ghost"
                    onClick={() => setDraft((d) => ({ ...d, location: w.name }))}
                  >
                    {w.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Notes */}
            <div className="ev-row">
              <div className="ev-ic">
                <Text className="size-4" />
              </div>
              <textarea
                className="ev-notes"
                rows={2}
                value={draft.description}
                placeholder={t('calendar.modal.notesPlaceholder')}
                onChange={(e) => {
                  setDraft((d) => ({ ...d, description: e.target.value }))
                  e.target.style.height = 'auto'
                  e.target.style.height = `${e.target.scrollHeight}px`
                }}
              />
            </div>

            <div className="ev-sep" />

            {/* Calendar + colour + visibility */}
            <div className="ev-row">
              <div className="ev-ic">
                <CalIcon className="size-4" />
              </div>
              <div className="ev-line">
                <Popover>
                  <PopoverTrigger asChild>
                    <button type="button" className="ev-chip">
                      <span
                        className="ev-dot"
                        style={{
                          background:
                            (CALENDAR_COLLECTIONS_ENABLED &&
                              writableCalendars.find((c) => c.id === draft.collectionId)?.color) ||
                            COLOUR_HEX[draft.colour],
                        }}
                      />
                      {CALENDAR_COLLECTIONS_ENABLED && draft.collectionId
                        ? writableCalendars.find((c) => c.id === draft.collectionId)?.name ??
                          (draft.calendar === 'team'
                            ? t('calendar.source.team')
                            : t('calendar.source.personal'))
                        : draft.calendar === 'team'
                          ? t('calendar.source.team')
                          : t('calendar.source.personal')}
                      <ChevronDown className="size-3.5 opacity-60" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="ev-pop w-[220px] p-0" align="start">
                    <div className="ev-pop">
                      {CALENDAR_COLLECTIONS_ENABLED && writableCalendars.length
                        ? writableCalendars.map((c) => {
                            const label =
                              c.legacyKey === 'personal'
                                ? t('calendar.source.personal')
                                : c.legacyKey === 'team'
                                  ? t('calendar.source.team')
                                  : c.name
                            return (
                              <button
                                key={c.id}
                                type="button"
                                className={cn(draft.collectionId === c.id && 'on')}
                                onClick={() =>
                                  setDraft((d) => ({
                                    ...d,
                                    collectionId: c.id,
                                    calendar: c.legacyKey === 'team' ? 'team' : 'personal',
                                    visibility:
                                      c.visibility === 'PRIVATE'
                                        ? 'private'
                                        : d.visibility === 'private'
                                          ? 'team'
                                          : d.visibility,
                                  }))
                                }
                              >
                                <span
                                  className="me-2 inline-block size-2.5 rounded-full"
                                  style={{ background: c.color }}
                                />
                                {label}
                              </button>
                            )
                          })
                        : (
                          <>
                            <button
                              type="button"
                              className={cn(draft.calendar === 'personal' && 'on')}
                              onClick={() => setDraft((d) => ({ ...d, calendar: 'personal' }))}
                            >
                              {t('calendar.source.personal')}
                            </button>
                            <button
                              type="button"
                              className={cn(draft.calendar === 'team' && 'on')}
                              onClick={() => setDraft((d) => ({ ...d, calendar: 'team' }))}
                            >
                              {t('calendar.source.team')}
                            </button>
                          </>
                          )}
                    </div>
                  </PopoverContent>
                </Popover>
                <span className="ev-swatches">
                  {COLOURS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={cn(draft.colour === c && 'on')}
                      style={{ background: COLOUR_HEX[c], color: COLOUR_HEX[c] }}
                      aria-label={c}
                      onClick={() => setDraft((d) => ({ ...d, colour: c }))}
                    />
                  ))}
                </span>
                <Popover>
                  <PopoverTrigger asChild>
                    <button type="button" className="ev-chip ghost ms-auto">
                      {draft.visibility === 'private' ? (
                        <Lock className="size-3.5" />
                      ) : (
                        <Users className="size-3.5" />
                      )}
                      {draft.visibility === 'private'
                        ? t('calendar.modal.visibility.private')
                        : t('calendar.modal.visibility.team')}
                      <ChevronDown className="size-3.5" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="ev-pop w-[220px] p-0" align="end">
                    <div className="ev-pop">
                      <button
                        type="button"
                        className={cn(draft.visibility === 'team' && 'on')}
                        onClick={() => setDraft((d) => ({ ...d, visibility: 'team' }))}
                      >
                        {t('calendar.modal.visibility.team')}
                      </button>
                      <button
                        type="button"
                        className={cn(draft.visibility === 'private' && 'on')}
                        onClick={() => setDraft((d) => ({ ...d, visibility: 'private' }))}
                      >
                        {t('calendar.modal.visibility.private')}
                      </button>
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            {showSwitcher ? (
              <div className="ev-row pt-0">
                <div className="ev-ic">
                  <Store className="size-4" />
                </div>
                <div className="ev-line">
                  <Popover>
                    <PopoverTrigger asChild>
                      <button type="button" className="ev-chip ghost">
                        {draft.boutiqueId
                          ? boutiques.find((b) => b.id === draft.boutiqueId)?.name ??
                            t('calendar.modal.allBoutiques')
                          : t('calendar.modal.allBoutiques')}
                        <ChevronDown className="size-3.5" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="ev-pop w-[240px] p-0" align="start">
                      <div className="ev-pop">
                        <button
                          type="button"
                          className={cn(!draft.boutiqueId && 'on')}
                          onClick={() => setDraft((d) => ({ ...d, boutiqueId: null }))}
                        >
                          {t('calendar.modal.allBoutiques')}
                        </button>
                        {boutiques.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            className={cn(draft.boutiqueId === b.id && 'on')}
                            onClick={() => setDraft((d) => ({ ...d, boutiqueId: b.id }))}
                          >
                            {b.name}
                          </button>
                        ))}
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
            ) : null}
          </ModalBody>

          <ModalFooter
            hint={
              <span className="ev-foot-hint">
                <kbd>⌘</kbd>
                <kbd>↵</kbd> {t('calendar.modal.kbdSave')} · <kbd>Esc</kbd> {t('calendar.modal.kbdClose')}
              </span>
            }
          >
            {editing && onDelete ? (
              <Button
                type="button"
                variant="tertiary"
                className="text-critical"
                onClick={() => setConfirmDelete(true)}
              >
                {t('calendar.modal.delete')}
              </Button>
            ) : null}
            {editing && onDuplicate ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => void onDuplicate({ ...draft, title: commitTitle() })}
              >
                {t('calendar.modal.duplicate')}
              </Button>
            ) : null}
            <div className="ms-auto flex items-center gap-2">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
                {t('calendar.modal.cancel')}
              </Button>
              <Button
                type="button"
                variant="primary"
                loading={busy}
                disabled={!canSave}
                disabledReason={saveDisabledReason}
                onClick={() => void handleSave()}
              >
                {t('calendar.modal.save')}
              </Button>
            </div>
          </ModalFooter>
        </ModalContent>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t('calendar.modal.deleteConfirmTitle')}
        description={t('calendar.modal.deleteConfirmBody')}
        confirmLabel={t('calendar.modal.delete')}
        cancelLabel={t('calendar.modal.cancel')}
        destructive
        onConfirm={() => {
          setConfirmDelete(false)
          void onDelete?.()
        }}
      />
    </>
  )
}
