import { BadRequestException, Injectable } from '@nestjs/common'
import { MembershipRole, Prisma } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { PrismaService } from '../prisma/prisma.service'

export type WmsTeamShift = 'all' | 'morning' | 'afternoon'

export const WMS_TEAM_DEFAULTS = {
  shifts: {
    morning: { start: '06:00', end: '14:00' },
    afternoon: { start: '14:00', end: '22:00' },
  },
  lateAfterHours: 2,
  idleAfterMinutes: 10,
} as const

const MAX_RANGE_DAYS = 92
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000
/** Covers every IANA offset so the UTC pre-filter can use the createdAt indexes. */
const TZ_MARGIN_MS = 15 * 3_600_000

export type WmsTeamQuery = {
  period?: string
  from?: string
  to?: string
  shift?: string
  userId?: string
}

export type WmsTeamScope = {
  tenantId: string
  /** null = every warehouse. */
  warehouseIds: string[] | null
}

type Resolved = {
  tenantId: string
  tz: string
  from: string
  to: string
  shift: WmsTeamShift
  userId: string | null
  warehouseIds: string[] | null
  fromUtc: string
  toUtc: string
  idleMs: number
}

type Num = number | null

export type WmsTeamWorkerRow = {
  userId: string
  name: string
  firstAt: Date | null
  lastAt: Date | null
  ordersPicked: number
  itemsPicked: number
  ordersPacked: number
  itemsPacked: number
  damaged: number
  missing: number
  notFound: number
  avgPickMs: Num
  avgPackMs: Num
  ordersPerHour: Num
  activeMs: number
  idleMs: number
}

const raw = Prisma.raw

function toNum(v: unknown): Num {
  if (v == null) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function toInt(v: unknown): number {
  return Math.round(toNum(v) ?? 0)
}

function localDate(tz: string, at = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
}

function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)
}

function perHour(orders: number, activeMs: number): Num {
  if (activeMs < 60_000 || orders <= 0) return null
  return Math.round((orders / (activeMs / 3_600_000)) * 10) / 10
}

/**
 * « Équipe entrepôt » — warehouse team performance, aggregated in SQL from existing data:
 * PICK movements (picker + time), pack verifications (packer, start/end, missing reasons),
 * short-picked task lines and short-pick returns (MOVE back from STAGING-OUT).
 */
@Injectable()
export class WmsTeamService {
  constructor(private readonly prisma: PrismaService) {}

  async timezone(tenantId: string): Promise<string> {
    const row = await this.prisma.tenantConfirmationSettings.findUnique({
      where: { tenantId },
      select: { timezone: true },
    })
    return row?.timezone || 'Africa/Tunis'
  }

  async resolve(scope: WmsTeamScope, q: WmsTeamQuery): Promise<Resolved> {
    const tz = await this.timezone(scope.tenantId)
    const today = localDate(tz)
    let from = today
    let to = today
    if (q.period === 'yesterday') {
      from = to = addDays(today, -1)
    } else if (q.period === '7d') {
      from = addDays(today, -6)
    } else if (q.period === 'custom') {
      if (!q.from || !q.to || !DATE_RE.test(q.from) || !DATE_RE.test(q.to)) {
        throw new BadRequestException(apiMessage('wms.teamRangeInvalid'))
      }
      from = q.from
      to = q.to
    }
    const span = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS
    if (!Number.isFinite(span) || span < 0 || span >= MAX_RANGE_DAYS) {
      throw new BadRequestException(apiMessage('wms.teamRangeInvalid'))
    }
    const shift: WmsTeamShift = q.shift === 'morning' || q.shift === 'afternoon' ? q.shift : 'all'
    return {
      tenantId: scope.tenantId,
      tz,
      from,
      to,
      shift,
      userId: q.userId?.trim() || null,
      warehouseIds: scope.warehouseIds,
      fromUtc: new Date(Date.parse(`${from}T00:00:00Z`) - TZ_MARGIN_MS).toISOString(),
      toUtc: new Date(Date.parse(`${to}T00:00:00Z`) + DAY_MS + TZ_MARGIN_MS).toISOString(),
      idleMs: WMS_TEAM_DEFAULTS.idleAfterMinutes * 60_000,
    }
  }

  private local(r: Resolved, col: Prisma.Sql) {
    return Prisma.sql`((${col}) AT TIME ZONE 'UTC' AT TIME ZONE ${r.tz})`
  }

  /** Local-day window (+ optional shift hours) on a timestamp column. */
  private inRange(r: Resolved, col: Prisma.Sql) {
    const l = this.local(r, col)
    const hours =
      r.shift === 'all'
        ? Prisma.empty
        : Prisma.sql` AND ${l}::time >= ${WMS_TEAM_DEFAULTS.shifts[r.shift].start}::time AND ${l}::time < ${WMS_TEAM_DEFAULTS.shifts[r.shift].end}::time`
    return Prisma.sql`${col} >= ${r.fromUtc}::timestamp AND ${col} < ${r.toUtc}::timestamp AND ${l}::date BETWEEN ${r.from}::date AND ${r.to}::date${hours}`
  }

  private warehouse(r: Resolved, col: Prisma.Sql) {
    return r.warehouseIds ? Prisma.sql` AND ${col} = ANY(${r.warehouseIds}::text[])` : Prisma.empty
  }

  private user(r: Resolved, col: Prisma.Sql) {
    return r.userId ? Prisma.sql` AND ${col} = ${r.userId}` : Prisma.empty
  }

  /** Shared CTEs: picks, packs, shorts, ev (activity stream), seq (gaps), pick_dur (time per picked order). */
  private ctes(r: Resolved) {
    const t = r.tenantId
    return Prisma.sql`
      picks AS (
        SELECT m."actorUserId" AS uid, m."orderId" AS oid, m."variantId" AS vid, m."locationFromId" AS loc,
          m.qty, m."createdAt" AS at
        FROM "InventoryMovement" m
        WHERE m."tenantId" = ${t} AND m.type = 'PICK' AND m."actorUserId" IS NOT NULL
          AND ${this.inRange(r, raw('m."createdAt"'))}${this.warehouse(r, raw('m."warehouseId"'))}${this.user(r, raw('m."actorUserId"'))}
      ),
      packs AS (
        SELECT v.id, v."actorUserId" AS uid, v."orderId" AS oid, v."createdAt" AS started, v."completedAt" AS at,
          COALESCE(SUM(l."qtyScanned"), 0)::int AS items,
          COALESCE(SUM(GREATEST(l."qtyExpected" - l."qtyScanned", 0)) FILTER (WHERE l."missingReason" = 'DAMAGED'), 0)::int AS damaged,
          COALESCE(SUM(GREATEST(l."qtyExpected" - l."qtyScanned", 0)) FILTER (WHERE l."missingReason" = 'RUPTURE'), 0)::int AS missing,
          COALESCE(SUM(GREATEST(l."qtyExpected" - l."qtyScanned", 0)) FILTER (WHERE l."missingReason" = 'NOT_FOUND'), 0)::int AS not_found
        FROM "PackVerification" v
        JOIN "Order" o ON o.id = v."orderId"
        LEFT JOIN "PackVerificationLine" l ON l."verificationId" = v.id
        WHERE v."tenantId" = ${t} AND v.status IN ('PASSED', 'FAILED') AND v."actorUserId" IS NOT NULL
          AND v."completedAt" IS NOT NULL
          AND ${this.inRange(r, raw('v."completedAt"'))}${this.warehouse(r, raw('o."warehouseId"'))}${this.user(r, raw('v."actorUserId"'))}
        GROUP BY v.id
      ),
      shorts AS (
        SELECT * FROM (
          SELECT COALESCE(pk.uid, pt."assignedUserId") AS uid, pt."orderId" AS oid, l."variantId" AS vid,
            l."locationId" AS loc, GREATEST(l."qtyExpected" - l."qtyPicked", 0)::int AS qty,
            l."shortReason" AS reason, pt."updatedAt" AS at
          FROM "PickTaskLine" l
          JOIN "PickTask" pt ON pt.id = l."taskId"
          LEFT JOIN LATERAL (
            SELECT m."actorUserId" AS uid FROM "InventoryMovement" m
            WHERE m."tenantId" = ${t} AND m."orderId" = pt."orderId" AND m.type = 'PICK' AND m."actorUserId" IS NOT NULL
            ORDER BY m."createdAt" DESC
            LIMIT 1
          ) pk ON true
          WHERE pt."tenantId" = ${t} AND l."shortReason" IS NOT NULL
            AND ${this.inRange(r, raw('pt."updatedAt"'))}${this.warehouse(r, raw('pt."warehouseId"'))}
        ) s
        WHERE s.uid IS NOT NULL${this.user(r, raw('s.uid'))}
      ),
      ev AS (
        SELECT uid, oid, at, qty, 'pick' AS k FROM picks
        UNION ALL
        SELECT uid, oid, started, 0, 'packStart' FROM packs WHERE started >= ${r.fromUtc}::timestamp
        UNION ALL
        SELECT uid, oid, at, items, 'pack' FROM packs
      ),
      seq0 AS (
        SELECT ev.*, LAG(at) OVER (PARTITION BY uid ORDER BY at) AS prev FROM ev
      ),
      seq AS (
        SELECT seq0.*,
          CASE WHEN prev IS NOT NULL AND ${this.local(r, raw('prev'))}::date = ${this.local(r, raw('at'))}::date
            THEN EXTRACT(EPOCH FROM at - prev)::float8 * 1000 END AS gap_ms
        FROM seq0
      ),
      pick_orders AS (
        SELECT uid, oid, MIN(at) AS first_at, MAX(at) AS last_at, SUM(qty)::int AS items,
          (ARRAY_AGG(gap_ms ORDER BY at))[1] AS lead_gap_ms
        FROM seq WHERE k = 'pick' AND oid IS NOT NULL
        GROUP BY uid, oid
      ),
      pick_dur AS (
        SELECT uid, oid, items, last_at,
          first_at - (CASE WHEN lead_gap_ms <= ${r.idleMs} THEN lead_gap_ms ELSE 0 END) * INTERVAL '1 millisecond' AS start_at,
          EXTRACT(EPOCH FROM last_at - first_at)::float8 * 1000
            + CASE WHEN lead_gap_ms <= ${r.idleMs} THEN lead_gap_ms ELSE 0 END AS ms
        FROM pick_orders
      )`
  }

  async board(scope: WmsTeamScope, q: WmsTeamQuery) {
    const r = await this.resolve(scope, q)
    const [summaryRows, workers, late, staff] = await Promise.all([
      this.summaryQuery(r),
      this.workersQuery(r),
      this.lateOrders(r),
      this.staff(r.tenantId),
    ])
    const s = summaryRows[0] ?? {}
    const teamSpanMs = toInt(s.team_span_ms)
    const ordersPacked = toInt(s.orders_packed)
    return {
      range: { from: r.from, to: r.to, shift: r.shift, timezone: r.tz },
      settings: WMS_TEAM_DEFAULTS,
      summary: {
        ordersPicked: toInt(s.orders_picked),
        itemsPicked: toInt(s.items_picked),
        ordersPacked,
        itemsPacked: toInt(s.items_packed),
        damaged: toInt(s.damaged),
        missing: toInt(s.missing) + toInt(s.short_qty),
        notFound: toInt(s.not_found),
        returned: toInt(s.returned),
        gap: toInt(s.gap),
        gapOrders: toInt(s.gap_orders),
        avgPickMs: toNum(s.avg_pick_ms),
        avgPackMs: toNum(s.avg_pack_ms),
        ordersPerHour: perHour(ordersPacked || toInt(s.orders_picked), teamSpanMs),
        lateOrders: late.count,
      },
      late,
      workers,
      staff,
    }
  }

  private async summaryQuery(r: Resolved) {
    const t = r.tenantId
    return this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
      WITH ${this.ctes(r)},
      flow AS (SELECT oid, SUM(qty)::int AS picked FROM picks WHERE oid IS NOT NULL GROUP BY oid),
      ret AS (
        SELECT m."orderId" AS oid, SUM(m.qty)::int AS qty FROM "InventoryMovement" m
        WHERE m."tenantId" = ${t} AND m.type = 'MOVE' AND m."reasonCode" = 'shortPickReturn'
          AND m."orderId" IN (SELECT oid FROM flow)
        GROUP BY m."orderId"
      ),
      packed AS (
        SELECT v."orderId" AS oid, SUM(l."qtyScanned")::int AS qty FROM "PackVerification" v
        JOIN "PackVerificationLine" l ON l."verificationId" = v.id
        WHERE v."tenantId" = ${t} AND v.status IN ('PASSED', 'FAILED') AND v."orderId" IN (SELECT oid FROM flow)
        GROUP BY v."orderId"
      ),
      gap AS (
        SELECT COALESCE(SUM(r.qty), 0)::int AS returned,
          COALESCE(SUM(GREATEST(f.picked - COALESCE(p.qty, 0) - COALESCE(r.qty, 0), 0)) FILTER (WHERE p.oid IS NOT NULL), 0)::int AS gap,
          COUNT(*) FILTER (WHERE p.oid IS NOT NULL AND f.picked - COALESCE(p.qty, 0) - COALESCE(r.qty, 0) > 0)::int AS gap_orders
        FROM flow f LEFT JOIN ret r USING (oid) LEFT JOIN packed p USING (oid)
      )
      SELECT
        (SELECT COUNT(DISTINCT oid) FROM picks)::int AS orders_picked,
        (SELECT COALESCE(SUM(qty), 0) FROM picks)::int AS items_picked,
        (SELECT COUNT(*) FROM packs)::int AS orders_packed,
        (SELECT COALESCE(SUM(items), 0) FROM packs)::int AS items_packed,
        (SELECT COALESCE(SUM(damaged), 0) FROM packs)::int AS damaged,
        (SELECT COALESCE(SUM(missing), 0) FROM packs)::int AS missing,
        (SELECT COALESCE(SUM(not_found), 0) FROM packs)::int AS not_found,
        (SELECT COALESCE(SUM(qty), 0) FROM shorts)::int AS short_qty,
        (SELECT AVG(NULLIF(ms, 0)) FROM pick_dur)::float8 AS avg_pick_ms,
        (SELECT AVG(EXTRACT(EPOCH FROM at - started) * 1000) FROM packs WHERE at > started)::float8 AS avg_pack_ms,
        (SELECT COALESCE(SUM(span), 0) FROM (
          SELECT EXTRACT(EPOCH FROM MAX(at) - MIN(at))::float8 * 1000 AS span FROM ev
          GROUP BY ${this.local(r, raw('at'))}::date
        ) d)::float8 AS team_span_ms,
        gap.returned, gap.gap, gap.gap_orders
      FROM gap`)
  }

  private async workersQuery(r: Resolved): Promise<WmsTeamWorkerRow[]> {
    const rows = await this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
      WITH ${this.ctes(r)},
      w_act AS (
        SELECT uid, MIN(at) AS first_at, MAX(at) AS last_at,
          COUNT(DISTINCT oid)::int AS orders_touched,
          COALESCE(SUM(gap_ms) FILTER (WHERE gap_ms <= ${r.idleMs}), 0)::float8 AS active_ms,
          COALESCE(SUM(gap_ms) FILTER (WHERE gap_ms > ${r.idleMs}), 0)::float8 AS idle_ms
        FROM seq GROUP BY uid
      ),
      w_pick AS (SELECT uid, COUNT(DISTINCT oid)::int AS orders, SUM(qty)::int AS items FROM picks GROUP BY uid),
      w_pick_t AS (SELECT uid, AVG(NULLIF(ms, 0))::float8 AS avg_ms FROM pick_dur GROUP BY uid),
      w_pack AS (
        SELECT uid, COUNT(*)::int AS orders, SUM(items)::int AS items, SUM(damaged)::int AS damaged,
          SUM(missing)::int AS missing, SUM(not_found)::int AS not_found,
          AVG(EXTRACT(EPOCH FROM at - started) * 1000) FILTER (WHERE at > started)::float8 AS avg_ms
        FROM packs GROUP BY uid
      ),
      w_short AS (SELECT uid, SUM(qty)::int AS qty FROM shorts GROUP BY uid)
      SELECT a.uid, COALESCE(NULLIF(u."fullName", ''), u.email, a.uid) AS name, a.first_at, a.last_at,
        a.orders_touched, a.active_ms, a.idle_ms,
        COALESCE(pk.orders, 0) AS orders_picked, COALESCE(pk.items, 0) AS items_picked,
        COALESCE(pa.orders, 0) AS orders_packed, COALESCE(pa.items, 0) AS items_packed,
        COALESCE(pa.damaged, 0) AS damaged, COALESCE(pa.missing, 0) + COALESCE(sh.qty, 0) AS missing,
        COALESCE(pa.not_found, 0) AS not_found, pt.avg_ms AS avg_pick_ms, pa.avg_ms AS avg_pack_ms
      FROM w_act a
      LEFT JOIN w_pick pk ON pk.uid = a.uid
      LEFT JOIN w_pick_t pt ON pt.uid = a.uid
      LEFT JOIN w_pack pa ON pa.uid = a.uid
      LEFT JOIN w_short sh ON sh.uid = a.uid
      LEFT JOIN "User" u ON u.id = a.uid
      ORDER BY a.orders_touched DESC, name ASC`)
    return rows.map((w) => {
      const activeMs = toInt(w.active_ms)
      return {
        userId: String(w.uid),
        name: String(w.name),
        firstAt: (w.first_at as Date | null) ?? null,
        lastAt: (w.last_at as Date | null) ?? null,
        ordersPicked: toInt(w.orders_picked),
        itemsPicked: toInt(w.items_picked),
        ordersPacked: toInt(w.orders_packed),
        itemsPacked: toInt(w.items_packed),
        damaged: toInt(w.damaged),
        missing: toInt(w.missing),
        notFound: toInt(w.not_found),
        avgPickMs: toNum(w.avg_pick_ms),
        avgPackMs: toNum(w.avg_pack_ms),
        ordersPerHour: perHour(toInt(w.orders_touched), activeMs),
        activeMs,
        idleMs: toInt(w.idle_ms),
      }
    })
  }

  /** Orders whose pick finished more than `lateAfterHours` ago and still not packed (current state). */
  private async lateOrders(r: Resolved) {
    const cutoff = new Date(Date.now() - WMS_TEAM_DEFAULTS.lateAfterHours * 3_600_000).toISOString()
    const rows = await this.prisma.$queryRaw<{ id: string; ref: string | null; picked_at: Date }[]>(Prisma.sql`
      SELECT o.id, o."externalNumber" AS ref, t.picked_at
      FROM "Order" o
      JOIN LATERAL (
        SELECT MAX(pt."completedAt") AS picked_at FROM "PickTask" pt
        WHERE pt."orderId" = o.id AND pt.status = 'DONE'
      ) t ON true
      WHERE o."tenantId" = ${r.tenantId} AND o.status = 'PACKING' AND t.picked_at < ${cutoff}::timestamp
        ${this.warehouse(r, raw('o."warehouseId"'))}
      ORDER BY t.picked_at ASC
      LIMIT 51`)
    return {
      count: rows.length > 50 ? 50 : rows.length,
      more: rows.length > 50,
      orders: rows.slice(0, 50).map((o) => ({ orderId: o.id, externalNumber: o.ref, pickedAt: o.picked_at })),
    }
  }

  private async staff(tenantId: string) {
    const members = await this.prisma.membership.findMany({
      where: { tenantId, disabledAt: null, role: MembershipRole.PREPARATEUR },
      select: { userId: true, user: { select: { fullName: true, email: true } } },
    })
    return members
      .map((m) => ({ userId: m.userId, name: m.user.fullName?.trim() || m.user.email }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  async worker(scope: WmsTeamScope, userId: string, q: WmsTeamQuery) {
    const r = await this.resolve(scope, { ...q, userId })
    const ctes = this.ctes(r)
    const [timeline, products, issues, orders] = await Promise.all([
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        WITH ${ctes}
        SELECT * FROM (
          SELECT 'pick' AS kind, p.oid, o."externalNumber" AS ref, p.start_at, p.last_at AS end_at, p.ms, p.items
          FROM pick_dur p LEFT JOIN "Order" o ON o.id = p.oid
          UNION ALL
          SELECT 'pack', k.oid, o."externalNumber", k.started, k.at,
            EXTRACT(EPOCH FROM k.at - k.started)::float8 * 1000, k.items
          FROM packs k LEFT JOIN "Order" o ON o.id = k.oid
        ) x
        ORDER BY x.start_at ASC
        LIMIT 500`),
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        WITH ${ctes}
        SELECT p.vid, pr.title AS product, v.title AS variant, v.sku, COALESCE(v."imageUrl", pr."imageUrl") AS image,
          loc.code AS location, SUM(p.qty)::int AS qty, COUNT(DISTINCT p.oid)::int AS orders
        FROM picks p
        JOIN "Variant" v ON v.id = p.vid
        JOIN "Product" pr ON pr.id = v."productId"
        LEFT JOIN "WarehouseLocation" loc ON loc.id = p.loc
        GROUP BY p.vid, pr.title, v.title, v.sku, v."imageUrl", pr."imageUrl", loc.code
        ORDER BY loc.code ASC NULLS LAST, pr.title ASC, v.title ASC`),
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        WITH ${ctes},
        issues AS (
          SELECT 'pack' AS stage, l."missingReason" AS reason, NULL::text AS note, l."variantId" AS vid,
            GREATEST(l."qtyExpected" - l."qtyScanned", 0)::int AS qty, k.oid, k.at
          FROM packs k JOIN "PackVerificationLine" l ON l."verificationId" = k.id
          WHERE l."missingReason" IS NOT NULL
          UNION ALL
          SELECT 'pick', 'RUPTURE', s.reason, s.vid, s.qty, s.oid, s.at FROM shorts s
        )
        SELECT i.stage, i.reason, i.note, i.qty, i.oid, i.at, o."externalNumber" AS ref,
          pr.title AS product, v.title AS variant, v.sku
        FROM issues i
        JOIN "Variant" v ON v.id = i.vid
        JOIN "Product" pr ON pr.id = v."productId"
        LEFT JOIN "Order" o ON o.id = i.oid
        ORDER BY i.at DESC
        LIMIT 200`),
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        WITH ${ctes},
        po AS (SELECT oid, SUM(qty)::int AS qty, MIN(at) AS at FROM picks WHERE oid IS NOT NULL GROUP BY oid),
        ko AS (SELECT oid, SUM(items)::int AS qty, MIN(at) AS at FROM packs GROUP BY oid)
        SELECT o.id, o."externalNumber" AS ref, o.status, po.qty AS picked, ko.qty AS packed,
          LEAST(po.at, ko.at) AS at
        FROM "Order" o
        LEFT JOIN po ON po.oid = o.id
        LEFT JOIN ko ON ko.oid = o.id
        WHERE o."tenantId" = ${r.tenantId} AND (po.oid IS NOT NULL OR ko.oid IS NOT NULL)
        ORDER BY at ASC
        LIMIT 500`),
    ])
    return {
      range: { from: r.from, to: r.to, shift: r.shift, timezone: r.tz },
      timeline: timeline.map((e) => ({
        kind: e.kind as 'pick' | 'pack',
        orderId: (e.oid as string | null) ?? null,
        externalNumber: (e.ref as string | null) ?? null,
        startAt: e.start_at as Date,
        endAt: e.end_at as Date,
        durationMs: toNum(e.ms),
        items: toInt(e.items),
      })),
      products: products.map((p) => ({
        variantId: String(p.vid),
        product: String(p.product ?? ''),
        variant: String(p.variant ?? ''),
        sku: (p.sku as string | null) ?? null,
        image: (p.image as string | null) ?? null,
        location: (p.location as string | null) ?? null,
        qty: toInt(p.qty),
        orders: toInt(p.orders),
      })),
      issues: issues.map((i) => ({
        stage: i.stage as 'pick' | 'pack',
        reason: String(i.reason) as 'RUPTURE' | 'DAMAGED' | 'NOT_FOUND',
        note: (i.note as string | null) ?? null,
        qty: toInt(i.qty),
        orderId: (i.oid as string | null) ?? null,
        externalNumber: (i.ref as string | null) ?? null,
        at: i.at as Date,
        product: String(i.product ?? ''),
        variant: String(i.variant ?? ''),
        sku: (i.sku as string | null) ?? null,
      })),
      orders: orders.map((o) => ({
        orderId: String(o.id),
        externalNumber: (o.ref as string | null) ?? null,
        status: String(o.status),
        picked: o.picked == null ? null : toInt(o.picked),
        packed: o.packed == null ? null : toInt(o.packed),
      })),
    }
  }

  /**
   * « Sortie du matin » — per picker and product: taken from stock (PICK), packed (closed packs of those
   * orders), returned (short-pick returns), declared damaged/missing at pack, still in progress.
   * difference = taken − packed − returned − inProgress (should be 0).
   */
  async handout(scope: WmsTeamScope, q: WmsTeamQuery) {
    const r = await this.resolve(scope, q)
    const t = r.tenantId
    const rows = await this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
      WITH ${this.ctes(r)},
      taken AS (SELECT uid, oid, vid, SUM(qty)::int AS qty FROM picks WHERE oid IS NOT NULL GROUP BY uid, oid, vid),
      ret AS (
        SELECT m."orderId" AS oid, m."variantId" AS vid, SUM(m.qty)::int AS qty FROM "InventoryMovement" m
        WHERE m."tenantId" = ${t} AND m.type = 'MOVE' AND m."reasonCode" = 'shortPickReturn'
          AND m."orderId" IN (SELECT oid FROM taken)
        GROUP BY m."orderId", m."variantId"
      ),
      packed AS (
        SELECT v."orderId" AS oid, l."variantId" AS vid, SUM(l."qtyScanned")::int AS qty,
          COALESCE(SUM(GREATEST(l."qtyExpected" - l."qtyScanned", 0)) FILTER (WHERE l."missingReason" IS NOT NULL), 0)::int AS declared
        FROM "PackVerification" v JOIN "PackVerificationLine" l ON l."verificationId" = v.id
        WHERE v."tenantId" = ${t} AND v.status IN ('PASSED', 'FAILED') AND v."orderId" IN (SELECT oid FROM taken)
        GROUP BY v."orderId", l."variantId"
      ),
      closed AS (
        SELECT o.id AS oid FROM "Order" o
        WHERE o.id IN (SELECT oid FROM taken)
          AND (o.status NOT IN ('PENDING', 'CONFIRMED', 'AWAITING_STOCK', 'PACKING', 'ON_HOLD')
            OR EXISTS (SELECT 1 FROM "PackVerification" v WHERE v."orderId" = o.id AND v.status IN ('PASSED', 'FAILED')))
      ),
      lines AS (
        SELECT tk.uid, tk.vid, tk.qty AS taken,
          CASE WHEN c.oid IS NOT NULL THEN COALESCE(pk.qty, 0) ELSE 0 END AS packed,
          COALESCE(rt.qty, 0) AS returned,
          CASE WHEN c.oid IS NOT NULL THEN COALESCE(pk.declared, 0) ELSE 0 END AS declared,
          CASE WHEN c.oid IS NULL THEN GREATEST(tk.qty - COALESCE(rt.qty, 0), 0) ELSE 0 END AS in_progress
        FROM taken tk
        LEFT JOIN ret rt ON rt.oid = tk.oid AND rt.vid = tk.vid
        LEFT JOIN packed pk ON pk.oid = tk.oid AND pk.vid = tk.vid
        LEFT JOIN closed c ON c.oid = tk.oid
      )
      SELECT ln.uid, COALESCE(NULLIF(u."fullName", ''), u.email, ln.uid) AS name, ln.vid,
        pr.title AS product, v.title AS variant, v.sku,
        SUM(ln.taken)::int AS taken, SUM(ln.packed)::int AS packed, SUM(ln.returned)::int AS returned,
        SUM(ln.declared)::int AS declared, SUM(ln.in_progress)::int AS in_progress
      FROM lines ln
      JOIN "Variant" v ON v.id = ln.vid
      JOIN "Product" pr ON pr.id = v."productId"
      LEFT JOIN "User" u ON u.id = ln.uid
      GROUP BY ln.uid, u."fullName", u.email, ln.vid, pr.title, v.title, v.sku
      ORDER BY name ASC, pr.title ASC, v.title ASC`)
    const workers = new Map<
      string,
      {
        userId: string
        name: string
        lines: {
          variantId: string
          product: string
          variant: string
          sku: string | null
          taken: number
          packed: number
          returned: number
          declared: number
          inProgress: number
          difference: number
        }[]
      }
    >()
    for (const row of rows) {
      const uid = String(row.uid)
      const w = workers.get(uid) ?? { userId: uid, name: String(row.name), lines: [] }
      const taken = toInt(row.taken)
      const packed = toInt(row.packed)
      const returned = toInt(row.returned)
      const inProgress = toInt(row.in_progress)
      w.lines.push({
        variantId: String(row.vid),
        product: String(row.product ?? ''),
        variant: String(row.variant ?? ''),
        sku: (row.sku as string | null) ?? null,
        taken,
        packed,
        returned,
        declared: toInt(row.declared),
        inProgress,
        difference: taken - packed - returned - inProgress,
      })
      workers.set(uid, w)
    }
    return {
      range: { from: r.from, to: r.to, shift: r.shift, timezone: r.tz },
      workers: [...workers.values()],
    }
  }

  /** Today's own counters for the pick / pack stations. */
  async mine(tenantId: string, userId: string) {
    const r = await this.resolve({ tenantId, warehouseIds: null }, { period: 'today', userId })
    const [s] = await this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
      WITH ${this.ctes(r)}
      SELECT
        (SELECT COUNT(DISTINCT oid) FROM picks)::int AS orders_picked,
        (SELECT COALESCE(SUM(qty), 0) FROM picks)::int AS items_picked,
        (SELECT COUNT(*) FROM packs)::int AS orders_packed,
        (SELECT COALESCE(SUM(items), 0) FROM packs)::int AS items_packed,
        (SELECT COALESCE(SUM(damaged), 0) FROM packs)::int AS damaged`)
    return {
      ordersPicked: toInt(s?.orders_picked),
      itemsPicked: toInt(s?.items_picked),
      ordersPacked: toInt(s?.orders_packed),
      itemsPacked: toInt(s?.items_packed),
      damaged: toInt(s?.damaged),
    }
  }
}
