import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import {
  AuditSource,
  InventoryMovementType,
  MembershipRole,
  Prisma,
  UserStatus,
  WmsDamageSource,
  WmsHandoutStatus,
  type WmsHandout,
  type WmsHandoutLine,
} from '@prisma/client'

import { ActivityLogService } from '../activity/activity-log.service'
import { apiMessage } from '../common/api-text'
import { displayProductTitle } from '../confirmation/confirmation.types'
import { storedReason } from '../common/stored-reason'
import { dbTrafficMeter } from '../prisma/db-traffic-meter'
import { PrismaService } from '../prisma/prisma.service'
import { InventorySettingsService } from './inventory-settings.service'
import { LEVEL_LOCATION_SELECT, positionOf } from './stock-position'
import { StockService } from './stock.service'
import { WmsPhotoStorageService } from './wms-photo-storage.service'
import { OffersService } from './offers.service'
import {
  isMissingPackPlanMixedColumn,
  isPhysicalKit,
  mergePackPlanMixed,
  normalizePackPlanMixed,
  type PackPlanMixedEntry,
} from './handout-pack-plan'
import { handoutCode, loadHandoutHistory, type HandoutHistoryQuery } from './wms-handout-history'
import {
  PREPACK_LOCATION_CODE,
  STAGING_LOCATION_CODE,
  WmsPrepackService,
  type MoveUnitsArgs,
} from './wms-prepack.service'
import { WMS_TEAM_DEFAULTS, WmsTeamService } from './wms-team.service'

/** Why units are missing at the end of the day (recorded with the closing, on the packer's stats). */
export const HANDOUT_GAP_REASONS = ['LOST', 'RECOUNT', 'OTHER'] as const

export type FinishLineInput = {
  variantId: string
  /** Bags made: `count` bags of `size` (1 = unit, N = pack ×N), on top of what was declared during the day. */
  bags?: Array<{ size: number; count: number }> | null
  /** Loose good units handed back (back to the warehouse stock). */
  good?: number
  /** Damaged units handed back (→ Endommagé), with a reason. */
  damaged?: number
  damageReason?: string | null
  note?: string | null
  photoKey?: string | null
  photoMimeType?: string | null
}
export type FinishInput = {
  lines: FinishLineInput[]
  /** Mixed multi-line pack models declared in the same step (templateId + parcel count). */
  mixedBags?: Array<{ templateId: string; parcels: number }> | null
  /** Shelf for the loose good units (locations ON only; default shelf otherwise). */
  toLocationId?: string | null
  /** Required when units are missing and close is true. */
  gapReason?: string | null
  gapNote?: string | null
  /** Journal: attribute the gap to the packer (default true). Stock is still written off. */
  chargeGapToWorker?: boolean | null
  /**
   * true (default) = close the handout (gap reason required if units remain).
   * false = mid-shift save: declare bags + optional returns/damage, leave open (leftover stays held).
   */
  close?: boolean | null
  clientMutationId?: string
}

export const HANDOUT_DAMAGE_REASONS = ['BROKEN', 'PACKAGING', 'DEFECT', 'WET', 'OTHER'] as const

type HandoutLineInput = {
  variantId: string
  qty: number
  fromLocationId?: string | null
  packAs?: number | null
  /** Packer instruction by format: `bags` bags of `size` (1 = unit, N = pack ×N). The remainder stays loose. */
  packPlan?: Array<{ size: number; bags: number }> | null
}
type OpenBody = {
  warehouseId: string
  workerUserId: string
  lines: HandoutLineInput[]
  clientMutationId?: string
  allowReserved?: boolean
  packPlanMixed?: PackPlanMixedEntry[] | null
}
type ReturnLineInput = {
  variantId: string
  good?: number
  damaged?: number
  toLocationId?: string | null
  damageReason?: string | null
  note?: string | null
  photoKey?: string | null
  photoMimeType?: string | null
}

export function heldOf(l: Pick<WmsHandoutLine, 'qtyTaken' | 'qtyPrepacked' | 'qtyReturnedGood' | 'qtyReturnedDamaged' | 'qtyLost'>) {
  return l.qtyTaken - l.qtyPrepacked - l.qtyReturnedGood - l.qtyReturnedDamaged - l.qtyLost
}

function positiveInt(v: unknown): number {
  const n = Math.trunc(Number(v ?? 0))
  return Number.isFinite(n) && n > 0 ? n : 0
}

/** Bags made at the end of the day, cleaned: positive sizes/counts, one entry per size (summed). */
function normalizeBags(raw: unknown): Array<{ size: number; count: number }> {
  if (!Array.isArray(raw)) return []
  const bySize = new Map<number, number>()
  for (const b of raw as Array<{ size?: unknown; count?: unknown }>) {
    const size = positiveInt(b?.size)
    const count = positiveInt(b?.count)
    if (size && count) bySize.set(size, (bySize.get(size) ?? 0) + count)
  }
  return [...bySize.entries()].map(([size, count]) => ({ size, count })).sort((a, b) => a.size - b.size)
}

/** Split by format, cleaned: positive sizes/bags, one entry per size (summed), sorted by size. */
function normalizePlan(raw: unknown): Array<{ size: number; bags: number }> {
  if (!Array.isArray(raw)) return []
  const bySize = new Map<number, number>()
  for (const p of raw as Array<{ size?: unknown; bags?: unknown }>) {
    const size = positiveInt(p?.size)
    const bags = positiveInt(p?.bags)
    if (size && bags) bySize.set(size, (bySize.get(size) ?? 0) + bags)
  }
  return [...bySize.entries()].map(([size, bags]) => ({ size, bags })).sort((a, b) => a.size - b.size)
}

/**
 * Dotations : le responsable sort du stock vers « Chez <préparateur> » ; le préparateur en fait
 * des colis prêts ; le soir il rend le reste (bon / endommagé) ; l’écart est clôturé en perte.
 */
@Injectable()
export class WmsHandoutService {
  private readonly logger = new Logger(WmsHandoutService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
    private readonly prepack: WmsPrepackService,
    private readonly inventorySettings: InventorySettingsService,
    private readonly team: WmsTeamService,
    private readonly photos: WmsPhotoStorageService,
    private readonly offers: OffersService,
    @Optional() private readonly activity?: ActivityLogService,
  ) {}

  // ——— Helpers ———

  private async workerName(tenantId: string, userId: string): Promise<string> {
    const m = await this.prisma.membership.findFirst({
      where: { tenantId, userId, disabledAt: null },
      select: { user: { select: { fullName: true, email: true, phone: true } } },
    })
    if (!m) throw new BadRequestException(apiMessage('handout.workerNotFound'))
    return m.user.fullName?.trim() || m.user.email || m.user.phone || ''
  }

  private async shiftNow(tenantId: string) {
    const tz = await this.team.timezone(tenantId)
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date())
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
    const day = `${get('year')}-${get('month')}-${get('day')}`
    const hm = `${get('hour')}:${get('minute')}`
    const shift = hm >= WMS_TEAM_DEFAULTS.shifts.afternoon.start ? 'afternoon' : 'morning'
    return { shiftDate: new Date(`${day}T00:00:00Z`), shift, day, tz }
  }

  private async assertWarehouse(tenantId: string, warehouseId: string) {
    const wh = await this.prisma.warehouse.findFirst({
      where: { id: warehouseId, tenantId, archivedAt: null, kind: 'INTERNAL' },
    })
    if (!wh) throw new NotFoundException(apiMessage('inventory.warehouseNotFound'))
    if (wh.stockLocked) throw new BadRequestException(apiMessage('inventory.shipperManagedStock'))
    return wh
  }

  private async load(tenantId: string, id: string) {
    const h = await this.prisma.wmsHandout.findFirst({ where: { id, tenantId }, include: { lines: true } })
    if (!h) throw new NotFoundException(apiMessage('handout.notFound'))
    return h
  }

  private assertOpen(h: WmsHandout) {
    if (h.status !== WmsHandoutStatus.OPEN) throw new BadRequestException(apiMessage('handout.closed'))
  }

  /**
   * Targets by format of handout lines (empty when none). Tolerates a database that has not received the migration
   * yet (P2021) so handouts keep working during a deploy window.
   */
  private async planOf(lineIds: string[]): Promise<Map<string, Array<{ size: number; bags: number }>>> {
    const out = new Map<string, Array<{ size: number; bags: number }>>()
    if (!lineIds.length) return out
    try {
      const rows = await this.prisma.wmsHandoutLinePlan.findMany({
        where: { lineId: { in: lineIds } },
        orderBy: { size: 'asc' },
        select: { lineId: true, size: true, bags: true },
      })
      for (const r of rows) out.set(r.lineId, [...(out.get(r.lineId) ?? []), { size: r.size, bags: r.bags }])
    } catch (e) {
      if ((e as { code?: string })?.code !== 'P2021') throw e
    }
    return out
  }

  private async readPackPlanMixed(handoutId: string): Promise<PackPlanMixedEntry[]> {
    try {
      const rows = await this.prisma.$queryRaw<Array<{ packPlanMixed: unknown }>>`
        SELECT "packPlanMixed" FROM "WmsHandout" WHERE id = ${handoutId}
      `
      return normalizePackPlanMixed(rows[0]?.packPlanMixed)
    } catch (e) {
      if (isMissingPackPlanMixedColumn(e)) return []
      throw e
    }
  }

  private async writePackPlanMixed(handoutId: string, plan: PackPlanMixedEntry[]) {
    try {
      await this.prisma.$executeRaw`
        UPDATE "WmsHandout"
        SET "packPlanMixed" = ${JSON.stringify(plan)}::jsonb, "updatedAt" = CURRENT_TIMESTAMP
        WHERE id = ${handoutId}
      `
    } catch (e) {
      if (isMissingPackPlanMixedColumn(e)) {
        this.logger.warn('[handout] packPlanMixed column missing — kit instructions not stored')
        return
      }
      throw e
    }
  }

  private async enrichPackPlanMixed(tenantId: string, plan: PackPlanMixedEntry[]) {
    if (!plan.length) return []
    const templates = await this.prisma.wmsPackTemplate.findMany({
      where: { tenantId, id: { in: plan.map((p) => p.templateId) } },
      select: { id: true, name: true, code: true, lines: { select: { variantId: true, qty: true } } },
    })
    const labels = await this.prepack.variantLabels(templates.flatMap((t) => t.lines.map((l) => l.variantId)))
    const byId = new Map(templates.map((t) => [t.id, t]))
    return plan.map((p) => {
      const t = byId.get(p.templateId)
      return {
        templateId: p.templateId,
        parcels: p.parcels,
        name: t?.name ?? p.templateId,
        code: t?.code ?? null,
        lines: (t?.lines ?? []).map((l) => ({
          variantId: l.variantId,
          qty: l.qty,
          title: labels.get(l.variantId)?.title ?? l.variantId,
        })),
      }
    })
  }

  // ——— Views ———

  async detail(tenantId: string, id: string) {
    const t0 = Date.now()
    // One query per table, all in one Promise.all round-trip (pooler RTT dominates).
    const variantSelect = {
      id: true,
      sku: true,
      barcode: true,
      title: true,
      imageUrl: true,
      productId: true,
      product: { select: { id: true, title: true, imageUrl: true } },
    } as const
    const [h, lineRows, planRows, batchRows, damageRows, templateRows, variantRows, userRows, packPlanMixed] =
      await Promise.all([
        this.prisma.wmsHandout.findFirst({
          where: { id, tenantId },
          include: {
            location: { select: { id: true, code: true, barcode: true } },
            warehouse: { select: { id: true, name: true } },
          },
        }),
        // tenant-scope-ignore: lines belong to handoutId already filtered by tenantId above
        this.prisma.wmsHandoutLine.findMany({ where: { handoutId: id }, orderBy: { createdAt: 'asc' } }),
        // tenant-scope-ignore: plans via handoutId tenant-checked above
        this.prisma.wmsHandoutLinePlan.findMany({
          where: { line: { handoutId: id } },
          orderBy: { size: 'asc' },
          select: { lineId: true, size: true, bags: true },
        }),
        // tenant-scope-ignore: batches for this handoutId (tenant-checked)
        this.prisma.wmsPrepackBatch.findMany({
          where: { handoutId: id, tenantId },
          orderBy: { createdAt: 'asc' },
          select: { id: true, kind: true, parcels: true, templateId: true, createdAt: true },
        }),
        // tenant-scope-ignore: damages for this handoutId (tenant-checked)
        this.prisma.wmsDamageReport.findMany({
          where: { handoutId: id, tenantId },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            variantId: true,
            qty: true,
            reasonCode: true,
            note: true,
            photoStorageKey: true,
            createdAt: true,
          },
        }),
        this.prisma.wmsPackTemplate.findMany({
          where: { tenantId, batches: { some: { handoutId: id } } },
          select: {
            id: true,
            code: true,
            name: true,
            lines: { select: { variantId: true, qty: true } },
          },
        }),
        this.prisma.variant.findMany({
          where: {
            tenantId,
            OR: [
              { handoutLines: { some: { handoutId: id } } },
              { packTemplateLines: { some: { template: { batches: { some: { handoutId: id } } } } } },
            ],
          },
          select: variantSelect,
        }),
        // No User↔Handout relation on workerUserId — one subquery for the three ids.
        this.prisma.$queryRaw<Array<{ id: string; fullName: string | null; email: string | null }>>`
          SELECT u.id, u."fullName", u.email
          FROM "User" u
          WHERE u.id IN (
            SELECT uid FROM (
              SELECT "workerUserId" AS uid FROM "WmsHandout" WHERE id = ${id} AND "tenantId" = ${tenantId}
              UNION ALL SELECT "openedByUserId" FROM "WmsHandout" WHERE id = ${id} AND "tenantId" = ${tenantId}
              UNION ALL SELECT "closedByUserId" FROM "WmsHandout" WHERE id = ${id} AND "tenantId" = ${tenantId}
            ) x WHERE uid IS NOT NULL
          )
        `,
        this.readPackPlanMixed(id),
      ])
    if (!h) throw new NotFoundException(apiMessage('handout.notFound'))

    const labels = new Map(
      variantRows.map((v) => {
        const productTitle = (v.product?.title ?? '').trim() || v.sku || v.id
        const variantTitle = (v.title ?? '').trim() || null
        return [
          v.id,
          {
            id: v.id,
            sku: v.sku,
            barcode: v.barcode,
            title: displayProductTitle(v.product?.title, v.title) || v.sku || v.id,
            imageUrl: v.product?.imageUrl ?? v.imageUrl ?? null,
            productId: v.product?.id ?? v.productId,
            productTitle,
            variantTitle,
          },
        ] as const
      }),
    )
    // Damage reports store variantId without a Prisma relation — fill any missing labels.
    const missingDamageIds = [
      ...new Set(damageRows.map((d) => d.variantId).filter((vid) => !labels.has(vid))),
    ]
    if (missingDamageIds.length) {
      const extra = await this.prepack.variantLabels(missingDamageIds)
      for (const [vid, label] of extra) labels.set(vid, label)
    }

    const plansByLine = new Map<string, Array<{ size: number; bags: number }>>()
    for (const p of planRows) {
      const list = plansByLine.get(p.lineId) ?? []
      list.push({ size: p.size, bags: p.bags })
      plansByLine.set(p.lineId, list)
    }
    const templateById = new Map(templateRows.map((t) => [t.id, t]))
    const nameOf = (uid: string | null) => {
      if (!uid) return null
      const u = userRows.find((x) => x.id === uid)
      return u ? u.fullName?.trim() || u.email : null
    }
    // Parcels already declared per (product, format): what the packer actually did against the targets.
    const doneOf = new Map<string, number>()
    for (const b of batchRows) {
      const tpl = templateById.get(b.templateId)
      const only = tpl?.lines.length === 1 ? tpl.lines[0]! : null
      if (b.kind !== 'PACK' || !only) continue
      const key = `${only.variantId}:${only.qty}`
      doneOf.set(key, (doneOf.get(key) ?? 0) + b.parcels)
    }
    const lines = lineRows.map((l) => ({
      id: l.id,
      variantId: l.variantId,
      variant: labels.get(l.variantId) ?? null,
      taken: l.qtyTaken,
      prepacked: l.qtyPrepacked,
      returnedGood: l.qtyReturnedGood,
      returnedDamaged: l.qtyReturnedDamaged,
      lost: l.qtyLost,
      held: heldOf(l),
      packAs: l.packAs,
      plan: (plansByLine.get(l.id) ?? []).map((p) => ({
        size: p.size,
        bags: p.bags,
        done: doneOf.get(`${l.variantId}:${p.size}`) ?? 0,
      })),
      declared: [...doneOf.entries()]
        .filter(([key]) => key.startsWith(`${l.variantId}:`))
        .map(([key, bags]) => ({ size: Number(key.slice(l.variantId.length + 1)), bags }))
        .sort((a, b) => a.size - b.size),
    }))
    const sum = (k: 'taken' | 'prepacked' | 'returnedGood' | 'returnedDamaged' | 'lost' | 'held') =>
      lines.reduce((s, l) => s + l[k], 0)
    const result = {
      id: h.id,
      status: h.status,
      warehouse: h.warehouse,
      worker: { userId: h.workerUserId, name: nameOf(h.workerUserId) ?? h.workerUserId },
      location: h.location,
      shiftDate: h.shiftDate.toISOString().slice(0, 10),
      shift: h.shift,
      openedAt: h.openedAt,
      openedBy: nameOf(h.openedByUserId),
      closedAt: h.closedAt,
      closedBy: nameOf(h.closedByUserId),
      closeNote: h.closeNote,
      lines,
      totals: {
        taken: sum('taken'),
        prepacked: sum('prepacked'),
        returnedGood: sum('returnedGood'),
        returnedDamaged: sum('returnedDamaged'),
        lost: sum('lost'),
        held: sum('held'),
      },
      batches: batchRows.map((b) => ({
        id: b.id,
        kind: b.kind,
        parcels: b.parcels,
        template: templateById.get(b.templateId) ?? null,
        createdAt: b.createdAt,
      })),
      damages: damageRows.map((d) => ({
        id: d.id,
        variantId: d.variantId,
        variant: labels.get(d.variantId) ?? null,
        qty: d.qty,
        reasonCode: d.reasonCode,
        note: d.note,
        photoUrl: d.photoStorageKey ? this.photos.signedUrl(d.photoStorageKey) : null,
        createdAt: d.createdAt,
      })),
      packPlanMixed: (await this.enrichPackPlanMixed(tenantId, packPlanMixed)).map((p) => ({
        ...p,
        done: batchRows
          .filter((b) => b.kind === 'PACK' && b.templateId === p.templateId)
          .reduce((n, b) => n + b.parcels, 0),
      })),
      code: handoutCode(h.id),
    }
    this.logger.log(
      `[handout.detail] ${Date.now() - t0}ms id=${id} lines=${lines.length} queries=8parallel`,
    )
    return result
  }

  /**
   * Dotations still open after the end of their shift (or from a previous day), with the units the packer still holds.
   * Alert only: a dotation is never closed automatically.
   * Budget ≤1 SQL (timezone + open handouts + held + worker names).
   */
  async overdue(tenantId: string, warehouseIds: string[] | null) {
    const morningEnd = WMS_TEAM_DEFAULTS.shifts.morning.end
    const afternoonEnd = WMS_TEAM_DEFAULTS.shifts.afternoon.end
    const whFilter = warehouseIds?.length
      ? Prisma.sql`AND h."warehouseId" = ANY(${warehouseIds}::text[])`
      : Prisma.empty
    const rows = await this.prisma.$queryRaw<
      Array<{
        handoutId: string
        workerUserId: string
        workerName: string
        warehouseId: string
        warehouseName: string
        date: string
        shift: string
        shiftEnd: string
        previousDay: boolean
        daysAgo: number
        held: number
        openedAt: Date
      }>
    >`
      WITH tz AS (
        SELECT COALESCE(
          (SELECT NULLIF(trim(s.timezone), '') FROM "TenantConfirmationSettings" s WHERE s."tenantId" = ${tenantId}),
          'Africa/Tunis'
        ) AS tz
      ),
      clock AS (
        SELECT
          to_char((CURRENT_TIMESTAMP AT TIME ZONE tz.tz), 'YYYY-MM-DD') AS day,
          to_char((CURRENT_TIMESTAMP AT TIME ZONE tz.tz), 'HH24:MI') AS hm
        FROM tz
      ),
      open_h AS (
        SELECT
          h.id,
          h."workerUserId",
          h."warehouseId",
          h.shift::text AS shift,
          h."openedAt",
          to_char(h."shiftDate", 'YYYY-MM-DD') AS date,
          COALESCE(SUM(GREATEST(
            l."qtyTaken" - l."qtyPrepacked" - l."qtyReturnedGood" - l."qtyReturnedDamaged" - l."qtyLost",
            0
          )), 0)::int AS held
        FROM "WmsHandout" h
        LEFT JOIN "WmsHandoutLine" l ON l."handoutId" = h.id
        WHERE h."tenantId" = ${tenantId}
          AND h.status = 'OPEN'::"WmsHandoutStatus"
          ${whFilter}
        GROUP BY h.id
      ),
      late AS (
        SELECT
          o.*,
          CASE WHEN o.shift = 'afternoon' THEN ${afternoonEnd} ELSE ${morningEnd} END AS "shiftEnd",
          (o.date < c.day) AS "previousDay",
          GREATEST(0, (DATE(c.day) - DATE(o.date)))::int AS "daysAgo"
        FROM open_h o
        CROSS JOIN clock c
        WHERE o.held > 0
          AND (
            o.date < c.day
            OR (o.date = c.day AND c.hm >= CASE WHEN o.shift = 'afternoon' THEN ${afternoonEnd} ELSE ${morningEnd} END)
          )
      )
      SELECT
        l.id AS "handoutId",
        l."workerUserId",
        COALESCE(NULLIF(trim(u."fullName"), ''), NULLIF(trim(u.email), ''), NULLIF(trim(u.phone), ''), '') AS "workerName",
        w.id AS "warehouseId",
        w.name AS "warehouseName",
        l.date,
        CASE WHEN l.shift = 'afternoon' THEN 'afternoon' ELSE 'morning' END AS shift,
        l."shiftEnd",
        l."previousDay",
        l."daysAgo",
        l.held,
        l."openedAt"
      FROM late l
      JOIN "Warehouse" w ON w.id = l."warehouseId"
      LEFT JOIN "User" u ON u.id = l."workerUserId"
      ORDER BY l.date ASC, l."openedAt" ASC
    `
    return {
      items: rows.map((r) => ({
        handoutId: r.handoutId,
        worker: { userId: r.workerUserId, name: r.workerName },
        warehouse: { id: r.warehouseId, name: r.warehouseName },
        date: r.date,
        shift: (r.shift === 'afternoon' ? 'afternoon' : 'morning') as 'morning' | 'afternoon',
        shiftEnd: r.shiftEnd,
        previousDay: r.previousDay,
        daysAgo: r.daysAgo,
        held: r.held,
        openedAt: r.openedAt,
      })),
    }
  }

  /** History of every handout in a date range (page + totals + packer stats, one SQL). */
  async history(
    tenantId: string,
    warehouseIds: string[] | null,
    q: Omit<HandoutHistoryQuery, 'today' | 'warehouseIds'>,
  ) {
    const { day } = await this.shiftNow(tenantId)
    return loadHandoutHistory(this.prisma, tenantId, { ...q, warehouseIds, today: day })
  }

  /** Handouts of a day (default today) + every handout still open, for the scoped warehouses. */
  async list(tenantId: string, warehouseIds: string[] | null, q: { date?: string; open?: boolean }) {
    const { day } = await this.shiftNow(tenantId)
    const date = q.date && /^\d{4}-\d{2}-\d{2}$/.test(q.date) ? q.date : day
    const rows = await this.prisma.wmsHandout.findMany({
      where: {
        tenantId,
        ...(warehouseIds ? { warehouseId: { in: warehouseIds } } : {}),
        ...(q.open
          ? { status: WmsHandoutStatus.OPEN }
          : { OR: [{ shiftDate: new Date(`${date}T00:00:00Z`) }, { status: WmsHandoutStatus.OPEN }] }),
      },
      orderBy: [{ status: 'asc' }, { openedAt: 'desc' }],
      include: {
        lines: true,
        warehouse: { select: { id: true, name: true } },
        location: { select: { code: true } },
        _count: { select: { prepackBatches: true } },
      },
    })
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.workerUserId))] } },
      select: { id: true, fullName: true, email: true },
    })
    const names = new Map(users.map((u) => [u.id, u.fullName?.trim() || u.email]))
    const parcels = await this.prisma.wmsPrepackBatch.groupBy({
      by: ['handoutId'],
      where: { handoutId: { in: rows.map((r) => r.id) }, kind: 'PACK' },
      _sum: { parcels: true },
    })
    const parcelsBy = new Map(parcels.map((p) => [p.handoutId, p._sum.parcels ?? 0]))
    return {
      date,
      items: rows.map((h) => {
        const t = h.lines.reduce(
          (acc, l) => ({
            taken: acc.taken + l.qtyTaken,
            prepacked: acc.prepacked + l.qtyPrepacked,
            returnedGood: acc.returnedGood + l.qtyReturnedGood,
            returnedDamaged: acc.returnedDamaged + l.qtyReturnedDamaged,
            lost: acc.lost + l.qtyLost,
            held: acc.held + heldOf(l),
          }),
          { taken: 0, prepacked: 0, returnedGood: 0, returnedDamaged: 0, lost: 0, held: 0 },
        )
        return {
          id: h.id,
          code: handoutCode(h.id),
          status: h.status,
          warehouse: h.warehouse,
          worker: { userId: h.workerUserId, name: names.get(h.workerUserId) ?? h.workerUserId },
          location: h.location.code,
          shiftDate: h.shiftDate.toISOString().slice(0, 10),
          shift: h.shift,
          openedAt: h.openedAt,
          closedAt: h.closedAt,
          products: h.lines.length,
          parcels: parcelsBy.get(h.id) ?? 0,
          totals: t,
        }
      }),
    }
  }

  /** Per-packer day metrics for Emballage (taken / packed / returned / damaged / rate). */
  async packerStats(tenantId: string, warehouseIds: string[] | null, q: { date?: string }) {
    const { day } = await this.shiftNow(tenantId)
    const date = q.date && /^\d{4}-\d{2}-\d{2}$/.test(q.date) ? q.date : day
    const rows = await this.prisma.wmsHandout.findMany({
      where: {
        tenantId,
        ...(warehouseIds ? { warehouseId: { in: warehouseIds } } : {}),
        OR: [{ shiftDate: new Date(`${date}T00:00:00Z`) }, { status: WmsHandoutStatus.OPEN }],
      },
      include: { lines: true },
    })
    const byWorker = new Map<
      string,
      {
        workerUserId: string
        taken: number
        packed: number
        returned: number
        damaged: number
        lost: number
        openHandouts: number
        closedHandouts: number
      }
    >()
    for (const h of rows) {
      let row = byWorker.get(h.workerUserId)
      if (!row) {
        row = {
          workerUserId: h.workerUserId,
          taken: 0,
          packed: 0,
          returned: 0,
          damaged: 0,
          lost: 0,
          openHandouts: 0,
          closedHandouts: 0,
        }
        byWorker.set(h.workerUserId, row)
      }
      if (h.status === WmsHandoutStatus.OPEN) row.openHandouts += 1
      else row.closedHandouts += 1
      for (const l of h.lines) {
        row.taken += l.qtyTaken
        row.packed += l.qtyPrepacked
        row.returned += l.qtyReturnedGood
        row.damaged += l.qtyReturnedDamaged
        row.lost += l.qtyLost
      }
    }
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...byWorker.keys()] } },
      select: { id: true, fullName: true, email: true },
    })
    const names = new Map(users.map((u) => [u.id, u.fullName?.trim() || u.email]))
    return {
      date,
      items: [...byWorker.values()]
        .map((r) => ({
          workerUserId: r.workerUserId,
          name: names.get(r.workerUserId) ?? r.workerUserId,
          taken: r.taken,
          packed: r.packed,
          returned: r.returned,
          damaged: r.damaged,
          lost: r.lost,
          openHandouts: r.openHandouts,
          closedHandouts: r.closedHandouts,
          rate: r.taken > 0 ? Math.round((r.packed / r.taken) * 1000) / 10 : 0,
        }))
        .sort((a, b) => b.packed - a.packed || a.name.localeCompare(b.name)),
    }
  }

  /** The worker's own open handout (« Chez toi ») + templates he can pack from it. */
  async mine(tenantId: string, userId: string) {
    const h = await this.prisma.wmsHandout.findFirst({
      where: { tenantId, workerUserId: userId, status: WmsHandoutStatus.OPEN },
      select: { id: true },
    })
    if (!h) return { handout: null, templates: [] }
    const [detail, templates] = await Promise.all([this.detail(tenantId, h.id), this.prepack.listTemplates(tenantId)])
    const held = new Map(detail.lines.map((l) => [l.variantId, l.held]))
    return {
      handout: detail,
      templates: templates
        .map((t) => ({
          ...t,
          maxParcels: Math.min(
            ...t.lines.map((l) => Math.floor((held.get(l.variantId) ?? 0) / l.qty)),
          ),
        }))
        .filter((t) => t.maxParcels > 0),
    }
  }

  // ——— Open / top-up ———

  async open(
    tenantId: string,
    actorUserId: string,
    body: OpenBody,
  ) {
    const t0 = Date.now()
    const mutationId = body.clientMutationId?.trim() || null
    if (mutationId) {
      const cached = await this.readIdempotent(tenantId, actorUserId, `handout:open:${mutationId}`)
      if (cached) return cached as unknown as Awaited<ReturnType<WmsHandoutService['detail']>>
    }
    const wh = await this.assertWarehouse(tenantId, body.warehouseId)
    const worker = await this.workerName(tenantId, body.workerUserId)
    const existing = await this.prisma.wmsHandout.findFirst({
      where: { tenantId, workerUserId: body.workerUserId, status: WmsHandoutStatus.OPEN },
    })
    if (existing && existing.warehouseId !== wh.id) {
      throw new BadRequestException(apiMessage('handout.otherWarehouse', { worker }))
    }
    let handoutId = existing?.id
    let weCreated = false
    if (!handoutId) {
      const loc = await this.prepack.workerLocation(tenantId, wh.id, body.workerUserId, worker)
      const { shiftDate, shift } = await this.shiftNow(tenantId)
      try {
        handoutId = (
          await this.prisma.wmsHandout.create({
            data: {
              tenantId,
              warehouseId: wh.id,
              workerUserId: body.workerUserId,
              locationId: loc.id,
              shiftDate,
              shift,
              openedByUserId: actorUserId,
            },
          })
        ).id
        weCreated = true
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err
        const winner = await this.prisma.wmsHandout.findFirst({
          where: { tenantId, workerUserId: body.workerUserId, status: WmsHandoutStatus.OPEN },
        })
        if (!winner) throw err
        handoutId = winner.id
      }
    }
    if (body.lines?.length) {
      try {
        await this.addLines(tenantId, actorUserId, handoutId, body.lines, {
          allowReserved: body.allowReserved === true,
          skipDetail: true,
          workerName: worker,
          packPlanMixed: body.packPlanMixed,
        })
      } catch (err) {
        // Handout row is committed before lines; drop an empty fresh OPEN so retries stay clean.
        if (weCreated && handoutId) {
          const orphan = await this.prisma.wmsHandout.findFirst({
            where: { id: handoutId, tenantId, status: WmsHandoutStatus.OPEN },
            include: { _count: { select: { lines: true } } },
          })
          if (orphan && orphan._count.lines === 0) {
            await this.prisma.wmsHandout.delete({ where: { id: handoutId } }).catch(() => undefined)
          }
        }
        throw err
      }
    }
    const detail = await this.detail(tenantId, handoutId)
    if (mutationId) {
      await this.writeIdempotent(tenantId, actorUserId, `handout:open:${mutationId}`, 'POST', '/inventory/wms/handouts', detail)
    }
    this.logger.log(
      `[handout.open] ${Date.now() - t0}ms lines=${body.lines?.length ?? 0} warehouse=${wh.id} created=${weCreated}`,
    )
    return detail
  }

  async addLines(
    tenantId: string,
    actorUserId: string,
    handoutId: string,
    input: HandoutLineInput[],
    opts: {
      allowReserved?: boolean
      skipDetail?: boolean
      workerName?: string
      packPlanMixed?: PackPlanMixedEntry[] | null
    } = {},
  ) {
    const t0 = Date.now()
    await this.inventorySettings.assertStockMutationsAllowed(tenantId)
    const h = await this.load(tenantId, handoutId)
    this.assertOpen(h)
    const lines = (Array.isArray(input) ? input : [])
      .map((l) => ({
        variantId: String(l.variantId ?? ''),
        qty: positiveInt(l.qty),
        fromLocationId: l.fromLocationId ?? null,
        // Optional packer instruction: 1 = unit, N = pack ×N (null keeps any earlier instruction).
        packAs: positiveInt(l.packAs) || null,
        packPlan: normalizePlan(l.packPlan),
      }))
      .filter((l) => l.variantId && l.qty > 0)
    if (!lines.length) throw new BadRequestException(apiMessage('wms.invalidQuantity'))
    const variantIds = [...new Set(lines.map((l) => l.variantId))]
    const variants = await this.prisma.variant.findMany({
      where: { tenantId, id: { in: variantIds } },
      select: {
        id: true,
        sku: true,
        title: true,
        isQuantityOffer: true,
        isBundle: true,
        kitPendingShopify: true,
        bundleComponents: { select: { id: true }, take: 1 },
      },
    })
    // Dotations hand out physical items: a quantity offer ("2 pièces") has no stock to hand out.
    const offer = variants.find((v) => v.isQuantityOffer)
    if (offer) throw new BadRequestException(apiMessage('inventory.offerHasNoStock', { title: offer.title || offer.id }))
    const kit = variants.find((v) => isPhysicalKit(v))
    if (kit) {
      const unconfigured = Boolean(kit.kitPendingShopify) || kit.bundleComponents.length === 0
      throw new BadRequestException(
        apiMessage(unconfigured ? 'handout.kitUnconfigured' : 'handout.kitNotPhysical', {
          title: kit.title || kit.id,
          variantId: kit.id,
        }),
      )
    }
    const sku = new Map(variants.map((v) => [v.id, v.sku || v.id.slice(-6)]))
    if (sku.size !== variantIds.length) {
      throw new BadRequestException(apiMessage('inventory.variantNotFound'))
    }
    // syncFormats also ensures the 1× template — no separate per-variant ensureUnitTemplate round-trip.
    const tTpl = Date.now()
    await this.prepack.syncFormats(tenantId, variantIds, actorUserId)
    this.logger.log(`[handout.addLines] syncFormats ${Date.now() - tTpl}ms variants=${variantIds.length}`)
    // The split by format: only existing formats of the product, never more units than handed out.
    const formats = lines.some((l) => l.packPlan.length)
      ? await this.offers.formatSizesOf(tenantId, variantIds)
      : null
    for (const l of lines) {
      if (!l.packPlan.length) continue
      const known = new Set(formats?.get(l.variantId) ?? [1])
      const bad = l.packPlan.find((p) => !known.has(p.size))
      if (bad) throw new BadRequestException(apiMessage('handout.planBadFormat', { sku: sku.get(l.variantId)!, size: bad.size }))
      const planned = l.packPlan.reduce((s, p) => s + p.size * p.bags, 0)
      if (planned > l.qty) {
        throw new BadRequestException(apiMessage('handout.planTooBig', { sku: sku.get(l.variantId)!, planned, qty: l.qty }))
      }
    }
    const incomingMixed = normalizePackPlanMixed(opts.packPlanMixed)
    const mergedMixed = mergePackPlanMixed(await this.readPackPlanMixed(h.id), incomingMixed)
    if (mergedMixed.length) {
      const existingPlans = await this.planOf(h.lines.map((l) => l.id))
      const taken = new Map(h.lines.map((l) => [l.variantId, l.qtyTaken]))
      for (const l of lines) taken.set(l.variantId, (taken.get(l.variantId) ?? 0) + l.qty)
      const needed = new Map<string, number>()
      for (const line of h.lines) {
        for (const p of existingPlans.get(line.id) ?? []) {
          needed.set(line.variantId, (needed.get(line.variantId) ?? 0) + p.size * p.bags)
        }
      }
      for (const l of lines) {
        for (const p of l.packPlan) needed.set(l.variantId, (needed.get(l.variantId) ?? 0) + p.size * p.bags)
      }
      const tpls = await this.prisma.wmsPackTemplate.findMany({
        where: { tenantId, id: { in: mergedMixed.map((m) => m.templateId) } },
        select: { id: true, lines: { select: { variantId: true, qty: true } } },
      })
      const tplById = new Map(tpls.map((t) => [t.id, t]))
      for (const m of mergedMixed) {
        const tpl = tplById.get(m.templateId)
        if (!tpl || tpl.lines.length < 2) throw new BadRequestException(apiMessage('prepack.templateNotFound'))
        for (const tl of tpl.lines) {
          needed.set(tl.variantId, (needed.get(tl.variantId) ?? 0) + tl.qty * m.parcels)
        }
      }
      const missingIds = [...needed.keys()].filter((id) => (taken.get(id) ?? 0) < (needed.get(id) ?? 0))
      if (missingIds.length) {
        const labels = await this.prepack.variantLabels(missingIds)
        const id = missingIds[0]!
        const have = taken.get(id) ?? 0
        const need = needed.get(id) ?? 0
        throw new BadRequestException(
          apiMessage('handout.packPlanShort', {
            sku: labels.get(id)?.sku || labels.get(id)?.title || sku.get(id) || id,
            missing: need - have,
            needed: need,
            qty: have,
          }),
        )
      }
    }
    const sourceKeys = [...new Set(lines.map((l) => l.fromLocationId ?? ''))]
    const sources = new Map<string, { id: string; code: string }>()
    await Promise.all(
      sourceKeys.map(async (key) => {
        const loc = await this.prepack.assertReturnLocation(
          tenantId,
          h.warehouseId,
          key || null,
        )
        sources.set(key, { id: loc.id, code: loc.code })
      }),
    )
    if (!opts.allowReserved) await this.assertNotTakingReserved(tenantId, h.warehouseId, lines, sku)
    const worker = opts.workerName ?? (await this.workerName(tenantId, h.workerUserId))
    const reason = storedReason('handoutOut', { worker })
    const tTx = Date.now()
    await this.prisma.$transaction(async (tx) => {
      const movements: Array<{
        tenantId: string
        variantId: string
        warehouseId: string
        locationFromId: string
        locationToId: string
        qty: number
        handoutId: string
        reason: string
        reasonCode: string | null
        reasonParams: Prisma.InputJsonValue | undefined
        actorUserId: string | null
      }> = []
      const planRows: Array<{ lineId: string; size: number; bags: number }> = []

      for (const l of lines) {
        const from = sources.get(l.fromLocationId ?? '')!
        await this.prepack.moveUnits(tx, {
          tenantId,
          warehouseId: h.warehouseId,
          variantId: l.variantId,
          fromLocationId: from.id,
          toLocationId: h.locationId,
          qty: l.qty,
          reason,
          actorUserId,
          handoutId: h.id,
          check: 'physical',
          skipLedger: true,
          onShort: (available) =>
            new BadRequestException(
              apiMessage('handout.physicalShort', {
                sku: sku.get(l.variantId)!,
                available,
                location: from.code,
                qty: l.qty,
              }),
            ),
        })
        movements.push({
          tenantId,
          variantId: l.variantId,
          warehouseId: h.warehouseId,
          locationFromId: from.id,
          locationToId: h.locationId,
          qty: l.qty,
          handoutId: h.id,
          reason: reason.reason,
          reasonCode: reason.reasonCode ?? null,
          reasonParams: reason.reasonParams
            ? (reason.reasonParams as Prisma.InputJsonValue)
            : undefined,
          actorUserId: actorUserId ?? null,
        })
        const lineId = `hl_${h.id.slice(-8)}_${l.variantId}`
        await tx.$executeRaw`
          INSERT INTO "WmsHandoutLine" (id, "handoutId", "variantId", "qtyTaken", "packAs", "updatedAt")
          VALUES (${lineId}, ${h.id}, ${l.variantId}, ${l.qty}::int, ${l.packAs}::int, CURRENT_TIMESTAMP)
          ON CONFLICT ("handoutId", "variantId")
          DO UPDATE SET "qtyTaken" = "WmsHandoutLine"."qtyTaken" + EXCLUDED."qtyTaken",
            "packAs" = COALESCE(EXCLUDED."packAs", "WmsHandoutLine"."packAs"),
            "updatedAt" = CURRENT_TIMESTAMP
        `
        for (const p of l.packPlan) {
          planRows.push({ lineId, size: p.size, bags: p.bags })
        }
      }

      if (movements.length) {
        await tx.inventoryMovement.createMany({
          data: movements.map((m) => ({
            tenantId: m.tenantId,
            variantId: m.variantId,
            warehouseId: m.warehouseId,
            locationFromId: m.locationFromId,
            locationToId: m.locationToId,
            type: InventoryMovementType.MOVE,
            qty: m.qty,
            handoutId: m.handoutId,
            reason: m.reason,
            reasonCode: m.reasonCode,
            ...(m.reasonParams ? { reasonParams: m.reasonParams } : {}),
            actorUserId: m.actorUserId,
          })),
        })
      }
      if (planRows.length) {
        // One upsert-style insert for all plan bags (top-up increments).
        for (const p of planRows) {
          await tx.$executeRaw`
            INSERT INTO "WmsHandoutLinePlan" (id, "lineId", size, bags)
            VALUES (${`hp_${p.lineId}_${p.size}`}, ${p.lineId}, ${p.size}::int, ${p.bags}::int)
            ON CONFLICT ("lineId", size)
            DO UPDATE SET bags = "WmsHandoutLinePlan".bags + EXCLUDED.bags
          `
        }
      }
    })
    this.logger.log(
      `[handout.addLines] tx ${Date.now() - tTx}ms total ${Date.now() - t0}ms lines=${lines.length}`,
    )
    if (incomingMixed.length) await this.writePackPlanMixed(h.id, mergedMixed)
    this.prepack.notify(tenantId, h.warehouseId)
    if (opts.skipDetail) return null as unknown as Awaited<ReturnType<WmsHandoutService['detail']>>
    return this.detail(tenantId, h.id)
  }

  /**
   * « Étagère » mode: orders reserve loose units. A dotation takes units off the shelf, so it may only take what is
   * not reserved (En main − Engagé − QC − Endommagé). Beyond that the manager must confirm explicitly (409 with the
   * numbers). « Colis prêts uniquement » orders reserve bags, never loose units: nothing to check.
   */
  private async assertNotTakingReserved(
    tenantId: string,
    warehouseId: string,
    lines: Array<{ variantId: string; qty: number }>,
    sku: Map<string, string>,
  ) {
    const settings = await this.inventorySettings.getSettings(tenantId)
    if ((settings.reservationMode ?? 'SHELF') === 'PARCEL_ONLY') return
    const wanted = new Map<string, number>()
    for (const l of lines) wanted.set(l.variantId, (wanted.get(l.variantId) ?? 0) + l.qty)
    const levels = await this.prisma.inventoryLevel.findMany({
      where: { warehouseId, variantId: { in: [...wanted.keys()] } },
      include: LEVEL_LOCATION_SELECT,
    })
    for (const [variantId, qty] of wanted) {
      const p = positionOf(levels.filter((l) => l.variantId === variantId))
      const free = Math.max(0, p.onHand - p.reserved - p.qualityControl - p.damaged)
      if (qty <= free || p.reserved <= 0) continue
      const reserved = Math.min(p.reserved, qty - free)
      throw new ConflictException({
        code: 'HANDOUT_TAKES_RESERVED',
        ...apiMessage('handout.takesReserved', { sku: sku.get(variantId) ?? variantId, reserved, free, qty }),
        variantId,
        reserved,
        free,
      })
    }
  }

  // ——— Pre-packed parcels ———

  async declare(
    tenantId: string,
    actorUserId: string,
    canManage: boolean,
    handoutId: string,
    body: { templateId: string; parcels: number; clientMutationId?: string },
  ) {
    const mutationId = body.clientMutationId?.trim() || null
    if (mutationId) {
      const cached = await this.readIdempotent(
        tenantId,
        actorUserId,
        `handout:prepack:${handoutId}:${mutationId}`,
      )
      if (cached) {
        return cached as unknown as {
          handout: Awaited<ReturnType<WmsHandoutService['detail']>>
          label: {
            code: string
            name: string
            parcels: number
            lines: Array<{ qty: number; title: string; sku: string | null }>
          }
        }
      }
    }
    const parcels = positiveInt(body?.parcels)
    if (!parcels) throw new BadRequestException(apiMessage('wms.invalidQuantity'))
    await this.inventorySettings.assertStockMutationsAllowed(tenantId)
    const h = await this.load(tenantId, handoutId)
    this.assertOpen(h)
    if (!canManage && h.workerUserId !== actorUserId) throw new ForbiddenException(apiMessage('handout.notYours'))
    const tpl = await this.prisma.wmsPackTemplate.findFirst({
      where: { id: body.templateId, tenantId },
      include: { lines: true },
    })
    if (!tpl) throw new NotFoundException(apiMessage('prepack.templateNotFound'))
    if (!tpl.active) throw new BadRequestException(apiMessage('prepack.templateInactive'))
    const [to, worker, labels] = await Promise.all([
      this.prepack.prepackLocation(tenantId, h.warehouseId),
      this.workerName(tenantId, h.workerUserId),
      this.prepack.variantLabels(tpl.lines.map((l) => l.variantId)),
    ])
    const reason = storedReason('prepackDeclare', { code: tpl.name, parcels, worker })
    let assigned = 0
    await this.prisma.$transaction(async (tx) => {
      for (const l of tpl.lines) {
        const need = l.qty * parcels
        const n = await tx.$executeRaw`
          UPDATE "WmsHandoutLine"
          SET "qtyPrepacked" = "qtyPrepacked" + ${need}::int, "updatedAt" = CURRENT_TIMESTAMP
          WHERE "handoutId" = ${h.id} AND "variantId" = ${l.variantId}
            AND "qtyTaken" - "qtyPrepacked" - "qtyReturnedGood" - "qtyReturnedDamaged" - "qtyLost" >= ${need}::int
        `
        if (!n) {
          const line = await tx.wmsHandoutLine.findUnique({
            where: { handoutId_variantId: { handoutId: h.id, variantId: l.variantId } },
          })
          const label = labels.get(l.variantId)
          throw new BadRequestException(
            apiMessage('handout.notHeld', {
              sku: label?.sku || label?.title || l.variantId,
              worker,
              held: line ? heldOf(line) : 0,
              qty: need,
            }),
          )
        }
      }
      await this.prepack.moveUnitsMany(
        tx,
        tpl.lines.map((l) => ({
          tenantId,
          warehouseId: h.warehouseId,
          variantId: l.variantId,
          fromLocationId: h.locationId,
          toLocationId: to.id,
          qty: l.qty * parcels,
          reason,
          actorUserId,
          handoutId: h.id,
          skipLedger: true,
        })),
        { skipLedger: true },
      )
      await tx.inventoryMovement.createMany({
        data: tpl.lines.map((l) => ({
          tenantId,
          variantId: l.variantId,
          warehouseId: h.warehouseId,
          locationFromId: h.locationId,
          locationToId: to.id,
          type: InventoryMovementType.MOVE,
          qty: l.qty * parcels,
          handoutId: h.id,
          reason: reason.reason,
          reasonCode: reason.reasonCode,
          ...(reason.reasonParams ? { reasonParams: reason.reasonParams } : {}),
          actorUserId,
        })),
      })
      await tx.$executeRaw`
        INSERT INTO "WmsPrepackStock" (id, "tenantId", "warehouseId", "templateId", "qtyParcels", "updatedAt")
        VALUES (${`ps_${h.warehouseId.slice(-8)}_${tpl.id}`}, ${tenantId}, ${h.warehouseId}, ${tpl.id}, ${parcels}::int, CURRENT_TIMESTAMP)
        ON CONFLICT ("warehouseId", "templateId")
        DO UPDATE SET "qtyParcels" = "WmsPrepackStock"."qtyParcels" + EXCLUDED."qtyParcels", "updatedAt" = CURRENT_TIMESTAMP
      `
      await tx.wmsPrepackBatch.create({
        data: {
          tenantId,
          warehouseId: h.warehouseId,
          templateId: tpl.id,
          kind: 'PACK',
          parcels,
          handoutId: h.id,
          workerUserId: h.workerUserId,
          actorUserId,
        },
      })
      const ids = await this.prepack.assignFreeBagsFifo(tx, {
        tenantId,
        warehouseId: h.warehouseId,
        templateId: tpl.id,
        bags: parcels,
      })
      assigned = ids.length
    })
    dbTrafficMeter.freezeRequest()
    this.prepack.notify(tenantId, h.warehouseId)
    // Complex multi-line waits: fallback promote only when the set-based path took none.
    if (!assigned) {
      void this.inventorySettings
        .getSettings(tenantId)
        .then((settings) =>
          settings.reservationMode === 'PARCEL_ONLY'
            ? this.prepack.promoteAwaitingParcelFifo(tenantId, h.warehouseId)
            : undefined,
        )
        .catch(() => undefined)
    }
    const result = {
      handout: await this.detail(tenantId, h.id),
      label: {
        code: tpl.code,
        name: tpl.name,
        parcels,
        lines: tpl.lines.map((l) => ({
          qty: l.qty,
          title: labels.get(l.variantId)?.title ?? '',
          sku: labels.get(l.variantId)?.sku ?? null,
        })),
      },
    }
    if (mutationId) {
      await this.writeIdempotent(
        tenantId,
        actorUserId,
        `handout:prepack:${handoutId}:${mutationId}`,
        'POST',
        `/inventory/wms/handouts/${handoutId}/prepack`,
        result,
      )
    }
    return result
  }

  private async readIdempotent(tenantId: string, userId: string, key: string) {
    const row = await this.prisma.apiIdempotencyRecord.findUnique({
      where: { tenantId_userId_key: { tenantId, userId, key } },
    })
    if (!row || row.expiresAt.getTime() < Date.now()) return null
    return row.responseJson
  }

  private async writeIdempotent(
    tenantId: string,
    userId: string,
    key: string,
    method: string,
    path: string,
    responseJson: unknown,
  ) {
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)
    await this.prisma.apiIdempotencyRecord.upsert({
      where: { tenantId_userId_key: { tenantId, userId, key } },
      create: {
        tenantId,
        userId,
        key,
        method,
        path,
        statusCode: 200,
        responseJson: responseJson as object,
        expiresAt,
      },
      update: {
        statusCode: 200,
        responseJson: responseJson as object,
        expiresAt,
      },
    })
  }

  // ——— Evening return ———

  async returnLines(tenantId: string, actorUserId: string, handoutId: string, body: { lines: ReturnLineInput[] }) {
    await this.inventorySettings.assertStockMutationsAllowed(tenantId)
    const h = await this.load(tenantId, handoutId)
    this.assertOpen(h)
    const lines = (Array.isArray(body?.lines) ? body.lines : [])
      .map((l) => ({ ...l, good: positiveInt(l.good), damaged: positiveInt(l.damaged) }))
      .filter((l) => l.variantId && (l.good > 0 || l.damaged > 0))
    if (!lines.length) throw new BadRequestException(apiMessage('wms.invalidQuantity'))
    for (const l of lines) {
      if (l.damaged > 0 && !(HANDOUT_DAMAGE_REASONS as readonly string[]).includes(String(l.damageReason))) {
        throw new BadRequestException(apiMessage('handout.damageReasonRequired'))
      }
      if (l.photoKey && !l.photoKey.startsWith(`${tenantId}/`)) {
        throw new BadRequestException(apiMessage('handout.photoInvalid'))
      }
    }
    const targets = new Map<string, string>()
    for (const l of lines) {
      const key = l.toLocationId ?? ''
      if (l.good > 0 && !targets.has(key)) {
        targets.set(key, (await this.prepack.assertReturnLocation(tenantId, h.warehouseId, l.toLocationId)).id)
      }
    }
    const [damagedLoc, worker, labels] = await Promise.all([
      this.prepack.damagedLocation(tenantId, h.warehouseId),
      this.workerName(tenantId, h.workerUserId),
      this.prepack.variantLabels(lines.map((l) => l.variantId)),
    ])
    await this.prisma.$transaction(async (tx) => {
      for (const l of lines) {
        const total = l.good + l.damaged
        const n = await tx.$executeRaw`
          UPDATE "WmsHandoutLine"
          SET "qtyReturnedGood" = "qtyReturnedGood" + ${l.good}::int,
              "qtyReturnedDamaged" = "qtyReturnedDamaged" + ${l.damaged}::int,
              "updatedAt" = CURRENT_TIMESTAMP
          WHERE "handoutId" = ${h.id} AND "variantId" = ${l.variantId}
            AND "qtyTaken" - "qtyPrepacked" - "qtyReturnedGood" - "qtyReturnedDamaged" - "qtyLost" >= ${total}::int
        `
        if (!n) {
          const line = await tx.wmsHandoutLine.findUnique({
            where: { handoutId_variantId: { handoutId: h.id, variantId: l.variantId } },
          })
          const label = labels.get(l.variantId)
          throw new BadRequestException(
            apiMessage('handout.notHeld', {
              sku: label?.sku || label?.title || l.variantId,
              worker,
              held: line ? heldOf(line) : 0,
              qty: total,
            }),
          )
        }
        if (l.good > 0) {
          await this.prepack.moveUnits(tx, {
            tenantId,
            warehouseId: h.warehouseId,
            variantId: l.variantId,
            fromLocationId: h.locationId,
            toLocationId: targets.get(l.toLocationId ?? '')!,
            qty: l.good,
            reason: storedReason('handoutReturn', { worker }),
            actorUserId,
            handoutId: h.id,
          })
        }
        if (l.damaged > 0) {
          await this.bookDamaged(tx, h, {
            variantId: l.variantId,
            qty: l.damaged,
            locationId: damagedLoc.id,
            worker,
            actorUserId,
            reasonCode: String(l.damageReason),
            note: l.note,
            photoKey: l.photoKey,
            photoMimeType: l.photoMimeType,
          })
        }
      }
    })
    this.prepack.notify(tenantId, h.warehouseId)
    return this.detail(tenantId, h.id)
  }


  /** Damaged units: handout location → Endommagé (bucket + damaged counter) + the damage report. */
  private async bookDamaged(
    tx: Prisma.TransactionClient,
    h: WmsHandout,
    a: {
      variantId: string
      qty: number
      locationId: string
      worker: string
      actorUserId: string
      reasonCode: string
      note?: string | null
      photoKey?: string | null
      photoMimeType?: string | null
    },
  ) {
    await this.prepack.moveUnits(tx, {
      tenantId: h.tenantId,
      warehouseId: h.warehouseId,
      variantId: a.variantId,
      fromLocationId: h.locationId,
      toLocationId: a.locationId,
      qty: a.qty,
      reason: storedReason('handoutDamaged', { worker: a.worker }),
      actorUserId: a.actorUserId,
      handoutId: h.id,
      toBucket: 'ENDOMMAGE',
    })
    await this.stock.markDamagedAtLocation(tx, {
      variantId: a.variantId,
      warehouseId: h.warehouseId,
      locationId: a.locationId,
      qty: a.qty,
    })
    await tx.wmsDamageReport.create({
      data: {
        tenantId: h.tenantId,
        warehouseId: h.warehouseId,
        variantId: a.variantId,
        locationId: a.locationId,
        qty: a.qty,
        source: WmsDamageSource.HANDOUT_RETURN,
        reasonCode: a.reasonCode,
        note: a.note?.trim().slice(0, 500) || null,
        photoStorageKey: a.photoKey || null,
        photoMimeType: a.photoKey ? a.photoMimeType || null : null,
        handoutId: h.id,
        reportedByUserId: a.actorUserId,
      },
    })
  }

  /** Units the packer did not bring back: written off from his location (« perte dotation »). */
  private async bookLoss(
    tx: Prisma.TransactionClient,
    h: WmsHandout,
    a: { variantId: string; qty: number; worker: string; actorUserId: string },
  ) {
    await this.stock.writeOffAtLocation(tx, {
      tenantId: h.tenantId,
      variantId: a.variantId,
      warehouseId: h.warehouseId,
      locationId: h.locationId,
      qty: a.qty,
    })
    await tx.inventoryMovement.create({
      data: {
        tenantId: h.tenantId,
        variantId: a.variantId,
        warehouseId: h.warehouseId,
        locationFromId: h.locationId,
        type: InventoryMovementType.ADJUST,
        qty: -a.qty,
        fromBucket: 'DISPONIBLE',
        toBucket: 'RETIRE',
        handoutId: h.id,
        ...storedReason('handoutLoss', { worker: a.worker }),
        actorUserId: a.actorUserId,
      },
    })
  }

  // ——— End of day (one step: bags + loose units + damaged + close) ———

  /**
   * « Retour »: declare bags (+ optional mixed) + optional returns/damage in one transaction.
   * `close: true` (default) also books any gap and closes the handout.
   * `close: false` leaves leftover units held (mid-shift Enregistrer).
   * Declared bags promote awaiting orders FIFO the same way as `/prepack`.
   */
  async finish(tenantId: string, actorUserId: string, handoutId: string, body: FinishInput) {
    const mutationId = body?.clientMutationId?.trim() || null
    const doClose = body?.close !== false
    const idemKey = `handout:finish:${handoutId}:${doClose ? 'close' : 'save'}:${mutationId}`
    if (mutationId) {
      const cached = await this.readIdempotent(tenantId, actorUserId, idemKey)
      if (cached) return cached as unknown as Awaited<ReturnType<WmsHandoutService['detail']>>
    }
    await this.inventorySettings.assertStockMutationsAllowed(tenantId)
    const h = await this.load(tenantId, handoutId)
    this.assertOpen(h)
    const worker = await this.workerName(tenantId, h.workerUserId).catch(() => h.workerUserId)
    const labels = await this.prepack.variantLabels(h.lines.map((l) => l.variantId))
    const input = new Map<string, FinishLineInput>()
    for (const raw of Array.isArray(body?.lines) ? body.lines : []) {
      const id = String(raw?.variantId ?? '')
      if (!id) continue
      if (!h.lines.some((l) => l.variantId === id)) throw new BadRequestException(apiMessage('inventory.variantNotFound'))
      input.set(id, raw)
    }

    // Mixed multi-line templates declared in the same step.
    type MixedPlan = {
      tpl: { id: string; code: string; name: string; lines: Array<{ variantId: string; qty: number }> }
      parcels: number
    }
    const mixedPlans: MixedPlan[] = []
    const mixedUnits = new Map<string, number>()
    const mixedRaw = Array.isArray(body?.mixedBags) ? body.mixedBags : []
    if (mixedRaw.length) {
      const ids = [...new Set(mixedRaw.map((m) => String(m?.templateId ?? '')).filter(Boolean))]
      const found = await this.prisma.wmsPackTemplate.findMany({
        where: { tenantId, id: { in: ids }, active: true },
        include: { lines: true },
      })
      const byId = new Map(found.map((t) => [t.id, t]))
      for (const raw of mixedRaw) {
        const parcels = positiveInt(raw?.parcels)
        if (!parcels) continue
        const tpl = byId.get(String(raw?.templateId ?? ''))
        if (!tpl) throw new NotFoundException(apiMessage('prepack.templateNotFound'))
        if (tpl.lines.length < 2) {
          throw new BadRequestException(apiMessage('handout.planBadFormat', { sku: tpl.code, size: 0 }))
        }
        for (const l of tpl.lines) {
          if (!h.lines.some((hl) => hl.variantId === l.variantId)) {
            throw new BadRequestException(apiMessage('inventory.variantNotFound'))
          }
          mixedUnits.set(l.variantId, (mixedUnits.get(l.variantId) ?? 0) + l.qty * parcels)
        }
        mixedPlans.push({
          tpl: { id: tpl.id, code: tpl.code, name: tpl.name, lines: tpl.lines.map((l) => ({ variantId: l.variantId, qty: l.qty })) },
          parcels,
        })
      }
    }

    type Plan = {
      line: (typeof h.lines)[number]
      bags: Array<{ size: number; count: number }>
      good: number
      damaged: number
      mixed: number
      gap: number
      accounted: number
      raw: FinishLineInput | undefined
    }
    const plans: Plan[] = h.lines.map((line) => {
      let raw = input.get(line.variantId)
      const bags = normalizeBags(raw?.bags)
      const good = positiveInt(raw?.good)
      const damaged = positiveInt(raw?.damaged)
      const mixed = mixedUnits.get(line.variantId) ?? 0
      const accounted = bags.reduce((n, b) => n + b.size * b.count, 0) + good + damaged + mixed
      const held = heldOf(line)
      if (accounted > held) {
        const label = labels.get(line.variantId)
        throw new BadRequestException(
          apiMessage('handout.notHeld', { sku: label?.sku || label?.title || line.variantId, worker, held, qty: accounted }),
        )
      }
      // Compact UI may omit the reason; default to OTHER (optional note still stored).
      if (damaged > 0 && !(HANDOUT_DAMAGE_REASONS as readonly string[]).includes(String(raw?.damageReason))) {
        raw = { ...(raw ?? { variantId: line.variantId }), damageReason: 'OTHER' }
      }
      if (raw?.photoKey && !raw.photoKey.startsWith(`${tenantId}/`)) {
        throw new BadRequestException(apiMessage('handout.photoInvalid'))
      }
      const gap = doClose ? held - accounted : 0
      return { line, bags, good, damaged, mixed, gap, accounted, raw }
    })
    const missing = plans.reduce((n, p) => n + p.gap, 0)
    const gapReason = String(body?.gapReason ?? '')
    const gapNote = body?.gapNote?.trim().slice(0, 900) || null
    const chargeGapToWorker = body?.chargeGapToWorker !== false
    if (doClose && missing > 0) {
      if (!(HANDOUT_GAP_REASONS as readonly string[]).includes(gapReason)) {
        throw new BadRequestException(apiMessage('handout.gapReasonRequired', { missing }))
      }
      if (gapReason === 'OTHER' && !gapNote) throw new BadRequestException(apiMessage('handout.noteRequired', { missing }))
    }
    const closeNote =
      doClose && missing > 0
        ? `[${gapReason}][${chargeGapToWorker ? 'CHARGE' : 'NO_CHARGE'}]${gapNote ? ` ${gapNote}` : ''}`.slice(0, 1000)
        : null

    // Bag models of the formats being made (single-product bags by size).
    const bagVariantIds = [...new Set(plans.filter((p) => p.bags.length).map((p) => p.line.variantId))]
    const templates = new Map<string, { id: string; code: string; name: string }>()
    if (bagVariantIds.length) {
      await this.prepack.syncFormats(tenantId, bagVariantIds, actorUserId)
      const found = await this.prisma.wmsPackTemplate.findMany({
        where: {
          tenantId,
          active: true,
          signature: { in: plans.flatMap((p) => p.bags.map((b) => `${p.line.variantId}:${b.size}`)) },
        },
        select: { id: true, code: true, name: true, signature: true },
      })
      for (const t of found) templates.set(t.signature, { id: t.id, code: t.code, name: t.name })
      for (const p of plans) {
        const bad = p.bags.find((b) => !templates.has(`${p.line.variantId}:${b.size}`))
        if (bad) {
          const label = labels.get(p.line.variantId)
          throw new BadRequestException(
            apiMessage('handout.planBadFormat', { sku: label?.sku || label?.title || p.line.variantId, size: bad.size }),
          )
        }
      }
    }
    const needsPrepack = bagVariantIds.length > 0 || mixedPlans.length > 0
    const [prepackLoc, goodTarget, damagedLoc] = await Promise.all([
      needsPrepack ? this.prepack.prepackLocation(tenantId, h.warehouseId) : Promise.resolve(null),
      plans.some((p) => p.good > 0)
        ? this.prepack.assertReturnLocation(tenantId, h.warehouseId, body?.toLocationId ?? null)
        : Promise.resolve(null),
      plans.some((p) => p.damaged > 0)
        ? this.prepack.damagedLocation(tenantId, h.warehouseId)
        : Promise.resolve(null),
    ])

    const t0 = Date.now()
    const step = (label: string, since: number) => {
      this.logger.log(`[handout.finish] ${label}=${Date.now() - since}ms handout=${h.id}`)
      return Date.now()
    }
    let t = t0

    // Aggregate per format / variant — never loop per bag.
    type FormatPlan = { templateId: string; name: string; parcels: number; variantId: string; units: number }
    const formats: FormatPlan[] = []
    for (const p of plans) {
      for (const b of p.bags) {
        const tpl = templates.get(`${p.line.variantId}:${b.size}`)!
        formats.push({
          templateId: tpl.id,
          name: tpl.name,
          parcels: b.count,
          variantId: p.line.variantId,
          units: b.size * b.count,
        })
      }
    }
    const prepackUnitsByVariant = new Map<string, number>()
    const bumpPrepack = (variantId: string, qty: number) =>
      prepackUnitsByVariant.set(variantId, (prepackUnitsByVariant.get(variantId) ?? 0) + qty)
    for (const f of formats) bumpPrepack(f.variantId, f.units)
    for (const m of mixedPlans) {
      for (const l of m.tpl.lines) bumpPrepack(l.variantId, l.qty * m.parcels)
    }
    const lineDeltas = new Map<
      string,
      { lineId: string; variantId: string; bagUnits: number; good: number; damaged: number; gap: number; mixed: number }
    >()
    for (const p of plans) {
      const bagUnits = p.bags.reduce((n, b) => n + b.size * b.count, 0)
      lineDeltas.set(p.line.variantId, {
        lineId: p.line.id,
        variantId: p.line.variantId,
        bagUnits,
        good: p.good,
        damaged: p.damaged,
        gap: p.gap,
        mixed: p.mixed,
      })
    }

    const assignedOrderIds: string[] = []
    await this.prisma.$transaction(
      async (tx) => {
        if (doClose) {
          const closed = await tx.wmsHandout.updateMany({
            where: { id: h.id, tenantId, status: WmsHandoutStatus.OPEN },
            data: { status: WmsHandoutStatus.CLOSED, closedAt: new Date(), closedByUserId: actorUserId, closeNote },
          })
          if (!closed.count) throw new BadRequestException(apiMessage('handout.closed'))
        } else {
          const stillOpen = await tx.wmsHandout.count({ where: { id: h.id, tenantId, status: WmsHandoutStatus.OPEN } })
          if (!stillOpen) throw new BadRequestException(apiMessage('handout.closed'))
        }
        t = step('closeRow', t)

        // Mixed prepacked qty first (same lines as bags) — one UPDATE per affected line via VALUES.
        for (const m of mixedPlans) {
          for (const l of m.tpl.lines) {
            const need = l.qty * m.parcels
            const n = await tx.$executeRaw`
              UPDATE "WmsHandoutLine"
              SET "qtyPrepacked" = "qtyPrepacked" + ${need}::int, "updatedAt" = CURRENT_TIMESTAMP
              WHERE "handoutId" = ${h.id} AND "variantId" = ${l.variantId}
                AND "qtyTaken" - "qtyPrepacked" - "qtyReturnedGood" - "qtyReturnedDamaged" - "qtyLost" >= ${need}::int
            `
            if (!n) {
              const label = labels.get(l.variantId)
              const line = h.lines.find((x) => x.variantId === l.variantId)
              throw new BadRequestException(
                apiMessage('handout.notHeld', {
                  sku: label?.sku || label?.title || l.variantId,
                  worker,
                  held: line ? heldOf(line) : 0,
                  qty: need,
                }),
              )
            }
          }
        }

        const activeLines = [...lineDeltas.values()].filter(
          (d) => d.bagUnits + d.good + d.damaged + d.gap > 0,
        )
        for (const d of activeLines) {
          const need = d.bagUnits + d.good + d.damaged + d.gap
          const n = await tx.$executeRaw`
            UPDATE "WmsHandoutLine"
            SET "qtyPrepacked" = "qtyPrepacked" + ${d.bagUnits}::int,
                "qtyReturnedGood" = "qtyReturnedGood" + ${d.good}::int,
                "qtyReturnedDamaged" = "qtyReturnedDamaged" + ${d.damaged}::int,
                "qtyLost" = "qtyLost" + ${d.gap}::int,
                "updatedAt" = CURRENT_TIMESTAMP
            WHERE id = ${d.lineId}
              AND "qtyTaken" - "qtyPrepacked" - "qtyReturnedGood" - "qtyReturnedDamaged" - "qtyLost" >= ${need}::int
          `
          if (!n) {
            const label = labels.get(d.variantId)
            const line = h.lines.find((x) => x.variantId === d.variantId)
            throw new BadRequestException(
              apiMessage('handout.notHeld', {
                sku: label?.sku || label?.title || d.variantId,
                worker,
                held: line ? heldOf(line) : 0,
                qty: need,
              }),
            )
          }
        }
        t = step('lines', t)

        const moves: MoveUnitsArgs[] = []
        for (const [variantId, qty] of prepackUnitsByVariant) {
          if (!prepackLoc) continue
          moves.push({
            tenantId,
            warehouseId: h.warehouseId,
            variantId,
            fromLocationId: h.locationId,
            toLocationId: prepackLoc.id,
            qty,
            reason: storedReason('prepackDeclare', { code: 'bags', parcels: qty, worker }),
            actorUserId,
            handoutId: h.id,
            skipLedger: true,
          })
        }
        for (const p of plans) {
          if (p.good <= 0) continue
          moves.push({
            tenantId,
            warehouseId: h.warehouseId,
            variantId: p.line.variantId,
            fromLocationId: h.locationId,
            toLocationId: goodTarget!.id,
            qty: p.good,
            reason: storedReason('handoutReturn', { worker }),
            actorUserId,
            handoutId: h.id,
            skipLedger: true,
          })
        }
        for (const p of plans) {
          if (p.damaged <= 0) continue
          moves.push({
            tenantId,
            warehouseId: h.warehouseId,
            variantId: p.line.variantId,
            fromLocationId: h.locationId,
            toLocationId: damagedLoc!.id,
            qty: p.damaged,
            reason: storedReason('handoutDamaged', { worker }),
            actorUserId,
            handoutId: h.id,
            toBucket: 'ENDOMMAGE',
            skipLedger: true,
          })
        }
        if (moves.length) {
          await this.prepack.moveUnitsMany(tx, moves, { skipLedger: true })
          await tx.inventoryMovement.createMany({
            data: moves.map((m) => ({
              tenantId: m.tenantId,
              variantId: m.variantId,
              warehouseId: m.warehouseId,
              locationFromId: m.fromLocationId,
              locationToId: m.toLocationId,
              type: InventoryMovementType.MOVE,
              qty: m.qty,
              handoutId: m.handoutId ?? null,
              toBucket: m.toBucket ?? null,
              reason: m.reason.reason,
              reasonCode: m.reason.reasonCode,
              ...(m.reason.reasonParams ? { reasonParams: m.reason.reasonParams } : {}),
              actorUserId: m.actorUserId ?? null,
            })),
          })
        }
        t = step('moves', t)

        const stockUpserts = [
          ...formats.map((f) => ({ templateId: f.templateId, parcels: f.parcels })),
          ...mixedPlans.map((m) => ({ templateId: m.tpl.id, parcels: m.parcels })),
        ]
        if (stockUpserts.length) {
          const values = Prisma.join(
            stockUpserts.map(
              (s) =>
                Prisma.sql`(
                  ${`ps_${h.warehouseId.slice(-8)}_${s.templateId}`},
                  ${tenantId},
                  ${h.warehouseId},
                  ${s.templateId},
                  ${s.parcels}::int,
                  CURRENT_TIMESTAMP
                )`,
            ),
          )
          await tx.$executeRaw`
            INSERT INTO "WmsPrepackStock" (id, "tenantId", "warehouseId", "templateId", "qtyParcels", "updatedAt")
            VALUES ${values}
            ON CONFLICT ("warehouseId", "templateId")
            DO UPDATE SET
              "qtyParcels" = "WmsPrepackStock"."qtyParcels" + EXCLUDED."qtyParcels",
              "updatedAt" = CURRENT_TIMESTAMP
          `
          await tx.wmsPrepackBatch.createMany({
            data: stockUpserts.map((s) => ({
              tenantId,
              warehouseId: h.warehouseId,
              templateId: s.templateId,
              kind: 'PACK' as const,
              parcels: s.parcels,
              handoutId: h.id,
              workerUserId: h.workerUserId,
              actorUserId,
            })),
          })
          // Set-based bag → oldest waiting order (1× that template).
          for (const s of stockUpserts) {
            const ids = await this.prepack.assignFreeBagsFifo(tx, {
              tenantId,
              warehouseId: h.warehouseId,
              templateId: s.templateId,
              bags: s.parcels,
            })
            assignedOrderIds.push(...ids)
          }
        }
        t = step('prepack+assign', t)

        const damagedPlans = plans.filter((p) => p.damaged > 0)
        if (damagedPlans.length) {
          for (const p of damagedPlans) {
            await this.stock.markDamagedAtLocation(tx, {
              variantId: p.line.variantId,
              warehouseId: h.warehouseId,
              locationId: damagedLoc!.id,
              qty: p.damaged,
            })
          }
          await tx.wmsDamageReport.createMany({
            data: damagedPlans.map((p) => ({
              tenantId,
              warehouseId: h.warehouseId,
              variantId: p.line.variantId,
              locationId: damagedLoc!.id,
              qty: p.damaged,
              source: WmsDamageSource.HANDOUT_RETURN,
              reasonCode: String(p.raw?.damageReason),
              note: p.raw?.note?.trim().slice(0, 500) || null,
              photoStorageKey: p.raw?.photoKey || null,
              photoMimeType: p.raw?.photoKey ? p.raw?.photoMimeType || null : null,
              handoutId: h.id,
              reportedByUserId: actorUserId,
            })),
          })
        }

        const lossPlans = plans.filter((p) => p.gap > 0)
        if (lossPlans.length) {
          for (const p of lossPlans) {
            await this.stock.writeOffAtLocation(tx, {
              tenantId,
              variantId: p.line.variantId,
              warehouseId: h.warehouseId,
              locationId: h.locationId,
              qty: p.gap,
            })
          }
          await tx.inventoryMovement.createMany({
            data: lossPlans.map((p) => {
              const reason = storedReason('handoutLoss', { worker })
              return {
                tenantId,
                variantId: p.line.variantId,
                warehouseId: h.warehouseId,
                locationFromId: h.locationId,
                type: InventoryMovementType.ADJUST,
                qty: -p.gap,
                fromBucket: 'DISPONIBLE',
                toBucket: 'RETIRE',
                handoutId: h.id,
                reason: reason.reason,
                reasonCode: reason.reasonCode,
                ...(reason.reasonParams ? { reasonParams: reason.reasonParams } : {}),
                actorUserId,
              }
            }),
          })
        }
        t = step('damage+loss', t)
      },
      { timeout: 30_000, maxWait: 10_000 },
    )
    step('txTotal', t0)

    // Post-commit side effects — do not count on the request query budget.
    dbTrafficMeter.freezeRequest()
    this.prepack.notify(tenantId, h.warehouseId)
    if (needsPrepack && !assignedOrderIds.length) {
      void this.inventorySettings
        .getSettings(tenantId)
        .then((settings) =>
          settings.reservationMode === 'PARCEL_ONLY'
            ? this.prepack.promoteAwaitingParcelFifo(tenantId, h.warehouseId)
            : undefined,
        )
        .catch(() => undefined)
    }
    const bagsCount =
      plans.reduce((n, p) => n + p.bags.reduce((m, b) => m + b.count, 0), 0) +
      mixedPlans.reduce((n, m) => n + m.parcels, 0)
    if (this.activity) {
      void this.activity
        .append(this.prisma, {
          tenantId,
          actorUserId,
          action: 'wms.handout.close',
          entityType: 'WmsHandout',
          entityId: h.id,
          summaryParams: { worker, missing: doClose ? missing : 0 },
          description: doClose
            ? `Dotation ${worker} clôturée — retour (écart ${missing}${missing > 0 ? `, ${gapReason}${chargeGapToWorker ? '' : ', non imputé'}` : ''})`
            : `Dotation ${worker} — retour enregistré (${bagsCount} sacs, reste ouvert)`,
          source: AuditSource.WEB,
          metadata: {
            module: 'wms',
            warehouseId: h.warehouseId,
            missing: doClose ? missing : 0,
            gapReason: doClose && missing > 0 ? gapReason : null,
            chargeGapToWorker: doClose && missing > 0 ? chargeGapToWorker : null,
            finish: true,
            close: doClose,
            bags: bagsCount,
            returnedGood: plans.reduce((n, p) => n + p.good, 0),
            returnedDamaged: plans.reduce((n, p) => n + p.damaged, 0),
            assignedOrders: assignedOrderIds.length,
          },
        })
        .catch(() => undefined)
    }
    const result = await this.detail(tenantId, h.id)
    this.logger.log(
      `[handout.finish] total=${Date.now() - t0}ms bags=${bagsCount} formats=${formats.length + mixedPlans.length} assigned=${assignedOrderIds.length} close=${doClose}`,
    )
    if (mutationId) {
      await this.writeIdempotent(tenantId, actorUserId, idemKey, 'POST', `/inventory/wms/handouts/${handoutId}/finish`, result)
    }
    return result
  }

  // ——— Close ———

  async close(tenantId: string, actorUserId: string, handoutId: string, body: { note?: string | null }) {
    const h = await this.load(tenantId, handoutId)
    this.assertOpen(h)
    const missing = h.lines.reduce((s, l) => s + heldOf(l), 0)
    const note = body?.note?.trim().slice(0, 1000) || null
    if (missing > 0 && !note) {
      throw new BadRequestException(apiMessage('handout.noteRequired', { missing }))
    }
    if (missing > 0) await this.inventorySettings.assertStockMutationsAllowed(tenantId)
    const worker = await this.workerName(tenantId, h.workerUserId).catch(() => h.workerUserId)
    await this.prisma.$transaction(async (tx) => {
      const closed = await tx.wmsHandout.updateMany({
        where: { id: h.id, status: WmsHandoutStatus.OPEN },
        data: { status: WmsHandoutStatus.CLOSED, closedAt: new Date(), closedByUserId: actorUserId, closeNote: note },
      })
      if (!closed.count) throw new BadRequestException(apiMessage('handout.closed'))
      for (const l of h.lines) {
        const gap = heldOf(l)
        if (gap <= 0) continue
        await tx.wmsHandoutLine.update({ where: { id: l.id }, data: { qtyLost: { increment: gap } } })
        await this.bookLoss(tx, h, { variantId: l.variantId, qty: gap, worker, actorUserId })
      }
    })
    if (this.activity) {
      await this.activity.append(this.prisma, {
        tenantId,
        actorUserId,
        action: 'wms.handout.close',
        entityType: 'WmsHandout',
        entityId: h.id,
        summaryParams: { worker, missing },
        description: `Dotation ${worker} clôturée (écart ${missing})`,
        source: AuditSource.WEB,
        metadata: { module: 'wms', warehouseId: h.warehouseId, missing },
      })
    }
    if (missing > 0) this.prepack.notify(tenantId, h.warehouseId)
    return this.detail(tenantId, h.id)
  }

  /** People a manager can hand stock to: warehouse workers first, then the other active members. */
  async workers(tenantId: string) {
    const rows = await this.prisma.membership.findMany({
      where: {
        tenantId,
        disabledAt: null,
        role: { in: [MembershipRole.PREPARATEUR, MembershipRole.AGENT, MembershipRole.TENANT_ADMIN, MembershipRole.OWNER] },
      },
      select: {
        userId: true,
        role: true,
        user: { select: { fullName: true, email: true, phone: true, status: true } },
      },
    })
    return rows
      .map((m) => {
        // Floor packers have no app login (the account is DISABLED until they are given an access).
        const staffOnly = m.user.status === UserStatus.DISABLED
        return {
          userId: m.userId,
          name: m.user.fullName?.trim() || m.user.email || m.user.phone || '',
          phone: m.user.phone,
          worker: m.role === MembershipRole.PREPARATEUR || staffOnly,
          staffOnly,
        }
      })
      .sort(
        (a, b) =>
          Number(b.worker) - Number(a.worker) ||
          Number(b.staffOnly) - Number(a.staffOnly) ||
          a.name.localeCompare(b.name),
      )
  }

  /** Stock locations a handout can be taken from / returned to (with the product quantities). */
  async sourceLocations(tenantId: string, warehouseId: string, variantId: string) {
    const [levels, heldLevels] = await Promise.all([
      this.prisma.inventoryLevel.findMany({
        where: {
          warehouseId,
          variantId,
          onHand: { gt: 0 },
          location: {
            tenantId,
            active: true,
            heldByUserId: null,
            code: { notIn: [PREPACK_LOCATION_CODE, STAGING_LOCATION_CODE] },
          },
        },
        select: {
          onHand: true,
          reserved: true,
          damaged: true,
          qualityControl: true,
          location: { select: { id: true, code: true, isDefault: true, sortOrder: true } },
        },
      }),
      this.prisma.inventoryLevel.findMany({
        where: {
          warehouseId,
          variantId,
          onHand: { gt: 0 },
          location: { tenantId, active: true, heldByUserId: { not: null } },
        },
        select: {
          onHand: true,
          location: { select: { heldByUserId: true } },
        },
      }),
    ])
    const locations = levels
      .map((l) => ({
        locationId: l.location.id,
        code: l.location.code,
        isDefault: l.location.isDefault,
        physical: l.onHand - l.damaged - l.qualityControl,
        reserved: l.reserved,
      }))
      .filter((l) => l.physical > 0)
      .sort((a, b) => b.physical - a.physical)

    const heldByUser = new Map<string, number>()
    for (const l of heldLevels) {
      const uid = l.location.heldByUserId
      if (!uid || l.onHand <= 0) continue
      heldByUser.set(uid, (heldByUser.get(uid) ?? 0) + l.onHand)
    }
    const userIds = [...heldByUser.keys()]
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds }, memberships: { some: { tenantId } } },
          select: { id: true, fullName: true, email: true },
        })
      : []
    const nameOf = (uid: string) => {
      const u = users.find((x) => x.id === uid)
      return u ? u.fullName?.trim() || u.email || uid : uid
    }
    const holders = [...heldByUser.entries()]
      .map(([userId, qty]) => ({ userId, name: nameOf(userId), qty }))
      .filter((h) => h.qty > 0)
      .sort((a, b) => b.qty - a.qty)

    return { locations, holders }
  }
}
