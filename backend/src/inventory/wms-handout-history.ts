import { Prisma } from '@prisma/client'

import type { PrismaService } from '../prisma/prisma.service'

export type HandoutHistoryStatus = 'OPEN' | 'CLOSED' | 'GAP'

export type HandoutHistoryQuery = {
  from?: string
  to?: string
  warehouseIds: string[] | null
  workerUserId?: string
  status?: string
  q?: string
  page?: number
  pageSize?: number
  /** Inclusive fallback when from/to are omitted (YYYY-MM-DD). */
  today: string
}

export type HandoutHistoryParcel = {
  templateId: string
  name: string
  code: string | null
  parcels: number
}

export type HandoutHistoryItem = {
  id: string
  code: string
  status: 'OPEN' | 'CLOSED'
  warehouse: { id: string; name: string }
  worker: { userId: string; name: string }
  shiftDate: string
  shift: 'morning' | 'afternoon'
  openedAt: string
  closedAt: string | null
  openedBy: string | null
  durationMs: number
  products: number
  taken: number
  parcels: HandoutHistoryParcel[]
  parcelsCount: number
  returnedGood: number
  damaged: number
  lost: number
  held: number
  gap: number
  gapReason: string | null
  totals: {
    taken: number
    prepacked: number
    returnedGood: number
    returnedDamaged: number
    lost: number
    held: number
  }
}

export type HandoutHistoryPackerStat = {
  workerUserId: string
  name: string
  parcels: number
  taken: number
  lost: number
  damaged: number
  gapRate: number
}

export type HandoutHistoryResult = {
  from: string
  to: string
  page: number
  pageSize: number
  total: number
  items: HandoutHistoryItem[]
  totals: {
    taken: number
    parcels: number
    returnedGood: number
    damaged: number
    gap: number
  }
  packerStats: HandoutHistoryPackerStat[]
}

const YMD = /^\d{4}-\d{2}-\d{2}$/

export function handoutCode(id: string): string {
  return id.slice(-4).toUpperCase()
}

function ymdOr(value: string | undefined, fallback: string): string {
  return value && YMD.test(value) ? value : fallback
}

function addDaysYmd(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function asInt(v: unknown): number {
  const n = Number(v ?? 0)
  return Number.isFinite(n) ? Math.trunc(n) : 0
}

function asIso(v: unknown): string {
  if (v instanceof Date) return v.toISOString()
  if (typeof v === 'string') return v
  return ''
}

function asYmd(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'string') return v.slice(0, 10)
  return ''
}

function parseParcels(raw: unknown): HandoutHistoryParcel[] {
  const rows = Array.isArray(raw) ? raw : typeof raw === 'string' ? (JSON.parse(raw) as unknown[]) : []
  return rows
    .map((row) => {
      const r = row as Record<string, unknown>
      return {
        templateId: String(r.templateId ?? ''),
        name: String(r.name ?? r.code ?? ''),
        code: r.code == null ? null : String(r.code),
        parcels: asInt(r.parcels),
      }
    })
    .filter((p) => p.parcels !== 0 && p.name)
}

type HistorySqlRow = {
  total: number
  items: unknown
  totals: unknown
  packerStats: unknown
}

/**
 * History of every handout in a date range: one SQL round-trip (page + totals + packer stats).
 */
export async function loadHandoutHistory(
  prisma: PrismaService,
  tenantId: string,
  q: HandoutHistoryQuery,
): Promise<HandoutHistoryResult> {
  const to = ymdOr(q.to, q.today)
  const from = ymdOr(q.from, addDaysYmd(to, -29))
  const range = from <= to ? { from, to } : { from: to, to: from }
  const pageSize = Math.min(100, Math.max(1, q.pageSize ?? 25))
  const page = Math.max(1, q.page ?? 1)
  const offset = (page - 1) * pageSize
  const empty: HandoutHistoryResult = {
    ...range,
    page,
    pageSize,
    total: 0,
    items: [],
    totals: { taken: 0, parcels: 0, returnedGood: 0, damaged: 0, gap: 0 },
    packerStats: [],
  }
  if (q.warehouseIds && q.warehouseIds.length === 0) return empty

  const warehouseFilter = q.warehouseIds?.length
    ? Prisma.sql`AND h."warehouseId" IN (${Prisma.join(q.warehouseIds)})`
    : Prisma.empty
  const workerFilter = q.workerUserId?.trim()
    ? Prisma.sql`AND h."workerUserId" = ${q.workerUserId.trim()}`
    : Prisma.empty
  const status = (q.status ?? '').trim().toUpperCase()
  const statusFilter =
    status === 'OPEN'
      ? Prisma.sql`AND s.status = 'OPEN'`
      : status === 'CLOSED'
        ? Prisma.sql`AND s.status = 'CLOSED'`
        : status === 'GAP'
          ? Prisma.sql`AND s.status = 'CLOSED' AND COALESCE(lt.lost, 0) <> 0`
          : Prisma.empty
  const needle = (q.q ?? '').trim().replace(/^#/, '')
  const searchFilter = needle
    ? Prisma.sql`AND (
        UPPER(RIGHT(h.id, 4)) = UPPER(${needle})
        OR h.id ILIKE ${`%${needle}%`}
      )`
    : Prisma.empty

  const rows = await prisma.$queryRaw<HistorySqlRow[]>`
    WITH scoped AS (
      SELECT
        h.id,
        h.status::text AS status,
        h."warehouseId",
        w.name AS "warehouseName",
        h."workerUserId",
        COALESCE(NULLIF(trim(wu."fullName"), ''), NULLIF(trim(wu.email), ''), h."workerUserId") AS "workerName",
        h."shiftDate",
        CASE WHEN h.shift = 'afternoon' THEN 'afternoon' ELSE 'morning' END AS shift,
        h."openedAt",
        h."closedAt",
        COALESCE(NULLIF(trim(ou."fullName"), ''), NULLIF(trim(ou.email), '')) AS "openedBy",
        h."closeNote"
      FROM "WmsHandout" h
      JOIN "Warehouse" w ON w.id = h."warehouseId"
      LEFT JOIN "User" wu ON wu.id = h."workerUserId"
      LEFT JOIN "User" ou ON ou.id = h."openedByUserId"
      WHERE h."tenantId" = ${tenantId}
        AND h."shiftDate" >= ${range.from}::date
        AND h."shiftDate" <= ${range.to}::date
        ${warehouseFilter}
        ${workerFilter}
        ${searchFilter}
    ),
    line_tot AS (
      SELECT
        l."handoutId",
        COUNT(*)::int AS products,
        COALESCE(SUM(l."qtyTaken"), 0)::int AS taken,
        COALESCE(SUM(l."qtyPrepacked"), 0)::int AS prepacked,
        COALESCE(SUM(l."qtyReturnedGood"), 0)::int AS "returnedGood",
        COALESCE(SUM(l."qtyReturnedDamaged"), 0)::int AS damaged,
        COALESCE(SUM(l."qtyLost"), 0)::int AS lost,
        COALESCE(SUM(
          l."qtyTaken" - l."qtyPrepacked" - l."qtyReturnedGood" - l."qtyReturnedDamaged" - l."qtyLost"
        ), 0)::int AS held
      FROM "WmsHandoutLine" l
      WHERE l."handoutId" IN (SELECT id FROM scoped)
      GROUP BY l."handoutId"
    ),
    bag_tot AS (
      SELECT
        b."handoutId",
        COALESCE(SUM(
          CASE WHEN b.kind = 'PACK' THEN b.parcels WHEN b.kind = 'UNPACK' THEN -b.parcels ELSE 0 END
        ), 0)::int AS parcels
      FROM "WmsPrepackBatch" b
      WHERE b."handoutId" IN (SELECT id FROM scoped)
      GROUP BY b."handoutId"
    ),
    filtered AS (
      SELECT
        s.*,
        COALESCE(lt.products, 0) AS products,
        COALESCE(lt.taken, 0) AS taken,
        COALESCE(lt.prepacked, 0) AS prepacked,
        COALESCE(lt."returnedGood", 0) AS "returnedGood",
        COALESCE(lt.damaged, 0) AS damaged,
        COALESCE(lt.lost, 0) AS lost,
        COALESCE(lt.held, 0) AS held,
        COALESCE(bt.parcels, 0) AS "parcelsCount"
      FROM scoped s
      LEFT JOIN line_tot lt ON lt."handoutId" = s.id
      LEFT JOIN bag_tot bt ON bt."handoutId" = s.id
      WHERE TRUE
        ${statusFilter}
    ),
    page AS (
      SELECT * FROM filtered
      ORDER BY "openedAt" DESC, id DESC
      LIMIT ${pageSize} OFFSET ${offset}
    ),
    bags AS (
      SELECT
        s."handoutId",
        COALESCE(
          json_agg(
            json_build_object(
              'templateId', t.id,
              'name', COALESCE(NULLIF(trim(t.name), ''), t.code, t.id),
              'code', t.code,
              'parcels', s.parcels
            )
            ORDER BY t.name
          ) FILTER (WHERE s.parcels <> 0),
          '[]'::json
        ) AS parcels
      FROM (
        SELECT
          b."handoutId",
          b."templateId",
          SUM(CASE WHEN b.kind = 'PACK' THEN b.parcels WHEN b.kind = 'UNPACK' THEN -b.parcels ELSE 0 END)::int AS parcels
        FROM "WmsPrepackBatch" b
        WHERE b."handoutId" IN (SELECT id FROM page)
        GROUP BY b."handoutId", b."templateId"
      ) s
      JOIN "WmsPackTemplate" t ON t.id = s."templateId"
      GROUP BY s."handoutId"
    )
    SELECT
      (SELECT COUNT(*)::int FROM filtered) AS total,
      (
        SELECT COALESCE(json_agg(row_to_json(x) ORDER BY x."openedAt" DESC, x.id DESC), '[]'::json)
        FROM (
          SELECT
            p.id,
            p.status,
            p."warehouseId",
            p."warehouseName",
            p."workerUserId",
            p."workerName",
            p."shiftDate",
            p.shift,
            p."openedAt",
            p."closedAt",
            p."openedBy",
            p."closeNote",
            p.products,
            p.taken,
            p.prepacked,
            p."returnedGood",
            p.damaged,
            p.lost,
            p.held,
            p."parcelsCount",
            COALESCE(b.parcels, '[]'::json) AS parcels
          FROM page p
          LEFT JOIN bags b ON b."handoutId" = p.id
        ) x
      ) AS items,
      (
        SELECT json_build_object(
          'taken', COALESCE(SUM(taken), 0),
          'parcels', COALESCE(SUM("parcelsCount"), 0),
          'returnedGood', COALESCE(SUM("returnedGood"), 0),
          'damaged', COALESCE(SUM(damaged), 0),
          'gap', COALESCE(SUM(CASE WHEN status = 'CLOSED' THEN lost ELSE held + lost END), 0)
        )
        FROM filtered
      ) AS totals,
      (
        SELECT COALESCE(json_agg(row_to_json(s) ORDER BY s.parcels DESC, s.name ASC), '[]'::json)
        FROM (
          SELECT
            f."workerUserId",
            f."workerName" AS name,
            COALESCE(SUM(f."parcelsCount"), 0)::int AS parcels,
            COALESCE(SUM(f.taken), 0)::int AS taken,
            COALESCE(SUM(f.lost), 0)::int AS lost,
            COALESCE(SUM(f.damaged), 0)::int AS damaged,
            CASE
              WHEN COALESCE(SUM(f.taken), 0) > 0
              THEN ROUND((COALESCE(SUM(f.lost), 0)::numeric / SUM(f.taken)::numeric) * 1000) / 10
              ELSE 0
            END AS "gapRate"
          FROM filtered f
          GROUP BY f."workerUserId", f."workerName"
        ) s
      ) AS "packerStats"
  `

  const row = rows[0]
  if (!row) return empty
  const rawItems = Array.isArray(row.items) ? row.items : []
  const items: HandoutHistoryItem[] = rawItems.map((raw) => {
    const r = raw as Record<string, unknown>
    const openedAt = asIso(r.openedAt)
    const closedAt = r.closedAt ? asIso(r.closedAt) : null
    const openedMs = Date.parse(openedAt)
    const closedMs = closedAt ? Date.parse(closedAt) : Date.now()
    const taken = asInt(r.taken)
    const prepacked = asInt(r.prepacked)
    const returnedGood = asInt(r.returnedGood)
    const damaged = asInt(r.damaged)
    const lost = asInt(r.lost)
    const held = asInt(r.held)
    const statusValue = r.status === 'CLOSED' ? 'CLOSED' : 'OPEN'
    return {
      id: String(r.id),
      code: handoutCode(String(r.id)),
      status: statusValue,
      warehouse: { id: String(r.warehouseId), name: String(r.warehouseName ?? '') },
      worker: { userId: String(r.workerUserId), name: String(r.workerName ?? '') },
      shiftDate: asYmd(r.shiftDate),
      shift: r.shift === 'afternoon' ? 'afternoon' : 'morning',
      openedAt,
      closedAt,
      openedBy: r.openedBy ? String(r.openedBy) : null,
      durationMs: Number.isFinite(openedMs) ? Math.max(0, closedMs - openedMs) : 0,
      products: asInt(r.products),
      taken,
      parcels: parseParcels(r.parcels),
      parcelsCount: asInt(r.parcelsCount),
      returnedGood,
      damaged,
      lost,
      held,
      gap: statusValue === 'CLOSED' ? lost : held + lost,
      gapReason: r.closeNote ? String(r.closeNote) : null,
      totals: { taken, prepacked, returnedGood, returnedDamaged: damaged, lost, held },
    }
  })
  const totalsRaw = (row.totals ?? {}) as Record<string, unknown>
  const statsRaw = Array.isArray(row.packerStats) ? row.packerStats : []
  return {
    ...range,
    page,
    pageSize,
    total: asInt(row.total),
    items,
    totals: {
      taken: asInt(totalsRaw.taken),
      parcels: asInt(totalsRaw.parcels),
      returnedGood: asInt(totalsRaw.returnedGood),
      damaged: asInt(totalsRaw.damaged),
      gap: asInt(totalsRaw.gap),
    },
    packerStats: statsRaw.map((raw) => {
      const s = raw as Record<string, unknown>
      return {
        workerUserId: String(s.workerUserId ?? ''),
        name: String(s.name ?? ''),
        parcels: asInt(s.parcels),
        taken: asInt(s.taken),
        lost: asInt(s.lost),
        damaged: asInt(s.damaged),
        gapRate: Number(s.gapRate ?? 0) || 0,
      }
    }),
  }
}
