import { randomUUID } from 'crypto'

import { Injectable, NotFoundException } from '@nestjs/common'
import { MembershipRole, Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { buildRRule, expandOccurrences } from './calendar-rrule'
import {
  CALENDAR_SOURCES,
  SOURCE_TONE,
  type CalendarEventDto,
  type CalendarRangeResponse,
  type CalendarSource,
  type CalendarTone,
} from './calendar.types'

const TZ = 'Africa/Tunis'

function orderNum(externalNumber: string | null | undefined, fallbackId: string): string {
  const raw = (externalNumber ?? '').replace(/^#/, '').trim()
  return raw ? `#${raw}` : fallbackId.slice(0, 8)
}

/** Fixed Gregorian Tunisian public holidays (month-day). Lunar ones are NOT hardcoded. */
const GREGORIAN_HOLIDAYS: Array<{ md: string; title: string }> = [
  { md: '01-01', title: 'Nouvel An' },
  { md: '01-14', title: 'Fête de la Révolution' },
  { md: '03-20', title: 'Fête de l’Indépendance' },
  { md: '04-09', title: 'Journée des Martyrs' },
  { md: '05-01', title: 'Fête du Travail' },
  { md: '07-25', title: 'Fête de la République' },
  { md: '08-13', title: 'Fête de la Femme' },
  { md: '10-15', title: 'Fête de l’Évacuation' },
]

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  return v.filter((x): x is string => typeof x === 'string')
}

function asNumberArray(v: unknown): number[] {
  if (!Array.isArray(v)) return []
  return v.filter((x): x is number => typeof x === 'number' && Number.isFinite(x))
}

function parseSources(raw?: string): CalendarSource[] {
  if (!raw?.trim()) return [...CALENDAR_SOURCES]
  const set = new Set(
    raw
      .split(',')
      .map((s) => s.trim())
      .filter((s): s is CalendarSource => (CALENDAR_SOURCES as readonly string[]).includes(s)),
  )
  return set.size ? [...set] : [...CALENDAR_SOURCES]
}

@Injectable()
export class CalendarService {
  constructor(private readonly prisma: PrismaService) {}

  async getRange(input: {
    tenantId: string
    from: Date
    to: Date
    sources?: string
    actorUserId: string
    actorRole: MembershipRole | null
    boutiqueIds: string[] | null
    membershipId: string | null
  }): Promise<CalendarRangeResponse> {
    const sources = parseSources(input.sources)
    const isAdmin =
      input.actorRole === MembershipRole.OWNER || input.actorRole === MembershipRole.TENANT_ADMIN

    const settings = await this.prisma.tenantConfirmationSettings.findUnique({
      where: { tenantId: input.tenantId },
      select: { workdayStart: true, workdayEnd: true, workDays: true, closedDates: true },
    })
    const workDays = Array.isArray(settings?.workDays)
      ? (settings!.workDays as string[])
      : ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']

    const events: CalendarEventDto[] = []
    const boutiqueFilter =
      input.boutiqueIds == null
        ? undefined
        : input.boutiqueIds.length === 0
          ? { boutiqueId: { in: [] as string[] } }
          : { OR: [{ boutiqueId: { in: input.boutiqueIds } }, { boutiqueId: null }] }

    // Soft-fail per source so a missing CalendarHoliday table (or one bad query)
    // never empties the whole calendar.
    const jobs: Array<Promise<void>> = []
    if (sources.includes('callbacks')) {
      jobs.push(this.pushCallbacks(events, input, boutiqueFilter, isAdmin).catch(() => undefined))
    }
    if (sources.includes('deliveries')) {
      jobs.push(this.pushDeliveries(events, input, boutiqueFilter).catch(() => undefined))
    }
    if (sources.includes('pickups')) {
      jobs.push(this.pushPickups(events, input).catch(() => undefined))
    }
    if (sources.includes('handouts')) {
      jobs.push(this.pushHandouts(events, input, isAdmin).catch(() => undefined))
    }
    if (sources.includes('purchases')) {
      jobs.push(this.pushPurchases(events, input).catch(() => undefined))
    }
    if (sources.includes('expenses')) {
      jobs.push(this.pushExpenses(events, input).catch(() => undefined))
    }
    if (sources.includes('closed')) {
      jobs.push(this.pushClosed(events, input, settings?.closedDates ?? []).catch(() => undefined))
    }
    if (sources.includes('personal') || sources.includes('team')) {
      jobs.push(this.pushManual(events, input, sources, isAdmin).catch(() => undefined))
    }
    await Promise.all(jobs)

    events.sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title))

    return {
      from: input.from.toISOString(),
      to: input.to.toISOString(),
      timezone: TZ,
      events,
      callHours: {
        start: settings?.workdayStart ?? '09:00',
        end: settings?.workdayEnd ?? '18:00',
        workDays,
      },
      sources,
    }
  }

  private async pushCallbacks(
    events: CalendarEventDto[],
    input: {
      tenantId: string
      from: Date
      to: Date
      actorUserId: string
      actorRole: MembershipRole | null
    },
    boutiqueFilter: Prisma.OrderWhereInput | undefined,
    isAdmin: boolean,
  ) {
    const agentScope: Prisma.OrderWhereInput | undefined =
      !isAdmin && input.actorRole === MembershipRole.AGENT
        ? {
            OR: [
              { assignedUserId: input.actorUserId },
              { confirmationAttempts: { some: { agentUserId: input.actorUserId } } },
            ],
          }
        : undefined
    const where: Prisma.OrderWhereInput = {
      tenantId: input.tenantId,
      isCod: true,
      unreachableAt: null,
      status: { in: ['PENDING', 'POSTPONED'] },
      AND: [
        ...(boutiqueFilter ? [boutiqueFilter] : []),
        ...(agentScope ? [agentScope] : []),
        {
          OR: [
            { callbackAt: { gte: input.from, lte: input.to } },
            // POSTPONED / due without a clock still belong on the calendar (place today).
            { callbackAt: null, status: 'POSTPONED' },
          ],
        },
      ],
    }
    const rows = await this.prisma.order.findMany({
      where,
      select: {
        id: true,
        externalNumber: true,
        customerName: true,
        customerPhone: true,
        total: true,
        currency: true,
        callbackAt: true,
        updatedAt: true,
        _count: { select: { confirmationAttempts: true } },
      },
      take: 500,
      orderBy: [{ callbackAt: 'asc' }, { updatedAt: 'desc' }],
    })
    const todayParts = new Date().toLocaleDateString('en-CA', { timeZone: TZ }).split('-').map(Number)
    const [ty, tm, td] = todayParts as [number, number, number]
    const todayStart = new Date(Date.UTC(ty, tm - 1, td, 8, 30, 0)) // 09:30 Tunis
    const todayInRange = todayStart >= input.from && todayStart <= input.to
    for (const r of rows) {
      let start = r.callbackAt
      if (!start) {
        if (!todayInRange) continue
        start = todayStart
      } else if (start < input.from || start > input.to) {
        continue
      }
      const end = new Date(start.getTime() + 30 * 60_000)
      const num = orderNum(r.externalNumber, r.id)
      const attempts = r._count.confirmationAttempts
      events.push({
        id: `cb:${r.id}`,
        source: 'callbacks',
        tone: SOURCE_TONE.callbacks,
        title: `Rappeler ${num} · ${r.customerName || '—'}`,
        start: start.toISOString(),
        end: end.toISOString(),
        allDay: false,
        href: { kind: 'order', id: r.id },
        meta: {
          orderId: r.id,
          action: 'call',
          phone: r.customerPhone,
          attempts,
          total: r.total != null ? Number(r.total) : null,
          currency: r.currency ?? 'TND',
          subtitle: attempts > 0 ? `${attempts}ᵉ tentative` : 'À rappeler',
        },
      })
    }
  }

  private async pushDeliveries(
    events: CalendarEventDto[],
    input: { tenantId: string; from: Date; to: Date },
    boutiqueFilter: Prisma.OrderWhereInput | undefined,
  ) {
    const rows = await this.prisma.order.findMany({
      where: {
        tenantId: input.tenantId,
        deliveryNotBefore: { gte: input.from, lte: input.to },
        status: { notIn: ['CANCELLED', 'RETURNED'] },
        ...boutiqueFilter,
      },
      select: { id: true, externalNumber: true, deliveryNotBefore: true, customerName: true },
      take: 500,
    })
    for (const r of rows) {
      if (!r.deliveryNotBefore) continue
      const num = orderNum(r.externalNumber, r.id)
      const day = r.deliveryNotBefore.toISOString().slice(0, 10)
      const [, mm, dd] = day.split('-')
      events.push({
        id: `del:${r.id}`,
        source: 'deliveries',
        tone: SOURCE_TONE.deliveries,
        title: `${num} · livrer à partir du ${Number(dd)}/${Number(mm)}`,
        start: r.deliveryNotBefore.toISOString(),
        end: null,
        allDay: true,
        href: { kind: 'order', id: r.id },
        meta: { customerName: r.customerName },
      })
    }
  }

  private async pushPickups(
    events: CalendarEventDto[],
    input: { tenantId: string; from: Date; to: Date },
  ) {
    const rows = await this.prisma.shippingManifest.findMany({
      where: {
        tenantId: input.tenantId,
        OR: [
          { pickupDate: { gte: input.from, lte: input.to } },
          // Open manifests without pickupDate still show on createdAt day.
          {
            pickupDate: null,
            status: 'OPEN',
            createdAt: { gte: input.from, lte: input.to },
          },
        ],
      },
      select: {
        id: true,
        code: true,
        pickupDate: true,
        createdAt: true,
        courierLabel: true,
        carrierAccount: { select: { name: true, carrierKey: true } },
        _count: { select: { items: true } },
      },
      take: 200,
    })
    for (const r of rows) {
      const when = r.pickupDate ?? r.createdAt
      const carrier =
        r.carrierAccount?.name || r.carrierAccount?.carrierKey || r.courierLabel || 'Transporteur'
      const n = r._count.items
      // Date-only midnight UTC → all-day; timed pickup → 1 h block.
      const hasClock =
        r.pickupDate != null &&
        (r.pickupDate.getUTCHours() !== 0 ||
          r.pickupDate.getUTCMinutes() !== 0 ||
          r.pickupDate.getUTCSeconds() !== 0)
      const start = hasClock
        ? when
        : // Default afternoon pickup slot when only a date is known.
          new Date(Date.UTC(when.getUTCFullYear(), when.getUTCMonth(), when.getUTCDate(), 13, 0, 0))
      const end = new Date(start.getTime() + 60 * 60_000)
      events.push({
        id: `pk:${r.id}`,
        source: 'pickups',
        tone: SOURCE_TONE.pickups,
        title: `Ramassage ${carrier}`,
        start: start.toISOString(),
        end: end.toISOString(),
        allDay: false,
        href: { kind: 'manifest', id: r.id },
        meta: {
          parcels: n,
          code: r.code,
          subtitle: `${n} colis · ${r.code}`,
        },
      })
    }
  }

  private async pushHandouts(
    events: CalendarEventDto[],
    input: {
      tenantId: string
      from: Date
      to: Date
      actorUserId: string
      actorRole: MembershipRole | null
    },
    isAdmin: boolean,
  ) {
    // In-range handouts (OPEN or CLOSED) + OPEN overdue before the window.
    const where: Prisma.WmsHandoutWhereInput = {
      tenantId: input.tenantId,
      OR: [
        { shiftDate: { gte: input.from, lte: input.to } },
        { status: 'OPEN', shiftDate: { lt: input.from } },
      ],
    }
    if (!isAdmin && input.actorRole === MembershipRole.PREPARATEUR) {
      where.workerUserId = input.actorUserId
    }
    const rows = await this.prisma.wmsHandout.findMany({
      where,
      select: {
        id: true,
        shiftDate: true,
        shift: true,
        status: true,
        workerUserId: true,
        _count: { select: { lines: true } },
      },
      take: 300,
    })
    const workerIds = [...new Set(rows.map((r) => r.workerUserId))]
    const workers = workerIds.length
      ? await this.prisma.user.findMany({
          where: {
            id: { in: workerIds },
            memberships: { some: { tenantId: input.tenantId } },
          },
          select: { id: true, fullName: true },
        })
      : []
    const nameById = new Map(workers.map((w) => [w.id, w.fullName || '—']))
    const todayKey = new Date().toLocaleDateString('en-CA', { timeZone: TZ })
    const monthsFr = [
      'janv.',
      'févr.',
      'mars',
      'avr.',
      'mai',
      'juin',
      'juil.',
      'août',
      'sept.',
      'oct.',
      'nov.',
      'déc.',
    ]
    for (const r of rows) {
      const name = nameById.get(r.workerUserId) || '—'
      const shiftLabel = r.shift === 'afternoon' ? 'Après-midi' : 'Matin'
      const y = r.shiftDate.getUTCFullYear()
      const m = r.shiftDate.getUTCMonth()
      const d = r.shiftDate.getUTCDate()
      const startH = r.shift === 'afternoon' ? 14 : 9
      const endH = r.shift === 'afternoon' ? 17 : 12
      const start = new Date(Date.UTC(y, m, d, startH - 1, 0, 0))
      const end = new Date(Date.UTC(y, m, d, endH - 1, 0, 0))
      const shiftKey = r.shiftDate.toISOString().slice(0, 10)
      const placeStart =
        start < input.from
          ? new Date(
              Date.UTC(
                input.from.getUTCFullYear(),
                input.from.getUTCMonth(),
                input.from.getUTCDate(),
                startH - 1,
                0,
                0,
              ),
            )
          : start
      const placeEnd = new Date(placeStart.getTime() + (end.getTime() - start.getTime()))
      const overdue = r.status === 'OPEN' && shiftKey < todayKey
      const sinceLabel = overdue
        ? `depuis ${Number(shiftKey.slice(8, 10))} ${monthsFr[Number(shiftKey.slice(5, 7)) - 1]} · à clôturer`
        : `${shiftLabel} · ${r._count.lines} u`
      events.push({
        id: `ho:${r.id}`,
        source: 'handouts',
        tone: SOURCE_TONE.handouts,
        title: `Dotation · ${name}`,
        start: placeStart.toISOString(),
        end: placeEnd.toISOString(),
        allDay: false,
        href: { kind: 'handout', id: r.id },
        meta: {
          overdue,
          shift: r.shift,
          workerName: name,
          subtitle: sinceLabel,
          units: r._count.lines,
          status: r.status,
        },
      })
    }
  }

  private async pushPurchases(
    events: CalendarEventDto[],
    input: { tenantId: string; from: Date; to: Date },
  ) {
    const rows = await this.prisma.financePurchase.findMany({
      where: {
        tenantId: input.tenantId,
        expectedAt: { gte: input.from, lte: input.to },
        status: { notIn: ['CANCELLED'] },
        deletedAt: null,
      },
      select: {
        id: true,
        number: true,
        expectedAt: true,
        supplier: { select: { name: true } },
      },
      take: 200,
    })
    for (const r of rows) {
      if (!r.expectedAt) continue
      const po = r.number ? `#${r.number}` : r.id.slice(0, 8)
      events.push({
        id: `po:${r.id}`,
        source: 'purchases',
        tone: SOURCE_TONE.purchases,
        title: `Achat ${po} · ${r.supplier?.name || '—'}`,
        start: r.expectedAt.toISOString(),
        end: null,
        allDay: true,
        href: { kind: 'purchase', id: r.id },
      })
    }
  }

  private async pushExpenses(
    events: CalendarEventDto[],
    input: { tenantId: string; from: Date; to: Date },
  ) {
    const rows = await this.prisma.financeRecurringExpense.findMany({
      where: {
        tenantId: input.tenantId,
        nextRunAt: { gte: input.from, lte: input.to },
        active: true,
        deletedAt: null,
      },
      select: { id: true, note: true, supplier: true, nextRunAt: true, amountMillimes: true },
      take: 200,
    })
    for (const r of rows) {
      const tnd = (Number(r.amountMillimes) / 1000).toLocaleString('fr-TN', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 3,
      })
      const label = r.note?.trim() || r.supplier?.trim() || 'Dépense'
      events.push({
        id: `ex:${r.id}`,
        source: 'expenses',
        tone: SOURCE_TONE.expenses,
        title: `${label} · ${tnd} TND`,
        start: r.nextRunAt.toISOString(),
        end: null,
        allDay: true,
        href: { kind: 'expense', id: r.id },
      })
    }
  }

  private async pushClosed(
    events: CalendarEventDto[],
    input: { tenantId: string; from: Date; to: Date },
    closedDatesJson: unknown,
  ) {
    const seen = new Set<string>()

    // Prefer DB holidays when the migration is applied; otherwise in-memory Gregorian list.
    try {
      await this.ensureGregorianHolidays(input.tenantId, input.from, input.to)
      const holidays = await this.prisma.calendarHoliday.findMany({
        where: {
          tenantId: input.tenantId,
          date: { gte: input.from, lte: input.to },
        },
        select: { id: true, date: true, title: true },
      })
      for (const h of holidays) {
        const key = h.date.toISOString().slice(0, 10)
        seen.add(key)
        events.push({
          id: `hol:${h.id}`,
          source: 'closed',
          tone: SOURCE_TONE.closed,
          title: h.title,
          start: h.date.toISOString(),
          end: null,
          allDay: true,
        })
      }
    } catch {
      const y0 = input.from.getUTCFullYear()
      const y1 = input.to.getUTCFullYear()
      for (let y = y0; y <= y1; y++) {
        for (const h of GREGORIAN_HOLIDAYS) {
          const dt = new Date(`${y}-${h.md}T00:00:00.000Z`)
          if (dt < input.from || dt > input.to) continue
          const key = `${y}-${h.md}`
          seen.add(key)
          events.push({
            id: `hol-mem:${key}`,
            source: 'closed',
            tone: SOURCE_TONE.closed,
            title: h.title,
            start: dt.toISOString(),
            end: null,
            allDay: true,
          })
        }
      }
    }

    const closed = Array.isArray(closedDatesJson)
      ? (closedDatesJson as string[]).filter((d) => typeof d === 'string')
      : []
    for (const d of closed) {
      const dt = new Date(`${d}T00:00:00.000Z`)
      if (Number.isNaN(dt.getTime()) || dt < input.from || dt > input.to) continue
      if (seen.has(d)) continue
      events.push({
        id: `cd:${d}`,
        source: 'closed',
        tone: SOURCE_TONE.closed,
        title: 'Jour fermé',
        start: dt.toISOString(),
        end: null,
        allDay: true,
      })
    }
  }

  /** Prefill fixed Gregorian holidays for years overlapping the range (idempotent). */
  private async ensureGregorianHolidays(tenantId: string, from: Date, to: Date) {
    const y0 = from.getUTCFullYear()
    const y1 = to.getUTCFullYear()
    const rows: Prisma.CalendarHolidayCreateManyInput[] = []
    for (let y = y0; y <= y1; y++) {
      for (const h of GREGORIAN_HOLIDAYS) {
        rows.push({
          id: randomUUID(),
          tenantId,
          date: new Date(`${y}-${h.md}T00:00:00.000Z`),
          title: h.title,
          kind: 'public',
          lunar: false,
        })
      }
    }
    if (!rows.length) return
    try {
      await this.prisma.calendarHoliday.createMany({ data: rows, skipDuplicates: true })
    } catch {
      /* table not migrated yet */
    }
  }

  private async pushManual(
    events: CalendarEventDto[],
    input: {
      tenantId: string
      from: Date
      to: Date
      actorUserId: string
      membershipId: string | null
    },
    sources: CalendarSource[],
    isAdmin: boolean,
  ) {
    try {
      const calendars: string[] = []
      if (sources.includes('personal')) calendars.push('personal')
      if (sources.includes('team')) calendars.push('team')
      if (!calendars.length) return

      const rows = await this.prisma.calendarEvent.findMany({
        where: {
          tenantId: input.tenantId,
          deletedAt: null,
          calendar: { in: calendars },
          OR: [
            { startAt: { gte: input.from, lte: input.to } },
            { endAt: { gte: input.from, lte: input.to } },
            { AND: [{ startAt: { lte: input.from } }, { endAt: { gte: input.to } }] },
            { recurrence: { not: null } },
          ],
        },
        take: 500,
      })

      for (const r of rows) {
        const attendees = asStringArray(r.attendeeMembershipIds)
        const isCreator = r.createdByUserId === input.actorUserId
        const isAttendee = input.membershipId ? attendees.includes(input.membershipId) : false
        if (r.visibility === 'private' && !isCreator && !isAdmin) continue
        if (r.calendar === 'personal' && !isCreator && !isAttendee && !isAdmin) continue

        const tone = (r.colour as CalendarTone) || SOURCE_TONE.personal
        const source: CalendarSource = r.calendar === 'team' ? 'team' : 'personal'
        const occs = expandOccurrences(r.startAt, r.endAt, r.recurrence, input.from, input.to)
        for (const occ of occs) {
          events.push({
            id: r.recurrence ? `ev:${r.id}:${occ.start.toISOString()}` : `ev:${r.id}`,
            source,
            tone,
            title: r.title,
            start: occ.start.toISOString(),
            end: occ.end?.toISOString() ?? null,
            allDay: r.allDay,
            editable: isCreator || isAdmin,
            kind: r.kind === 'task' ? 'task' : 'event',
            taskDone: r.taskDone,
            calendar: r.calendar === 'team' ? 'team' : 'personal',
            colour: tone,
            description: r.description,
            location: r.location,
            recurrence: r.recurrence,
            reminderMinutes: asNumberArray(r.reminderMinutes),
            attendeeMembershipIds: attendees,
            visibility: r.visibility === 'private' ? 'private' : 'team',
            href: { kind: 'event', id: r.id },
          })
        }
      }
    } catch {
      /* CalendarEvent table not applied yet */
    }
  }

  async createEvent(input: {
    tenantId: string
    actorUserId: string
    data: {
      title: string
      description?: string | null
      startAt: string
      endAt?: string | null
      allDay?: boolean
      location?: string | null
      calendar?: 'personal' | 'team'
      attendeeMembershipIds?: string[]
      reminderMinutes?: number[]
      recurrenceFreq?: 'none' | 'daily' | 'weekly' | 'monthly'
      recurrenceUntil?: string | null
      colour?: CalendarTone
      visibility?: 'private' | 'team'
      kind?: 'event' | 'task'
      boutiqueId?: string | null
    }
  }) {
    const startAt = new Date(input.data.startAt)
    const endAt = input.data.endAt ? new Date(input.data.endAt) : null
    const row = await this.prisma.calendarEvent.create({
      data: {
        id: randomUUID(),
        tenantId: input.tenantId,
        boutiqueId: input.data.boutiqueId ?? null,
        title: input.data.title.trim(),
        description: input.data.description ?? null,
        startAt,
        endAt: input.data.kind === 'task' ? null : endAt,
        allDay: Boolean(input.data.allDay),
        location: input.data.location ?? null,
        calendar: input.data.calendar === 'team' ? 'team' : 'personal',
        attendeeMembershipIds: input.data.attendeeMembershipIds ?? [],
        reminderMinutes: input.data.reminderMinutes ?? [],
        recurrence: buildRRule(input.data.recurrenceFreq ?? 'none', input.data.recurrenceUntil),
        colour: input.data.colour ?? 'info',
        visibility: input.data.visibility === 'private' ? 'private' : 'team',
        kind: input.data.kind === 'task' ? 'task' : 'event',
        createdByUserId: input.actorUserId,
      },
    })
    return this.toManualDto(row)
  }

  async updateEvent(
    tenantId: string,
    eventId: string,
    actorUserId: string,
    isAdmin: boolean,
    patch: Partial<{
      title: string
      description: string | null
      startAt: string
      endAt: string | null
      allDay: boolean
      location: string | null
      calendar: 'personal' | 'team'
      attendeeMembershipIds: string[]
      reminderMinutes: number[]
      recurrenceFreq: 'none' | 'daily' | 'weekly' | 'monthly'
      recurrenceUntil: string | null
      colour: CalendarTone
      visibility: 'private' | 'team'
      kind: 'event' | 'task'
      taskDone: boolean
    }>,
  ) {
    const existing = await this.prisma.calendarEvent.findFirst({
      where: { id: eventId, tenantId, deletedAt: null },
    })
    if (!existing) throw new NotFoundException('Event not found')
    if (existing.createdByUserId !== actorUserId && !isAdmin) {
      throw new NotFoundException('Event not found')
    }
    const row = await this.prisma.calendarEvent.update({
      where: { id: eventId },
      data: {
        title: patch.title?.trim(),
        description: patch.description === undefined ? undefined : patch.description,
        startAt: patch.startAt ? new Date(patch.startAt) : undefined,
        endAt: patch.endAt === undefined ? undefined : patch.endAt ? new Date(patch.endAt) : null,
        allDay: patch.allDay,
        location: patch.location === undefined ? undefined : patch.location,
        calendar: patch.calendar,
        attendeeMembershipIds: patch.attendeeMembershipIds,
        reminderMinutes: patch.reminderMinutes,
        recurrence:
          patch.recurrenceFreq === undefined
            ? undefined
            : buildRRule(patch.recurrenceFreq, patch.recurrenceUntil),
        colour: patch.colour,
        visibility: patch.visibility,
        kind: patch.kind,
        taskDone: patch.taskDone,
      },
    })
    return this.toManualDto(row)
  }

  async deleteEvent(tenantId: string, eventId: string, actorUserId: string, isAdmin: boolean) {
    const existing = await this.prisma.calendarEvent.findFirst({
      where: { id: eventId, tenantId, deletedAt: null },
    })
    if (!existing) throw new NotFoundException('Event not found')
    if (existing.createdByUserId !== actorUserId && !isAdmin) {
      throw new NotFoundException('Event not found')
    }
    await this.prisma.calendarEvent.update({
      where: { id: eventId },
      data: { deletedAt: new Date() },
    })
    return { ok: true, id: eventId }
  }

  async restoreEvent(tenantId: string, eventId: string, actorUserId: string, isAdmin: boolean) {
    const existing = await this.prisma.calendarEvent.findFirst({
      where: { id: eventId, tenantId, deletedAt: { not: null } },
    })
    if (!existing) throw new NotFoundException('Event not found')
    if (existing.createdByUserId !== actorUserId && !isAdmin) {
      throw new NotFoundException('Event not found')
    }
    const row = await this.prisma.calendarEvent.update({
      where: { id: eventId },
      data: { deletedAt: null },
    })
    return this.toManualDto(row)
  }

  async listHolidays(tenantId: string, from: Date, to: Date) {
    await this.ensureGregorianHolidays(tenantId, from, to)
    return this.prisma.calendarHoliday.findMany({
      where: { tenantId, date: { gte: from, lte: to } },
      orderBy: { date: 'asc' },
    })
  }

  async upsertHoliday(
    tenantId: string,
    data: { date: string; title: string; lunar?: boolean; kind?: string },
  ) {
    const date = new Date(`${data.date}T00:00:00.000Z`)
    return this.prisma.calendarHoliday.upsert({
      where: {
        tenantId_date_title: { tenantId, date, title: data.title },
      },
      create: {
        id: randomUUID(),
        tenantId,
        date,
        title: data.title,
        lunar: Boolean(data.lunar),
        kind: data.kind === 'custom' ? 'custom' : 'public',
      },
      update: { lunar: Boolean(data.lunar), kind: data.kind === 'custom' ? 'custom' : 'public' },
    })
  }

  async deleteHoliday(tenantId: string, id: string) {
    await this.prisma.calendarHoliday.deleteMany({ where: { id, tenantId } })
    return { ok: true }
  }

  /**
   * Due reminders for the actor (manual events + due callbacks).
   * Marks deliveries so each fires once.
   */
  async pollReminders(input: {
    tenantId: string
    actorUserId: string
    membershipId: string | null
  }) {
    const now = new Date()
    const windowStart = new Date(now.getTime() - 2 * 60_000)
    const out: Array<{
      id: string
      title: string
      kind: 'event' | 'callback'
      href?: { kind: string; id: string }
    }> = []

    try {
      const events = await this.prisma.calendarEvent.findMany({
        where: {
          tenantId: input.tenantId,
          deletedAt: null,
          OR: [
            { createdByUserId: input.actorUserId },
            ...(input.membershipId
              ? [{ attendeeMembershipIds: { array_contains: input.membershipId } as never }]
              : []),
          ],
        },
        take: 200,
      })

      for (const ev of events) {
        const mins = asNumberArray(ev.reminderMinutes)
        if (!mins.length) continue
        const occs = expandOccurrences(
          ev.startAt,
          ev.endAt,
          ev.recurrence,
          new Date(now.getTime() - 24 * 3600_000),
          new Date(now.getTime() + 24 * 3600_000),
        )
        for (const occ of occs) {
          for (const m of mins) {
            const fireAt = new Date(occ.start.getTime() - m * 60_000)
            if (fireAt < windowStart || fireAt > now) continue
            const existing = await this.prisma.calendarReminderDelivery.findUnique({
              where: {
                eventId_userId_reminderMinutes_occurrenceStart: {
                  eventId: ev.id,
                  userId: input.actorUserId,
                  reminderMinutes: m,
                  occurrenceStart: occ.start,
                },
              },
            })
            if (existing) continue
            await this.prisma.calendarReminderDelivery.create({
              data: {
                id: randomUUID(),
                tenantId: input.tenantId,
                eventId: ev.id,
                userId: input.actorUserId,
                reminderMinutes: m,
                occurrenceStart: occ.start,
              },
            })
            out.push({
              id: `rem:${ev.id}:${m}:${occ.start.toISOString()}`,
              title: ev.title,
              kind: 'event',
              href: { kind: 'event', id: ev.id },
            })
          }
        }
      }
    } catch {
      /* table missing */
    }

    const dueCallbacks = await this.prisma.order.findMany({
      where: {
        tenantId: input.tenantId,
        callbackAt: { gte: windowStart, lte: now },
        status: { in: ['PENDING', 'POSTPONED'] },
        unreachableAt: null,
        OR: [
          { assignedUserId: input.actorUserId },
          { confirmationAttempts: { some: { agentUserId: input.actorUserId } } },
        ],
      },
      select: { id: true, externalNumber: true, customerName: true },
      take: 20,
    })
    for (const o of dueCallbacks) {
      const num = o.externalNumber ? `#${o.externalNumber}` : o.id.slice(0, 8)
      out.push({
        id: `cbdue:${o.id}`,
        title: `Rappeler ${num} · ${o.customerName || '—'}`,
        kind: 'callback',
        href: { kind: 'order', id: o.id },
      })
    }

    return { items: out }
  }

  private toManualDto(r: {
    id: string
    title: string
    description: string | null
    startAt: Date
    endAt: Date | null
    allDay: boolean
    location: string | null
    calendar: string
    colour: string
    kind: string
    taskDone: boolean
    recurrence: string | null
    reminderMinutes: unknown
    attendeeMembershipIds: unknown
    visibility: string
  }): CalendarEventDto {
    const tone = (r.colour as CalendarTone) || 'info'
    const source: CalendarSource = r.calendar === 'team' ? 'team' : 'personal'
    return {
      id: `ev:${r.id}`,
      source,
      tone,
      title: r.title,
      start: r.startAt.toISOString(),
      end: r.endAt?.toISOString() ?? null,
      allDay: r.allDay,
      editable: true,
      kind: r.kind === 'task' ? 'task' : 'event',
      taskDone: r.taskDone,
      calendar: r.calendar === 'team' ? 'team' : 'personal',
      colour: tone,
      description: r.description,
      location: r.location,
      recurrence: r.recurrence,
      reminderMinutes: asNumberArray(r.reminderMinutes),
      attendeeMembershipIds: asStringArray(r.attendeeMembershipIds),
      visibility: r.visibility === 'private' ? 'private' : 'team',
      href: { kind: 'event', id: r.id },
    }
  }
}
