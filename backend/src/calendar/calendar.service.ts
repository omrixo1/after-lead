import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import type { CalendarEvent } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

import {
  CALENDAR_EVENT_COLORS,
  type CalendarEventColorDto,
  type CreateCalendarEventDto,
  type UpdateCalendarEventDto,
} from './dto/calendar-event.dto'

export type CalendarEventDto = {
  id: string
  tenantId: string
  title: string
  notes: string | null
  startAt: string
  endAt: string
  allDay: boolean
  color: CalendarEventColorDto
  archived: boolean
  createdById: string | null
  createdAt: string
  updatedAt: string
}

@Injectable()
export class CalendarService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    tenantId: string,
    range: { from: string; to: string },
    options?: { archived?: boolean },
  ): Promise<CalendarEventDto[]> {
    const from = this.parseIso(range.from, 'from')
    const to = this.parseIso(range.to, 'to')
    if (to < from) {
      throw new BadRequestException('La plage de dates est invalide.')
    }

    const rows = await this.prisma.calendarEvent.findMany({
      where: {
        tenantId,
        startAt: { lte: to },
        endAt: { gte: from },
        ...(options?.archived === true
          ? { archived: true }
          : options?.archived === false
            ? { archived: false }
            : {}),
      },
      orderBy: [{ startAt: 'asc' }, { title: 'asc' }],
    })
    return rows.map((r) => this.serialize(r))
  }

  async create(
    tenantId: string,
    dto: CreateCalendarEventDto,
    createdById?: string | null,
  ): Promise<CalendarEventDto> {
    const data = this.normalizeInput({
      title: dto.title,
      notes: dto.notes ?? null,
      startAt: dto.startAt,
      endAt: dto.endAt,
      startDate: dto.startDate,
      endDate: dto.endDate,
      allDay: dto.allDay,
      color: dto.color,
      archived: dto.archived ?? false,
    })
    const row = await this.prisma.calendarEvent.create({
      data: {
        tenantId,
        ...data,
        createdById: createdById ?? null,
      },
    })
    return this.serialize(row)
  }

  async update(tenantId: string, id: string, dto: UpdateCalendarEventDto): Promise<CalendarEventDto> {
    const existing = await this.prisma.calendarEvent.findFirst({ where: { id, tenantId } })
    if (!existing) throw new NotFoundException('Événement introuvable.')

    const merged = {
      title: dto.title ?? existing.title,
      notes: dto.notes !== undefined ? dto.notes : existing.notes,
      startAt: dto.startAt,
      endAt: dto.endAt,
      startDate: dto.startDate,
      endDate: dto.endDate,
      allDay: dto.allDay ?? existing.allDay,
      color: (dto.color ?? existing.color) as CalendarEventColorDto,
      archived: dto.archived ?? existing.archived,
      fallbackStartAt: existing.startAt.toISOString(),
      fallbackEndAt: existing.endAt.toISOString(),
    }
    const data = this.normalizeInput(merged)
    const row = await this.prisma.calendarEvent.update({
      where: { id },
      data,
    })
    return this.serialize(row)
  }

  async remove(tenantId: string, id: string) {
    const existing = await this.prisma.calendarEvent.findFirst({ where: { id, tenantId } })
    if (!existing) throw new NotFoundException('Événement introuvable.')
    await this.prisma.calendarEvent.delete({ where: { id } })
    return { ok: true as const }
  }

  private normalizeInput(input: {
    title: string
    notes: string | null
    startAt?: string
    endAt?: string
    startDate?: string
    endDate?: string
    allDay: boolean
    color: CalendarEventColorDto
    archived: boolean
    fallbackStartAt?: string
    fallbackEndAt?: string
  }) {
    const title = input.title.trim()
    if (!title) throw new BadRequestException('Le titre est obligatoire.')
    if (!CALENDAR_EVENT_COLORS.includes(input.color)) {
      throw new BadRequestException('Couleur invalide.')
    }

    let start: Date
    let end: Date

    if (input.allDay) {
      const startDate =
        input.startDate ??
        (input.startAt ? this.isoToDateOnly(input.startAt) : this.isoToDateOnly(input.fallbackStartAt!))
      const endDate =
        input.endDate ??
        (input.endAt ? this.isoToDateOnly(input.endAt) : this.isoToDateOnly(input.fallbackEndAt!))
      if (!startDate || !endDate) {
        throw new BadRequestException('Les dates sont obligatoires pour un événement journée entière.')
      }
      start = this.dateOnlyToStart(startDate)
      end = this.dateOnlyToEnd(endDate)
      if (end < start) {
        throw new BadRequestException('La date de fin doit être après la date de début.')
      }
    } else {
      const startRaw = input.startAt ?? input.fallbackStartAt
      const endRaw = input.endAt ?? input.fallbackEndAt
      if (!startRaw || !endRaw) {
        throw new BadRequestException('Les horaires de début et de fin sont obligatoires.')
      }
      start = this.parseIso(startRaw, 'startAt')
      end = this.parseIso(endRaw, 'endAt')
      if (end <= start) {
        throw new BadRequestException('L’heure de fin doit être après le début.')
      }
    }

    return {
      title,
      notes: input.notes?.trim() ? input.notes.trim() : null,
      startAt: start,
      endAt: end,
      allDay: input.allDay,
      color: input.color,
      archived: input.archived,
    }
  }

  private parseIso(raw: string, field: string): Date {
    const d = new Date(raw)
    if (Number.isNaN(d.getTime())) {
      throw new BadRequestException(`Date invalide (${field}).`)
    }
    return d
  }

  private isoToDateOnly(iso: string): string {
    const d = this.parseIso(iso, 'date')
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }

  private dateOnlyToStart(dateOnly: string): Date {
    const [y, m, d] = dateOnly.split('-').map((x) => Number.parseInt(x, 10))
    return new Date(y, m - 1, d, 0, 0, 0, 0)
  }

  private dateOnlyToEnd(dateOnly: string): Date {
    const [y, m, d] = dateOnly.split('-').map((x) => Number.parseInt(x, 10))
    return new Date(y, m - 1, d, 23, 59, 59, 999)
  }

  private serialize(row: CalendarEvent): CalendarEventDto {
    return {
      id: row.id,
      tenantId: row.tenantId,
      title: row.title,
      notes: row.notes,
      startAt: row.startAt.toISOString(),
      endAt: row.endAt.toISOString(),
      allDay: row.allDay,
      color: row.color as CalendarEventColorDto,
      archived: row.archived,
      createdById: row.createdById,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  }
}
