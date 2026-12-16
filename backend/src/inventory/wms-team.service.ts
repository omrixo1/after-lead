import { BadRequestException, Injectable, Logger } from '@nestjs/common'
import { MembershipRole, Prisma } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { displayProductTitle } from '../confirmation/confirmation.types'
import { deltaPct } from '../dashboard/dashboard.service'
import { PrismaService } from '../prisma/prisma.service'
import { excludeOpeningOffsetMovementsSql } from './movement-opening-offset'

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
  /** Optional product/variant filter for Préparation analytics. */
  variantId?: string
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
  parcelsPrepacked: number
  handoutReturned: number
  handoutDamaged: number
  handoutMissing: number
  ordersFromParcels: number
  ordersPackedNormal: number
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
  private readonly logger = new Logger(WmsTeamService.name)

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
    } else if (q.period === '30d') {
      from = addDays(today, -29)
    } else if (q.period === '90d') {
      from = addDays(today, -89)
    } else if (q.period === 'month') {
      from = `${today.slice(0, 8)}01`
    } else if (q.period === 'lastMonth') {
      const firstThis = `${today.slice(0, 8)}01`
      to = addDays(firstThis, -1)
      from = `${to.slice(0, 8)}01`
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

  private previousRange(from: string, to: string): { from: string; to: string } {
    const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1
    return { from: addDays(from, -days), to: addDays(from, -1) }
  }

  private userDisplayName(u: { fullName: string | null; email: string | null; phone: string | null } | null | undefined, fallback: string) {
    if (!u) return fallback
    return u.fullName?.trim() || u.email?.trim() || u.phone?.trim() || fallback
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
          AND ${raw(excludeOpeningOffsetMovementsSql('m'))}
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
              AND ${raw(excludeOpeningOffsetMovementsSql('m'))}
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
    const [summaryRows, baseWorkers, late, staff, prepack] = await Promise.all([
      this.summaryQuery(r),
      this.workersQuery(r),
      this.lateOrders(r),
      this.staff(r.tenantId),
      this.prepackStats(r),
    ])
    const workers = await this.withPrepack(baseWorkers, prepack, staff)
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
        parcelsPrepacked: workers.reduce((n, w) => n + w.parcelsPrepacked, 0),
        ordersFromParcels: workers.reduce((n, w) => n + w.ordersFromParcels, 0),
        handoutMissing: workers.reduce((n, w) => n + w.handoutMissing, 0),
      },
      late,
      workers,
      staff,
    }
  }

  /** Analytique › Entrepôt — board KPIs + daily series (prep-shaped payload). */
  async fulfillment(scope: WmsTeamScope, q: WmsTeamQuery) {
    const t0 = Date.now()
    const r = await this.resolve(scope, q)
    const prev = this.previousRange(r.from, r.to)
    const rPrev: Resolved = {
      ...r,
      from: prev.from,
      to: prev.to,
      fromUtc: new Date(Date.parse(`${prev.from}T00:00:00Z`) - TZ_MARGIN_MS).toISOString(),
      toUtc: new Date(Date.parse(`${prev.to}T00:00:00Z`) + DAY_MS + TZ_MARGIN_MS).toISOString(),
    }
    const kpiPair = (cur: number, prevN: number) => ({
      value: cur,
      delta: deltaPct(cur, prevN),
    })
    const kpiMs = (cur: Num, prevN: Num) => ({
      value: cur == null ? null : Math.round(cur),
      delta: cur != null && prevN != null ? deltaPct(cur, prevN) : null,
    })

    const dailySql = (range: Resolved) => Prisma.sql`
      WITH ${this.ctes(range)},
      days AS (
        SELECT generate_series(${range.from}::date, ${range.to}::date, '1 day'::interval)::date AS day
      ),
      pick_d AS (
        SELECT ${this.local(range, raw('at'))}::date AS day,
          COUNT(DISTINCT oid)::int AS orders_picked,
          COALESCE(SUM(qty), 0)::int AS items_picked
        FROM picks GROUP BY 1
      ),
      pack_d AS (
        SELECT ${this.local(range, raw('at'))}::date AS day,
          COUNT(*)::int AS orders_packed,
          COALESCE(SUM(items), 0)::int AS items_packed,
          COALESCE(SUM(damaged), 0)::int AS damaged,
          COALESCE(SUM(missing), 0)::int AS missing,
          COALESCE(SUM(not_found), 0)::int AS not_found,
          AVG(EXTRACT(EPOCH FROM at - started) * 1000) FILTER (WHERE at > started)::float8 AS avg_pack_ms
        FROM packs GROUP BY 1
      ),
      pick_t AS (
        SELECT ${this.local(range, raw('last_at'))}::date AS day,
          AVG(NULLIF(ms, 0))::float8 AS avg_pick_ms
        FROM pick_dur GROUP BY 1
      ),
      short_d AS (
        SELECT ${this.local(range, raw('at'))}::date AS day, COALESCE(SUM(qty), 0)::int AS short_qty
        FROM shorts GROUP BY 1
      )
      SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
        COALESCE(pk.orders_picked, 0)::int AS orders_picked,
        COALESCE(pk.items_picked, 0)::int AS items_picked,
        COALESCE(pa.orders_packed, 0)::int AS orders_packed,
        COALESCE(pa.items_packed, 0)::int AS items_packed,
        COALESCE(pa.damaged, 0)::int AS damaged,
        (COALESCE(pa.missing, 0) + COALESCE(sh.short_qty, 0))::int AS missing,
        COALESCE(pa.not_found, 0)::int AS not_found,
        pt.avg_pick_ms, pa.avg_pack_ms
      FROM days d
      LEFT JOIN pick_d pk ON pk.day = d.day
      LEFT JOIN pack_d pa ON pa.day = d.day
      LEFT JOIN pick_t pt ON pt.day = d.day
      LEFT JOIN short_d sh ON sh.day = d.day
      ORDER BY d.day ASC`

    const workerDailySql = Prisma.sql`
      WITH ${this.ctes(r)}
      SELECT to_char(${this.local(r, raw('at'))}::date, 'YYYY-MM-DD') AS day,
        uid,
        COUNT(*)::int AS orders_packed
      FROM packs
      GROUP BY 1, 2
      ORDER BY 1 ASC`

    const [
      summaryCur,
      summaryPrev,
      baseWorkers,
      late,
      staff,
      prepack,
      dailyCur,
      dailyPrev,
      workerDaily,
    ] = await Promise.all([
      this.summaryQuery(r),
      this.summaryQuery(rPrev),
      this.workersQuery(r),
      this.lateOrders(r),
      this.staff(r.tenantId),
      this.prepackStats(r),
      this.prisma.$queryRaw<Record<string, unknown>[]>(dailySql(r)),
      this.prisma.$queryRaw<Record<string, unknown>[]>(dailySql(rPrev)),
      this.prisma.$queryRaw<Array<{ day: string; uid: string; orders_packed: number }>>(workerDailySql),
    ])
    const workers = await this.withPrepack(baseWorkers, prepack, staff)
    const sc = summaryCur[0] ?? {}
    const sp = summaryPrev[0] ?? {}
    const curPacked = toInt(sc.orders_packed)
    const prevPacked = toInt(sp.orders_packed)
    const curPicked = toInt(sc.orders_picked)
    const prevPicked = toInt(sp.orders_picked)
    const curGap = toInt(sc.gap)
    const prevGap = toInt(sp.gap)
    const curDamaged = toInt(sc.damaged)
    const prevDamaged = toInt(sp.damaged)
    const curMissing = toInt(sc.missing) + toInt(sc.short_qty)
    const prevMissing = toInt(sp.missing) + toInt(sp.short_qty)
    const teamSpanMs = toInt(sc.team_span_ms)

    const prevByDay = new Map(dailyPrev.map((row) => [String(row.day), row]))
    const volume = dailyCur.map((row) => {
      const day = String(row.day)
      const p = prevByDay.get(day)
      return {
        day,
        ordersPicked: toInt(row.orders_picked),
        ordersPacked: toInt(row.orders_packed),
        ordersPickedCompare: p ? toInt(p.orders_picked) : null,
        ordersPackedCompare: p ? toInt(p.orders_packed) : null,
        damaged: toInt(row.damaged),
        missing: toInt(row.missing),
        avgPickMs: toNum(row.avg_pick_ms),
        avgPackMs: toNum(row.avg_pack_ms),
        avgPickMsCompare: p ? toNum(p.avg_pick_ms) : null,
        avgPackMsCompare: p ? toNum(p.avg_pack_ms) : null,
      }
    })

    const packedByWorker = new Map<string, number>()
    for (const row of workerDaily) {
      packedByWorker.set(row.uid, (packedByWorker.get(row.uid) ?? 0) + toInt(row.orders_packed))
    }
    const topWorkerIds = [...packedByWorker.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id]) => id)
    const nameById = new Map(workers.map((w) => [w.userId, w.name]))
    for (const id of topWorkerIds) {
      if (!nameById.has(id)) nameById.set(id, id)
    }
    const workerKeys = topWorkerIds.map((id) => ({
      key: `w_${id}`,
      name: nameById.get(id) || id,
    }))
    const dayKeys = volume.map((v) => v.day)
    const packedByDayWorker = new Map<string, number>()
    for (const row of workerDaily) {
      if (!topWorkerIds.includes(row.uid)) continue
      packedByDayWorker.set(`${row.day}|${row.uid}`, toInt(row.orders_packed))
    }
    const packedByWorkerSeries = dayKeys.map((day) => {
      const point: Record<string, string | number> = { day }
      for (const id of topWorkerIds) {
        point[`w_${id}`] = packedByDayWorker.get(`${day}|${id}`) ?? 0
      }
      return point
    })

    const timingMs = Date.now() - t0
    this.logger.log(`[fulfillment] tenant=${r.tenantId} timingMs=${timingMs}`)

    return {
      range: { from: r.from, to: r.to, shift: r.shift, timezone: r.tz },
      previous: { from: prev.from, to: prev.to },
      timingMs,
      settings: WMS_TEAM_DEFAULTS,
      kpis: {
        ordersPicked: kpiPair(curPicked, prevPicked),
        ordersPacked: kpiPair(curPacked, prevPacked),
        gap: kpiPair(curGap, prevGap),
        damaged: kpiPair(curDamaged + curMissing, prevDamaged + prevMissing),
        avgPickMs: kpiMs(toNum(sc.avg_pick_ms), toNum(sp.avg_pick_ms)),
        avgPackMs: kpiMs(toNum(sc.avg_pack_ms), toNum(sp.avg_pack_ms)),
        lateOrders: { value: late.count, delta: null },
        ordersPerHour: {
          value: perHour(curPacked || curPicked, teamSpanMs),
          delta: null,
        },
      },
      slim: {
        late: { count: late.count, more: late.more, orders: late.orders },
      },
      series: {
        volume,
        packedByWorker: packedByWorkerSeries,
        workerKeys,
      },
      workers,
      filters: {
        workers: staff.length
          ? staff
          : workers.map((w) => ({ userId: w.userId, name: w.name })),
      },
    }
  }

  private async withPrepack(
    rows: Omit<WmsTeamWorkerRow, 'parcelsPrepacked' | 'handoutReturned' | 'handoutDamaged' | 'handoutMissing' | 'ordersFromParcels' | 'ordersPackedNormal'>[],
    prepack: Awaited<ReturnType<WmsTeamService['prepackStats']>>,
    staff: Array<{ userId: string; name: string }>,
  ): Promise<WmsTeamWorkerRow[]> {
    const out: WmsTeamWorkerRow[] = rows.map((w) => {
      const p = prepack.get(w.userId)
      const fromParcels = Math.min(p?.fromParcels ?? 0, w.ordersPacked)
      return {
        ...w,
        parcelsPrepacked: p?.parcels ?? 0,
        handoutReturned: p?.returned ?? 0,
        handoutDamaged: p?.damaged ?? 0,
        handoutMissing: p?.lost ?? 0,
        ordersFromParcels: fromParcels,
        ordersPackedNormal: w.ordersPacked - fromParcels,
      }
    })
    const seen = new Set(out.map((w) => w.userId))
    const orphanIds: string[] = []
    for (const [userId, p] of prepack) {
      if (seen.has(userId)) continue
      orphanIds.push(userId)
      out.push({
        userId,
        name: staff.find((s) => s.userId === userId)?.name ?? '',
        firstAt: null,
        lastAt: null,
        ordersPicked: 0,
        itemsPicked: 0,
        ordersPacked: 0,
        itemsPacked: 0,
        damaged: 0,
        missing: 0,
        notFound: 0,
        avgPickMs: null,
        avgPackMs: null,
        ordersPerHour: null,
        activeMs: 0,
        idleMs: 0,
        parcelsPrepacked: p.parcels,
        handoutReturned: p.returned,
        handoutDamaged: p.damaged,
        handoutMissing: p.lost,
        ordersFromParcels: 0,
        ordersPackedNormal: 0,
      })
    }
    // Fill names for packers who are not PREPARATEUR staff (e.g. AGENT) — never show a raw UUID.
    const needName = out.filter((w) => !w.name.trim() || w.name === w.userId).map((w) => w.userId)
    if (needName.length) {
      // tenant-scope-ignore: User is platform-wide; ids come from already tenant-scoped handout/prepack rows
      const users = await this.prisma.user.findMany({
        where: { id: { in: [...new Set(needName)] } },
        select: { id: true, fullName: true, email: true, phone: true },
      })
      const byId = new Map(users.map((u) => [u.id, u]))
      for (const w of out) {
        if (w.name.trim() && w.name !== w.userId) continue
        w.name = this.userDisplayName(byId.get(w.userId), w.userId)
      }
    }
    void orphanIds
    return out
  }

  private async summaryQuery(r: Resolved) {
    const t = r.tenantId
    return this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
      WITH ${this.ctes(r)},
      flow AS (SELECT oid, SUM(qty)::int AS picked FROM picks WHERE oid IS NOT NULL GROUP BY oid),
      ret AS (
        SELECT m."orderId" AS oid, SUM(m.qty)::int AS qty FROM "InventoryMovement" m
        WHERE m."tenantId" = ${t} AND m.type = 'MOVE' AND m."reasonCode" = 'shortPickReturn'
          AND ${raw(excludeOpeningOffsetMovementsSql('m'))}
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

  private async workersQuery(r: Resolved) {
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
      SELECT a.uid, COALESCE(NULLIF(u."fullName", ''), u.email, u.phone, a.uid) AS name, a.first_at, a.last_at,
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
      select: { userId: true, user: { select: { fullName: true, email: true, phone: true } } },
    })
    return members
      .map((m) => ({ userId: m.userId, name: m.user.fullName?.trim() || m.user.email || m.user.phone || '' }))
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
   * Dotations — one row per handout of the range (shift date): taken, pre-packed (units + parcels),
   * returned good / damaged, lost at closing, still held. `alerts` = handouts still open after their shift.
   */
  async handout(scope: WmsTeamScope, q: WmsTeamQuery) {
    const r = await this.resolve(scope, q)
    const shift = r.shift === 'all' ? Prisma.empty : Prisma.sql` AND h.shift = ${r.shift}`
    const rows = await this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
      SELECT h.id, h."workerUserId" AS uid, COALESCE(NULLIF(u."fullName", ''), u.email, u.phone, h."workerUserId") AS name,
        to_char(h."shiftDate", 'YYYY-MM-DD') AS day, h.shift, h.status, h."openedAt", h."closedAt", h."closeNote",
        w.id AS wh_id, w.name AS wh_name,
        COALESCE(SUM(l."qtyTaken"), 0)::int AS taken, COALESCE(SUM(l."qtyPrepacked"), 0)::int AS prepacked,
        COALESCE(SUM(l."qtyReturnedGood"), 0)::int AS returned_good,
        COALESCE(SUM(l."qtyReturnedDamaged"), 0)::int AS returned_damaged,
        COALESCE(SUM(l."qtyLost"), 0)::int AS lost,
        COALESCE((SELECT SUM(b.parcels) FROM "WmsPrepackBatch" b WHERE b."handoutId" = h.id AND b.kind = 'PACK'), 0)::int AS parcels
      FROM "WmsHandout" h
      JOIN "Warehouse" w ON w.id = h."warehouseId"
      LEFT JOIN "WmsHandoutLine" l ON l."handoutId" = h.id
      LEFT JOIN "User" u ON u.id = h."workerUserId"
      WHERE h."tenantId" = ${r.tenantId} AND h."shiftDate" BETWEEN ${r.from}::date AND ${r.to}::date
        ${shift}${this.warehouse(r, raw('h."warehouseId"'))}${this.user(r, raw('h."workerUserId"'))}
      GROUP BY h.id, u."fullName", u.email, u.phone, w.id, w.name
      ORDER BY h."shiftDate" DESC, name ASC
      LIMIT 500`)
    const today = localDate(r.tz)
    const nowHm = new Intl.DateTimeFormat('en-GB', { timeZone: r.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())
    const items = rows.map((h) => {
      const taken = toInt(h.taken)
      const prepacked = toInt(h.prepacked)
      const returnedGood = toInt(h.returned_good)
      const returnedDamaged = toInt(h.returned_damaged)
      const lost = toInt(h.lost)
      const day = String(h.day)
      const shiftName = String(h.shift) === 'afternoon' ? 'afternoon' : 'morning'
      const open = h.status === 'OPEN'
      return {
        handoutId: String(h.id),
        userId: String(h.uid),
        name: String(h.name),
        date: day,
        shift: shiftName as 'morning' | 'afternoon',
        status: String(h.status) as 'OPEN' | 'CLOSED',
        warehouse: { id: String(h.wh_id), name: String(h.wh_name) },
        openedAt: h.openedAt as Date,
        closedAt: (h.closedAt as Date | null) ?? null,
        closeNote: (h.closeNote as string | null) ?? null,
        taken,
        prepacked,
        parcels: toInt(h.parcels),
        returnedGood,
        returnedDamaged,
        lost,
        held: taken - prepacked - returnedGood - returnedDamaged - lost,
        overdue: open && (day < today || (day === today && nowHm >= WMS_TEAM_DEFAULTS.shifts[shiftName].end)),
      }
    })
    const openRows = await this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
      SELECT h.id, h."workerUserId" AS uid, COALESCE(NULLIF(u."fullName", ''), u.email, u.phone, h."workerUserId") AS name,
        to_char(h."shiftDate", 'YYYY-MM-DD') AS day, h.shift
      FROM "WmsHandout" h LEFT JOIN "User" u ON u.id = h."workerUserId"
      WHERE h."tenantId" = ${r.tenantId} AND h.status = 'OPEN'${this.warehouse(r, raw('h."warehouseId"'))}
      ORDER BY h."shiftDate" ASC`)
    const alerts = openRows
      .map((h) => ({
        handoutId: String(h.id),
        userId: String(h.uid),
        name: String(h.name),
        date: String(h.day),
        shift: (String(h.shift) === 'afternoon' ? 'afternoon' : 'morning') as 'morning' | 'afternoon',
      }))
      .filter((h) => h.date < today || (h.date === today && nowHm >= WMS_TEAM_DEFAULTS.shifts[h.shift].end))
    return {
      range: { from: r.from, to: r.to, shift: r.shift, timezone: r.tz },
      items,
      alerts,
    }
  }

  /**
   * Analytique › Préparation — one payload (KPIs + series + packers + products).
   * Gap = open held + closed lost (same formula as Emballage). Includes OPEN handouts in scope.
   */
  async prep(scope: WmsTeamScope, q: WmsTeamQuery) {
    const t0 = Date.now()
    const r = await this.resolve(scope, q)
    const prev = this.previousRange(r.from, r.to)
    const rPrev: Resolved = {
      ...r,
      from: prev.from,
      to: prev.to,
      fromUtc: new Date(Date.parse(`${prev.from}T00:00:00Z`) - TZ_MARGIN_MS).toISOString(),
      toUtc: new Date(Date.parse(`${prev.to}T00:00:00Z`) + DAY_MS + TZ_MARGIN_MS).toISOString(),
    }
    const variantId = q.variantId?.trim() || null
    const shift = r.shift === 'all' ? Prisma.empty : Prisma.sql` AND h.shift = ${r.shift}`
    const variantLine = variantId ? Prisma.sql` AND l."variantId" = ${variantId}` : Prisma.empty
    // Same window as Emballage list: period days ∪ still-open handouts up to `to`.
    const handoutWindow = (from: string, to: string) => Prisma.sql`
      (
        (h."shiftDate" BETWEEN ${from}::date AND ${to}::date)
        OR (h.status = 'OPEN' AND h."shiftDate" <= ${to}::date)
      )`

    type Tot = {
      parcels: number
      taken: number
      prepacked: number
      returned: number
      damaged: number
      lost: number
      heldOpen: number
      chargedLost: number
      handouts: number
      overdueClosed: number
      activeMs: number
    }
    const emptyTot = (): Tot => ({
      parcels: 0,
      taken: 0,
      prepacked: 0,
      returned: 0,
      damaged: 0,
      lost: 0,
      heldOpen: 0,
      chargedLost: 0,
      handouts: 0,
      overdueClosed: 0,
      activeMs: 0,
    })
    const sumRows = (rows: Record<string, unknown>[]): Tot => {
      const t = emptyTot()
      for (const row of rows) {
        t.parcels += toInt(row.parcels)
        t.taken += toInt(row.taken)
        t.prepacked += toInt(row.prepacked)
        t.returned += toInt(row.returned_good)
        t.damaged += toInt(row.returned_damaged)
        t.lost += toInt(row.lost)
        t.heldOpen += toInt(row.held_open)
        t.chargedLost += toInt(row.charged_lost)
        t.handouts += toInt(row.handouts)
        t.overdueClosed += toInt(row.overdue_closed)
        t.activeMs += toInt(row.active_ms)
      }
      return t
    }
    const gapOf = (t: Tot) => t.heldOpen + t.lost
    const yieldOf = (t: Tot) => (t.taken > 0 ? Math.round((t.prepacked / t.taken) * 1000) / 10 : null)
    /** Relative % only — absolute diffs must never be shown with a % sign. */
    const kpiPair = (cur: number, prevN: number) => ({
      value: cur,
      delta: deltaPct(cur, prevN),
    })

    const overdueClosedExpr = Prisma.sql`
      h.status = 'CLOSED' AND h."closedAt" IS NOT NULL AND (
        (h.shift = 'afternoon' AND (
          (h."closedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${r.tz})::date > h."shiftDate"
          OR (h."closedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${r.tz})::time > ${WMS_TEAM_DEFAULTS.shifts.afternoon.end}::time
        ))
        OR (h.shift <> 'afternoon' AND (
          (h."closedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${r.tz})::date > h."shiftDate"
          OR (h."closedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${r.tz})::time > ${WMS_TEAM_DEFAULTS.shifts.morning.end}::time
        ))
      )`
    const aggSql = (from: string, to: string) => Prisma.sql`
      WITH hs AS (
        SELECT h.id, h.status, h."closeNote", h."openedAt", h."closedAt", h.shift, h."shiftDate"
        FROM "WmsHandout" h
        WHERE h."tenantId" = ${r.tenantId} AND ${handoutWindow(from, to)}
          ${shift}${this.warehouse(r, raw('h."warehouseId"'))}${this.user(r, raw('h."workerUserId"'))}
      ),
      ls AS (
        SELECT l."handoutId" AS id,
          SUM(l."qtyTaken")::int AS taken,
          SUM(l."qtyPrepacked")::int AS prepacked,
          SUM(l."qtyReturnedGood")::int AS returned_good,
          SUM(l."qtyReturnedDamaged")::int AS returned_damaged,
          SUM(l."qtyLost")::int AS lost
        FROM "WmsHandoutLine" l
        JOIN hs ON hs.id = l."handoutId"
        WHERE TRUE${variantLine}
        GROUP BY l."handoutId"
      ),
      bs AS (
        SELECT b."handoutId" AS id, SUM(b.parcels)::int AS parcels
        FROM "WmsPrepackBatch" b
        JOIN hs ON hs.id = b."handoutId"
        WHERE b.kind = 'PACK'
        GROUP BY b."handoutId"
      )
      SELECT
        COALESCE(SUM(bs.parcels), 0)::int AS parcels,
        COALESCE(SUM(ls.taken), 0)::int AS taken,
        COALESCE(SUM(ls.prepacked), 0)::int AS prepacked,
        COALESCE(SUM(ls.returned_good), 0)::int AS returned_good,
        COALESCE(SUM(ls.returned_damaged), 0)::int AS returned_damaged,
        COALESCE(SUM(ls.lost), 0)::int AS lost,
        COALESCE(SUM(CASE WHEN h.status = 'OPEN'
          THEN GREATEST(COALESCE(ls.taken,0) - COALESCE(ls.prepacked,0) - COALESCE(ls.returned_good,0) - COALESCE(ls.returned_damaged,0) - COALESCE(ls.lost,0), 0)
          ELSE 0 END), 0)::int AS held_open,
        COALESCE(SUM(CASE WHEN h.status = 'CLOSED' AND h."closeNote" LIKE '%[CHARGE]%' THEN COALESCE(ls.lost, 0) ELSE 0 END), 0)::int AS charged_lost,
        COUNT(*)::int AS handouts,
        COUNT(*) FILTER (WHERE ${overdueClosedExpr})::int AS overdue_closed,
        COALESCE(SUM(EXTRACT(EPOCH FROM COALESCE(h."closedAt", NOW()) - h."openedAt") * 1000), 0)::float8 AS active_ms
      FROM hs h
      LEFT JOIN ls ON ls.id = h.id
      LEFT JOIN bs ON bs.id = h.id`

    const today = localDate(r.tz)
    const nowHm = new Intl.DateTimeFormat('en-GB', {
      timeZone: r.tz,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date())

    const [
      curRows,
      prevRows,
      dailyWorkerBags,
      dailyMetrics,
      prevDailyMetrics,
      backlogRows,
      waitingLive,
      overdueOpen,
      workerRows,
      productRows,
      latencyRows,
      filterUsers,
      filterVariants,
      handoutDetailRows,
    ] = await Promise.all([
      this.prisma.$queryRaw<Record<string, unknown>[]>(aggSql(r.from, r.to)),
      this.prisma.$queryRaw<Record<string, unknown>[]>(aggSql(rPrev.from, rPrev.to)),
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        WITH hs AS (
          SELECT h.id, h."shiftDate", h."workerUserId"
          FROM "WmsHandout" h
          WHERE h."tenantId" = ${r.tenantId} AND ${handoutWindow(r.from, r.to)}
            ${shift}${this.warehouse(r, raw('h."warehouseId"'))}${this.user(r, raw('h."workerUserId"'))}
            ${variantId ? Prisma.sql` AND EXISTS (SELECT 1 FROM "WmsHandoutLine" l WHERE l."handoutId" = h.id AND l."variantId" = ${variantId})` : Prisma.empty}
        )
        SELECT to_char(h."shiftDate", 'YYYY-MM-DD') AS day, h."workerUserId" AS uid,
          COALESCE(NULLIF(u."fullName", ''), u.email, u.phone, h."workerUserId") AS name,
          COALESCE(SUM(b.parcels), 0)::int AS parcels
        FROM hs h
        LEFT JOIN "User" u ON u.id = h."workerUserId"
        LEFT JOIN "WmsPrepackBatch" b ON b."handoutId" = h.id AND b.kind = 'PACK'
        GROUP BY day, h."workerUserId", u."fullName", u.email, u.phone
        ORDER BY day ASC`),
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        WITH hs AS (
          SELECT h.id, h."shiftDate", h.status
          FROM "WmsHandout" h
          WHERE h."tenantId" = ${r.tenantId} AND ${handoutWindow(r.from, r.to)}
            ${shift}${this.warehouse(r, raw('h."warehouseId"'))}${this.user(r, raw('h."workerUserId"'))}
        ),
        ls AS (
          SELECT l."handoutId" AS id,
            SUM(l."qtyTaken")::int AS taken, SUM(l."qtyPrepacked")::int AS prepacked,
            SUM(l."qtyReturnedDamaged")::int AS damaged, SUM(l."qtyLost")::int AS lost,
            SUM(l."qtyReturnedGood")::int AS returned_good
          FROM "WmsHandoutLine" l JOIN hs ON hs.id = l."handoutId"
          WHERE TRUE${variantLine}
          GROUP BY l."handoutId"
        ),
        bs AS (
          SELECT b."handoutId" AS id, SUM(b.parcels)::int AS parcels
          FROM "WmsPrepackBatch" b JOIN hs ON hs.id = b."handoutId" WHERE b.kind = 'PACK'
          GROUP BY b."handoutId"
        )
        SELECT to_char(h."shiftDate", 'YYYY-MM-DD') AS day,
          COALESCE(SUM(bs.parcels), 0)::int AS parcels,
          COALESCE(SUM(ls.taken), 0)::int AS taken,
          COALESCE(SUM(ls.prepacked), 0)::int AS prepacked,
          COALESCE(SUM(ls.damaged), 0)::int AS damaged,
          COALESCE(SUM(ls.lost), 0)::int AS lost,
          COALESCE(SUM(CASE WHEN h.status = 'OPEN'
            THEN GREATEST(COALESCE(ls.taken,0) - COALESCE(ls.prepacked,0) - COALESCE(ls.returned_good,0) - COALESCE(ls.damaged,0) - COALESCE(ls.lost,0), 0)
            ELSE 0 END), 0)::int AS held_open
        FROM hs h
        LEFT JOIN ls ON ls.id = h.id
        LEFT JOIN bs ON bs.id = h.id
        GROUP BY day
        ORDER BY day ASC`),
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        WITH hs AS (
          SELECT h.id, h."shiftDate", h.status
          FROM "WmsHandout" h
          WHERE h."tenantId" = ${r.tenantId}
            AND h."shiftDate" BETWEEN ${rPrev.from}::date AND ${rPrev.to}::date
            ${shift}${this.warehouse(r, raw('h."warehouseId"'))}${this.user(r, raw('h."workerUserId"'))}
        ),
        ls AS (
          SELECT l."handoutId" AS id,
            SUM(l."qtyTaken")::int AS taken, SUM(l."qtyPrepacked")::int AS prepacked,
            SUM(l."qtyReturnedDamaged")::int AS damaged, SUM(l."qtyLost")::int AS lost,
            SUM(l."qtyReturnedGood")::int AS returned_good
          FROM "WmsHandoutLine" l JOIN hs ON hs.id = l."handoutId"
          WHERE TRUE${variantLine}
          GROUP BY l."handoutId"
        ),
        bs AS (
          SELECT b."handoutId" AS id, SUM(b.parcels)::int AS parcels
          FROM "WmsPrepackBatch" b JOIN hs ON hs.id = b."handoutId" WHERE b.kind = 'PACK'
          GROUP BY b."handoutId"
        )
        SELECT to_char(h."shiftDate", 'YYYY-MM-DD') AS day,
          COALESCE(SUM(bs.parcels), 0)::int AS parcels,
          COALESCE(SUM(ls.taken), 0)::int AS taken,
          COALESCE(SUM(ls.prepacked), 0)::int AS prepacked,
          COALESCE(SUM(ls.damaged), 0)::int AS damaged,
          COALESCE(SUM(ls.lost), 0)::int AS lost,
          COALESCE(SUM(CASE WHEN h.status = 'OPEN'
            THEN GREATEST(COALESCE(ls.taken,0) - COALESCE(ls.prepacked,0) - COALESCE(ls.returned_good,0) - COALESCE(ls.damaged,0) - COALESCE(ls.lost,0), 0)
            ELSE 0 END), 0)::int AS held_open
        FROM hs h
        LEFT JOIN ls ON ls.id = h.id
        LEFT JOIN bs ON bs.id = h.id
        GROUP BY day
        ORDER BY day ASC`),
      // End-of-day backlog ≈ confirmed orders without a USED ready-bag allocation by that local day.
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        WITH days AS (
          SELECT generate_series(${r.from}::date, ${r.to}::date, '1 day'::interval)::date AS day
        )
        SELECT to_char(d.day, 'YYYY-MM-DD') AS day, COUNT(o.id)::int AS bags
        FROM days d
        LEFT JOIN "Order" o ON o."tenantId" = ${r.tenantId}
          AND o."confirmedAt" IS NOT NULL
          AND (o."confirmedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${r.tz})::date <= d.day
          AND o.status IN ('CONFIRMED', 'PACKING', 'AWAITING_STOCK', 'AWAITING_PARCEL')
          AND NOT EXISTS (
            SELECT 1 FROM "WmsPrepackAllocation" a
            WHERE a."orderId" = o.id AND a.status = 'USED' AND a."usedAt" IS NOT NULL
              AND (a."usedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${r.tz})::date <= d.day
          )
          ${this.warehouse(r, raw('o."warehouseId"'))}
        GROUP BY d.day
        ORDER BY d.day ASC`),
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        SELECT COUNT(*)::int AS orders,
          COUNT(*)::int AS units,
          MIN(o."confirmedAt") AS oldest
        FROM "Order" o
        WHERE o."tenantId" = ${r.tenantId}
          AND o.status IN ('CONFIRMED', 'AWAITING_STOCK')
          ${this.warehouse(r, raw('o."warehouseId"'))}`),
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        SELECT h.id, to_char(h."shiftDate", 'YYYY-MM-DD') AS day, h.shift
        FROM "WmsHandout" h
        WHERE h."tenantId" = ${r.tenantId} AND h.status = 'OPEN'
          ${this.warehouse(r, raw('h."warehouseId"'))}${this.user(r, raw('h."workerUserId"'))}`),
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        WITH hs AS (
          SELECT h.id, h."workerUserId", h.status, h."closeNote", h."openedAt", h."closedAt", h.shift, h."shiftDate"
          FROM "WmsHandout" h
          WHERE h."tenantId" = ${r.tenantId} AND ${handoutWindow(r.from, r.to)}
            ${shift}${this.warehouse(r, raw('h."warehouseId"'))}${this.user(r, raw('h."workerUserId"'))}
        ),
        ls AS (
          SELECT l."handoutId" AS id,
            SUM(l."qtyTaken")::int AS taken, SUM(l."qtyPrepacked")::int AS prepacked,
            SUM(l."qtyReturnedGood")::int AS returned_good, SUM(l."qtyReturnedDamaged")::int AS returned_damaged,
            SUM(l."qtyLost")::int AS lost
          FROM "WmsHandoutLine" l JOIN hs ON hs.id = l."handoutId"
          WHERE TRUE${variantLine}
          GROUP BY l."handoutId"
        ),
        bs AS (
          SELECT b."handoutId" AS id, SUM(b.parcels)::int AS parcels
          FROM "WmsPrepackBatch" b JOIN hs ON hs.id = b."handoutId" WHERE b.kind = 'PACK'
          GROUP BY b."handoutId"
        )
        SELECT h."workerUserId" AS uid,
          COALESCE(NULLIF(u."fullName", ''), u.email, u.phone, h."workerUserId") AS name,
          COUNT(*)::int AS handouts,
          COALESCE(SUM(ls.taken), 0)::int AS taken,
          COALESCE(SUM(ls.prepacked), 0)::int AS prepacked,
          COALESCE(SUM(bs.parcels), 0)::int AS parcels,
          COALESCE(SUM(ls.returned_good), 0)::int AS returned_good,
          COALESCE(SUM(ls.returned_damaged), 0)::int AS returned_damaged,
          COALESCE(SUM(ls.lost), 0)::int AS lost,
          COALESCE(SUM(CASE WHEN h.status = 'OPEN'
            THEN GREATEST(COALESCE(ls.taken,0) - COALESCE(ls.prepacked,0) - COALESCE(ls.returned_good,0) - COALESCE(ls.returned_damaged,0) - COALESCE(ls.lost,0), 0)
            ELSE 0 END), 0)::int AS held_open,
          COALESCE(SUM(CASE WHEN h.status = 'CLOSED' AND h."closeNote" LIKE '%[CHARGE]%' THEN COALESCE(ls.lost, 0) ELSE 0 END), 0)::int AS charged_lost,
          COUNT(*) FILTER (WHERE ${overdueClosedExpr})::int AS overdue_closed,
          COALESCE(SUM(EXTRACT(EPOCH FROM COALESCE(h."closedAt", NOW()) - h."openedAt") * 1000), 0)::float8 AS active_ms
        FROM hs h
        LEFT JOIN "User" u ON u.id = h."workerUserId"
        LEFT JOIN ls ON ls.id = h.id
        LEFT JOIN bs ON bs.id = h.id
        GROUP BY h."workerUserId", u."fullName", u.email, u.phone
        ORDER BY taken DESC, name ASC`),
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        SELECT l."variantId" AS vid,
          COALESCE(SUM(CASE WHEN h.status = 'OPEN'
            THEN GREATEST(l."qtyTaken" - l."qtyPrepacked" - l."qtyReturnedGood" - l."qtyReturnedDamaged" - l."qtyLost", 0)
            ELSE 0 END), 0)::int AS to_pack,
          COALESCE(SUM(l."qtyPrepacked"), 0)::int AS prepacked,
          COALESCE(SUM(l."qtyReturnedDamaged"), 0)::int AS damaged,
          COALESCE(SUM(l."qtyLost"), 0)::int AS lost,
          COALESCE(SUM(CASE WHEN h.status = 'OPEN'
            THEN GREATEST(l."qtyTaken" - l."qtyPrepacked" - l."qtyReturnedGood" - l."qtyReturnedDamaged" - l."qtyLost", 0)
            ELSE 0 END), 0)::int + COALESCE(SUM(l."qtyLost"), 0)::int AS gap
        FROM "WmsHandout" h
        JOIN "WmsHandoutLine" l ON l."handoutId" = h.id
        WHERE h."tenantId" = ${r.tenantId} AND ${handoutWindow(r.from, r.to)}
          ${shift}${this.warehouse(r, raw('h."warehouseId"'))}${this.user(r, raw('h."workerUserId"'))}
          ${variantId ? Prisma.sql` AND l."variantId" = ${variantId}` : Prisma.empty}
        GROUP BY l."variantId"
        ORDER BY gap DESC, prepacked DESC
        LIMIT 100`),
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        SELECT AVG(EXTRACT(EPOCH FROM (a."usedAt" - o."confirmedAt")) / 3600.0)::float8 AS hours
        FROM "WmsPrepackAllocation" a
        JOIN "Order" o ON o.id = a."orderId"
        WHERE a."tenantId" = ${r.tenantId} AND a.status = 'USED'
          AND o."confirmedAt" IS NOT NULL AND a."usedAt" IS NOT NULL
          AND a."usedAt" >= ${r.fromUtc}::timestamp AND a."usedAt" < ${r.toUtc}::timestamp
          ${this.warehouse(r, raw('a."warehouseId"'))}`),
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        SELECT DISTINCT h."workerUserId" AS uid,
          COALESCE(NULLIF(u."fullName", ''), u.email, u.phone, h."workerUserId") AS name
        FROM "WmsHandout" h
        LEFT JOIN "User" u ON u.id = h."workerUserId"
        WHERE h."tenantId" = ${r.tenantId} AND ${handoutWindow(r.from, r.to)}
          ${this.warehouse(r, raw('h."warehouseId"'))}
        ORDER BY name ASC
        LIMIT 200`),
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        SELECT DISTINCT l."variantId" AS vid
        FROM "WmsHandout" h
        JOIN "WmsHandoutLine" l ON l."handoutId" = h.id
        WHERE h."tenantId" = ${r.tenantId} AND ${handoutWindow(r.from, r.to)}
          ${this.warehouse(r, raw('h."warehouseId"'))}
        LIMIT 200`),
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        WITH hs AS (
          SELECT h.id, h."workerUserId", h."shiftDate", h.shift, h.status, h."closeNote"
          FROM "WmsHandout" h
          WHERE h."tenantId" = ${r.tenantId} AND ${handoutWindow(r.from, r.to)}
            ${shift}${this.warehouse(r, raw('h."warehouseId"'))}${this.user(r, raw('h."workerUserId"'))}
        ),
        ls AS (
          SELECT l."handoutId" AS id,
            SUM(l."qtyTaken")::int AS taken, SUM(l."qtyPrepacked")::int AS prepacked,
            SUM(l."qtyReturnedGood")::int AS returned_good, SUM(l."qtyReturnedDamaged")::int AS returned_damaged,
            SUM(l."qtyLost")::int AS lost
          FROM "WmsHandoutLine" l JOIN hs ON hs.id = l."handoutId"
          WHERE TRUE${variantLine}
          GROUP BY l."handoutId"
        ),
        bs AS (
          SELECT b."handoutId" AS id, SUM(b.parcels)::int AS parcels
          FROM "WmsPrepackBatch" b JOIN hs ON hs.id = b."handoutId" WHERE b.kind = 'PACK'
          GROUP BY b."handoutId"
        )
        SELECT h.id, h."workerUserId" AS uid, to_char(h."shiftDate", 'YYYY-MM-DD') AS day, h.shift, h.status, h."closeNote",
          COALESCE(ls.taken, 0)::int AS taken,
          COALESCE(bs.parcels, 0)::int AS parcels,
          COALESCE(ls.prepacked, 0)::int AS prepacked,
          COALESCE(ls.lost, 0)::int AS lost,
          CASE WHEN h.status = 'OPEN'
            THEN GREATEST(COALESCE(ls.taken,0) - COALESCE(ls.prepacked,0) - COALESCE(ls.returned_good,0) - COALESCE(ls.returned_damaged,0) - COALESCE(ls.lost,0), 0)
            ELSE 0 END::int AS held_open
        FROM hs h
        LEFT JOIN ls ON ls.id = h.id
        LEFT JOIN bs ON bs.id = h.id
        ORDER BY h."shiftDate" DESC
        LIMIT 500`),
    ])

    const cur = sumRows(curRows)
    const prv = sumRows(prevRows)
    const gap = gapOf(cur)
    const gapPrev = gapOf(prv)
    const yld = yieldOf(cur)
    const yldPrev = yieldOf(prv)
    const avgHours = toNum(latencyRows[0]?.hours)
    const avgHoursPrev = null as number | null

    const overdueOpenCount = overdueOpen.filter((h) => {
      const day = String(h.day)
      const shiftName = String(h.shift) === 'afternoon' ? 'afternoon' : 'morning'
      return day < today || (day === today && nowHm >= WMS_TEAM_DEFAULTS.shifts[shiftName].end)
    }).length

    const waitingBags = toInt(waitingLive[0]?.orders) // order count as proxy; bags refined below if formats exist
    const waitingOldest = (waitingLive[0]?.oldest as Date | null) ?? null

    // Prefer format bag count from waiting when no warehouse filter mess — use units as bags fallback.
    const toPackNow = {
      bags: Math.max(waitingBags, toInt(waitingLive[0]?.units) > 0 ? waitingBags : 0),
      orders: waitingBags,
      oldestConfirmedAt: waitingOldest,
    }

    // Build day axis
    const days: string[] = []
    for (let d = r.from; d <= r.to; d = addDays(d, 1)) days.push(d)

    const workersByDay = new Map<string, Map<string, { name: string; parcels: number }>>()
    const workerKeys = new Map<string, string>()
    for (const row of dailyWorkerBags) {
      const day = String(row.day)
      const uid = String(row.uid)
      const name = String(row.name)
      workerKeys.set(uid, name)
      const m = workersByDay.get(day) ?? new Map()
      m.set(uid, { name, parcels: toInt(row.parcels) })
      workersByDay.set(day, m)
    }
    const topWorkers = [...workerKeys.entries()]
      .map(([uid, name]) => {
        let total = 0
        for (const m of workersByDay.values()) total += m.get(uid)?.parcels ?? 0
        return { uid, name, total }
      })
      .sort((a, b) => b.total - a.total)
      .slice(0, 8)

    const bagsByWorkerSeries = days.map((day) => {
      const point: Record<string, string | number> = { day }
      const m = workersByDay.get(day)
      for (const w of topWorkers) point[`w_${w.uid}`] = m?.get(w.uid)?.parcels ?? 0
      return point
    })

    const metricsByDay = new Map(dailyMetrics.map((row) => [String(row.day), row]))
    const prevDays: string[] = []
    for (let d = rPrev.from; d <= rPrev.to; d = addDays(d, 1)) prevDays.push(d)
    const prevMetricsByDay = new Map(prevDailyMetrics.map((row) => [String(row.day), row]))
    const prevAligned = days.map((_, i) => {
      const prevDay = prevDays[i]
      return prevDay ? prevMetricsByDay.get(prevDay) : undefined
    })
    const dayMetric = (row: Record<string, unknown> | undefined) => {
      const taken = toInt(row?.taken)
      const prepacked = toInt(row?.prepacked)
      const heldOpen = toInt(row?.held_open)
      const lost = toInt(row?.lost)
      return {
        gap: heldOpen + lost,
        damaged: toInt(row?.damaged),
        yieldPct: taken > 0 ? Math.round((prepacked / taken) * 1000) / 10 : null,
        taken,
        parcels: toInt(row?.parcels),
        prepacked,
      }
    }
    const yieldDamageSeries = days.map((day, i) => {
      const cur = dayMetric(metricsByDay.get(day))
      const prev = dayMetric(prevAligned[i])
      return {
        day,
        ...cur,
        gapCompare: prev.gap,
        damagedCompare: prev.damaged,
        yieldPctCompare: prev.yieldPct,
        takenCompare: prev.taken,
        parcelsCompare: prev.parcels,
      }
    })

    const backlogByDay = new Map(backlogRows.map((row) => [String(row.day), toInt(row.bags)]))
    const backlogSeries = days.map((day) => ({ day, backlog: backlogByDay.get(day) ?? 0 }))

    const packers = workerRows.map((row) => {
      const taken = toInt(row.taken)
      const prepacked = toInt(row.prepacked)
      const parcels = toInt(row.parcels)
      const heldOpen = toInt(row.held_open)
      const lost = toInt(row.lost)
      const gapU = heldOpen + lost
      const activeMs = toInt(row.active_ms)
      return {
        userId: String(row.uid),
        name: String(row.name),
        handouts: toInt(row.handouts),
        taken,
        parcels,
        prepacked,
        returned: toInt(row.returned_good),
        damaged: toInt(row.returned_damaged),
        gap: gapU,
        chargedLost: toInt(row.charged_lost),
        yieldPct: taken > 0 ? Math.round((prepacked / taken) * 1000) / 10 : null,
        bagsPerHour: perHour(parcels, activeMs),
        overdueClosed: toInt(row.overdue_closed),
      }
    })

    const variantIds = [
      ...new Set([
        ...productRows.map((p) => String(p.vid)),
        ...filterVariants.map((p) => String(p.vid)),
      ]),
    ]
    const variants =
      variantIds.length === 0
        ? []
        : await this.prisma.variant.findMany({
            where: { tenantId: r.tenantId, id: { in: variantIds } },
            select: {
              id: true,
              title: true,
              sku: true,
              product: { select: { title: true } },
            },
          })
    const vLabel = new Map(
      variants.map((v) => [
        v.id,
        {
          title: displayProductTitle(v.product?.title, v.title) || v.sku || v.id,
          format: (v.title ?? '').trim() || null,
          sku: v.sku,
        },
      ]),
    )

    const products = productRows.map((p) => {
      const vid = String(p.vid)
      const label = vLabel.get(vid)
      const prepacked = toInt(p.prepacked)
      const damaged = toInt(p.damaged)
      const base = prepacked + damaged
      return {
        variantId: vid,
        title: label?.title ?? vid,
        format: label?.format,
        sku: label?.sku ?? null,
        toPack: toInt(p.to_pack),
        packed: prepacked,
        damagedPct: base > 0 ? Math.round((damaged / base) * 1000) / 10 : 0,
        gap: toInt(p.gap),
      }
    })

    const handoutsByWorker = new Map<string, Array<Record<string, unknown>>>()
    for (const h of handoutDetailRows) {
      const uid = String(h.uid)
      const list = handoutsByWorker.get(uid) ?? []
      list.push({
        handoutId: String(h.id),
        date: String(h.day),
        shift: String(h.shift) === 'afternoon' ? 'afternoon' : 'morning',
        status: String(h.status),
        taken: toInt(h.taken),
        parcels: toInt(h.parcels),
        prepacked: toInt(h.prepacked),
        gap: toInt(h.held_open) + toInt(h.lost),
        closeNote: (h.closeNote as string | null) ?? null,
      })
      handoutsByWorker.set(uid, list)
    }

    const result = {
      range: { from: r.from, to: r.to, shift: r.shift, timezone: r.tz, previous: prev },
      kpis: {
        parcels: kpiPair(cur.parcels, prv.parcels),
        taken: kpiPair(cur.taken, prv.taken),
        yieldPct: {
          value: yld,
          delta: yld != null && yldPrev != null ? deltaPct(yld, yldPrev) : null,
        },
        gap: {
          value: gap,
          delta: deltaPct(gap, gapPrev),
          pctOfTaken: cur.taken > 0 ? Math.round((gap / cur.taken) * 1000) / 10 : null,
        },
        damaged: {
          value: cur.damaged,
          delta: deltaPct(cur.damaged, prv.damaged),
          pctOfTaken: cur.taken > 0 ? Math.round((cur.damaged / cur.taken) * 1000) / 10 : null,
        },
        avgConfirmToReadyHours: {
          value: avgHours != null ? Math.round(avgHours * 10) / 10 : null,
          delta: avgHours != null && avgHoursPrev != null ? deltaPct(avgHours, avgHoursPrev) : null,
        },
      },
      slim: {
        toPack: toPackNow,
        overdueOpen: overdueOpenCount,
        overdueClosed: cur.overdueClosed,
      },
      series: {
        bagsByWorker: bagsByWorkerSeries,
        workerKeys: topWorkers.map((w) => ({ key: `w_${w.uid}`, name: w.name })),
        yieldDamage: yieldDamageSeries,
        backlog: backlogSeries,
      },
      packers: packers.map((p) => ({ ...p, handoutsDetail: handoutsByWorker.get(p.userId) ?? [] })),
      products,
      filters: {
        workers: filterUsers.map((u) => ({ userId: String(u.uid), name: String(u.name) })),
        products: filterVariants.map((v) => {
          const vid = String(v.vid)
          const label = vLabel.get(vid)
          return { variantId: vid, title: label?.title ?? vid }
        }),
      },
    }
    this.logger.log(`[prep.analytics] ${Date.now() - t0}ms from=${r.from} to=${r.to} packers=${packers.length}`)
    return result
  }

  /** Per worker: parcels pre-packed, handout returns / damage / loss, orders labeled from ready parcels. */
  private async prepackStats(r: Resolved) {
    const t = r.tenantId
    const shift = r.shift === 'all' ? Prisma.empty : Prisma.sql` AND h.shift = ${r.shift}`
    const [batches, handouts, used] = await Promise.all([
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        SELECT b."workerUserId" AS uid, SUM(b.parcels)::int AS parcels
        FROM "WmsPrepackBatch" b
        WHERE b."tenantId" = ${t} AND b.kind = 'PACK' AND b."workerUserId" IS NOT NULL
          AND ${this.inRange(r, raw('b."createdAt"'))}${this.warehouse(r, raw('b."warehouseId"'))}${this.user(r, raw('b."workerUserId"'))}
        GROUP BY b."workerUserId"`),
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        SELECT h."workerUserId" AS uid,
          COALESCE(SUM(l."qtyReturnedGood"), 0)::int AS returned,
          COALESCE(SUM(l."qtyReturnedDamaged"), 0)::int AS damaged,
          COALESCE(SUM(l."qtyLost"), 0)::int AS lost
        FROM "WmsHandout" h JOIN "WmsHandoutLine" l ON l."handoutId" = h.id
        WHERE h."tenantId" = ${t} AND h."shiftDate" BETWEEN ${r.from}::date AND ${r.to}::date
          ${shift}${this.warehouse(r, raw('h."warehouseId"'))}${this.user(r, raw('h."workerUserId"'))}
        GROUP BY h."workerUserId"`),
      this.prisma.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
        SELECT a."usedByUserId" AS uid, COUNT(*)::int AS orders
        FROM "WmsPrepackAllocation" a
        WHERE a."tenantId" = ${t} AND a.status = 'USED' AND a."usedByUserId" IS NOT NULL
          AND ${this.inRange(r, raw('a."usedAt"'))}${this.warehouse(r, raw('a."warehouseId"'))}${this.user(r, raw('a."usedByUserId"'))}
        GROUP BY a."usedByUserId"`),
    ])
    const out = new Map<string, { parcels: number; returned: number; damaged: number; lost: number; fromParcels: number }>()
    const get = (uid: string) => {
      const row = out.get(uid) ?? { parcels: 0, returned: 0, damaged: 0, lost: 0, fromParcels: 0 }
      out.set(uid, row)
      return row
    }
    for (const b of batches) get(String(b.uid)).parcels = toInt(b.parcels)
    for (const h of handouts) {
      const row = get(String(h.uid))
      row.returned = toInt(h.returned)
      row.damaged = toInt(h.damaged)
      row.lost = toInt(h.lost)
    }
    for (const u of used) get(String(u.uid)).fromParcels = toInt(u.orders)
    return out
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
