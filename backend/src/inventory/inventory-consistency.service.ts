import { Injectable, Logger } from '@nestjs/common'
import { InventoryMovementType, OrderStatus, Prisma, StockSourceMode } from '@prisma/client'

import { scopeJobTenants } from '../common/jobs-scope'
import { PrismaService } from '../prisma/prisma.service'
import type { StoredOrderLine } from './inventory.types'
import { excludeOpeningOffsetMovementsWhere } from './movement-opening-offset'
import { STAGED_BAG_SQL } from './stock-position'
import { StockService } from './stock.service'
import { PREPACK_LOCATION_CODE, STAGING_LOCATION_CODE } from './wms-prepack.service'

export const CONSISTENCY_KINDS = [
  /** Σ level.onHand of the warehouse ≠ ledger (RECEIVE + ADJUST + RETURN_IN + SHIP + TRANSFER_IN/OUT). */
  'onHand',
  /** Σ level.reserved ≠ open orders' demand (« Étagère » mode). */
  'reserved',
  /** « Colis prêts uniquement »: orders reserve bags, never loose units — Σ level.reserved must be 0. */
  'looseReservedParcel',
  /** COLIS-PRETS units ≠ Σ ready bags × units per bag. */
  'bagUnits',
  /** WmsPrepackStock.qtyReserved ≠ number of RESERVED bags. */
  'bagReserved',
  /** Bag still RESERVED by an order that no longer holds bags (cancelled, shipped, …). */
  'bagReservedClosedOrder',
  /** « Colis prêts uniquement »: a confirmed / packing / ready order with no bag reserved nor scanned. */
  'parcelOrderWithoutBag',
  /** STAGING-OUT units ≠ units of open orders scanned / picked and not shipped yet. */
  'staging',
  /** « Chez … » units ≠ Σ held of the open dotations. */
  'withPacker',
  /** A kit variant (isBundle, not a quantity offer) must never hold an InventoryLevel row. */
  'kitLevel',
  /** A cancelled order still holds a loose reservation or a RESERVED ready bag. */
  'cancelledOrderReservation',
] as const
export type ConsistencyKind = (typeof CONSISTENCY_KINDS)[number]

export type ConsistencyIssue = {
  kind: ConsistencyKind
  warehouseId: string
  warehouseName: string
  variantId: string | null
  sku: string | null
  title: string | null
  templateId?: string
  expected: number
  actual: number
}

export type TenantConsistencyReport = {
  tenantId: string
  tenantName: string
  reservationMode: 'SHELF' | 'PARCEL_ONLY'
  channelMode: boolean
  checkedAt: string
  warehouses: number
  variants: number
  mismatches: number
  byKind: Partial<Record<ConsistencyKind, number>>
  samples: ConsistencyIssue[]
}

const SAMPLE_LIMIT = 100
/** Orders that hold a loose reservation until the stock leaves (the SHIP movement). */
const LOOSE_RESERVED_STATUSES: OrderStatus[] = [
  OrderStatus.CONFIRMED,
  OrderStatus.PACKING,
  OrderStatus.READY_TO_SHIP,
  OrderStatus.STORE_PICKUP,
]
/** Same reservation kept while the stock rules deduct later (at delivery): only when no SHIP movement yet. */
const LATE_DEDUCT_STATUSES: OrderStatus[] = [
  OrderStatus.SHIPPED,
  OrderStatus.OUT_FOR_DELIVERY,
  OrderStatus.DELIVERY_FAILED,
  OrderStatus.RETURN_IN_TRANSIT,
]
/** Orders that may keep a RESERVED bag (same list as the release hook). */
const BAG_KEEP_STATUSES = ['CONFIRMED', 'AWAITING_PARCEL', 'PACKING', 'READY_TO_SHIP', 'STORE_PICKUP']

type Key = string
const key = (warehouseId: string, variantId: string): Key => `${warehouseId}|${variantId}`

/**
 * Nightly stock consistency check (read-only): every internal warehouse, per variant + warehouse totals.
 * The cron persists the reports (Monitoring); nothing here writes.
 */
@Injectable()
export class InventoryConsistencyService {
  private readonly logger = new Logger(InventoryConsistencyService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly stock: StockService,
  ) {}

  async checkAllTenants(opts?: { jobScope?: boolean }): Promise<TenantConsistencyReport[]> {
    const all = await this.prisma.tenant.findMany({ select: { id: true, name: true }, take: 500 })
    // Nightly cron only: dev machines restrict to JOBS_TENANT_ALLOWLIST (skips logged).
    const tenants = opts?.jobScope ? await scopeJobTenants(this.prisma, 'inventory.consistency', all, (t) => t.id) : all
    const out: TenantConsistencyReport[] = []
    for (const t of tenants) {
      try {
        out.push(await this.checkTenant(t.id, t.name))
      } catch (err) {
        this.logger.warn(`consistency ${t.id}: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    return out
  }

  /** Persist the reports (cron) and drop the ones older than 30 days. */
  async persist(reports: TenantConsistencyReport[]) {
    if (reports.length) {
      await this.prisma.inventoryConsistencyReport.createMany({
        data: reports.map((r) => ({
          tenantId: r.tenantId,
          mismatches: r.mismatches,
          report: r as unknown as Prisma.InputJsonValue,
        })),
      })
    }
    // tenant-scope-ignore: retention sweep of the platform-wide nightly reports
    await this.prisma.inventoryConsistencyReport.deleteMany({
      where: { createdAt: { lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } },
    })
  }

  /** Latest persisted report per tenant (Monitoring). */
  async latestReports(opts?: { onlyMismatches?: boolean; sinceHours?: number }) {
    const since = new Date(Date.now() - (opts?.sinceHours ?? 72) * 60 * 60 * 1000)
    const rows = await this.prisma.inventoryConsistencyReport.findMany({
      where: { createdAt: { gte: since }, ...(opts?.onlyMismatches ? { mismatches: { gt: 0 } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 1000,
      select: { id: true, tenantId: true, createdAt: true, mismatches: true, report: true },
    })
    const seen = new Set<string>()
    return rows.filter((r) => (seen.has(r.tenantId) ? false : (seen.add(r.tenantId), true)))
  }

  async checkTenant(tenantId: string, tenantName?: string): Promise<TenantConsistencyReport> {
    const [tenant, settings, warehouses] = await Promise.all([
      tenantName ? null : this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }),
      this.prisma.tenantInventorySettings.findUnique({
        where: { tenantId },
        select: { reservationMode: true, stockSourceMode: true },
      }),
      this.prisma.warehouse.findMany({
        where: { tenantId, archivedAt: null, kind: 'INTERNAL', stockLocked: false },
        select: { id: true, name: true, isDefault: true },
      }),
    ])
    const reservationMode = settings?.reservationMode === 'PARCEL_ONLY' ? 'PARCEL_ONLY' : 'SHELF'
    const channelMode = settings?.stockSourceMode === StockSourceMode.CHANNEL
    const whIds = warehouses.map((w) => w.id)
    const whName = new Map(warehouses.map((w) => [w.id, w.name]))
    const defaultWh = warehouses.find((w) => w.isDefault)?.id ?? warehouses[0]?.id ?? null
    const issues: ConsistencyIssue[] = []
    const byKind: Partial<Record<ConsistencyKind, number>> = {}
    const add = (i: Omit<ConsistencyIssue, 'warehouseName' | 'sku' | 'title'>) => {
      byKind[i.kind] = (byKind[i.kind] ?? 0) + 1
      issues.push({ ...i, warehouseName: whName.get(i.warehouseId) ?? i.warehouseId, sku: null, title: null })
    }
    const report = (variants: number): TenantConsistencyReport => ({
      tenantId,
      tenantName: tenantName ?? tenant?.name ?? tenantId,
      reservationMode,
      channelMode,
      checkedAt: new Date().toISOString(),
      warehouses: warehouses.length,
      variants,
      mismatches: issues.length,
      byKind,
      samples: issues.slice(0, SAMPLE_LIMIT),
    })
    if (!whIds.length) return report(0)

    // ── Levels, per warehouse + variant ──
    const levels = await this.prisma.inventoryLevel.findMany({
      where: { warehouseId: { in: whIds } },
      select: {
        warehouseId: true,
        variantId: true,
        onHand: true,
        reserved: true,
        location: { select: { code: true, heldByUserId: true } },
      },
    })
    type Agg = { onHand: number; reserved: number; prepack: number; staging: number; held: number }
    const agg = new Map<Key, Agg>()
    const aggOf = (k: Key) => {
      let a = agg.get(k)
      if (!a) agg.set(k, (a = { onHand: 0, reserved: 0, prepack: 0, staging: 0, held: 0 }))
      return a
    }
    for (const l of levels) {
      const a = aggOf(key(l.warehouseId, l.variantId))
      a.onHand += l.onHand
      a.reserved += l.reserved
      if (l.location.heldByUserId) a.held += l.onHand
      else if (l.location.code === PREPACK_LOCATION_CODE) a.prepack += l.onHand
      else if (l.location.code === STAGING_LOCATION_CODE) a.staging += l.onHand
    }

    // ── onHand vs ledger (same formula as StockService.onHandFromMovements, per warehouse) ──
    const ledgerTypes: InventoryMovementType[] = [
      InventoryMovementType.RECEIVE,
      InventoryMovementType.ADJUST,
      InventoryMovementType.RETURN_IN,
      InventoryMovementType.SHIP,
      InventoryMovementType.TRANSFER_IN,
      InventoryMovementType.TRANSFER_OUT,
    ]
    const ledgerRows = await this.prisma.inventoryMovement.groupBy({
      by: ['warehouseId', 'variantId'],
      where: {
        AND: [
          excludeOpeningOffsetMovementsWhere(),
          { tenantId, warehouseId: { in: whIds }, type: { in: ledgerTypes } },
        ],
      },
      _sum: { qty: true },
    })
    const ledger = new Map(ledgerRows.map((r) => [key(r.warehouseId, r.variantId), r._sum.qty ?? 0]))
    for (const k of new Set([...agg.keys(), ...ledger.keys()])) {
      const [warehouseId, variantId] = k.split('|') as [string, string]
      const actual = agg.get(k)?.onHand ?? 0
      const expected = ledger.get(k) ?? 0
      if (actual !== expected) add({ kind: 'onHand', warehouseId, variantId, expected, actual })
    }

    // ── Reservations ──
    if (!channelMode) {
      if (reservationMode === 'PARCEL_ONLY') {
        for (const [k, a] of agg) {
          if (a.reserved === 0) continue
          const [warehouseId, variantId] = k.split('|') as [string, string]
          add({ kind: 'looseReservedParcel', warehouseId, variantId, expected: 0, actual: a.reserved })
        }
        const bagless = await this.prisma.$queryRaw<Array<{ warehouseId: string | null; n: number }>>`
          SELECT o."warehouseId", COUNT(*)::int AS n
          FROM "Order" o
          WHERE o."tenantId" = ${tenantId}
            AND o.status::text IN ('CONFIRMED', 'PACKING', 'READY_TO_SHIP')
            AND NOT EXISTS (
              SELECT 1 FROM "WmsPrepackAllocation" a
              WHERE a."orderId" = o.id AND a.status::text IN ('RESERVED', 'USED')
            )
          GROUP BY o."warehouseId"
        `
        for (const r of bagless) {
          const warehouseId = r.warehouseId ?? defaultWh
          if (!warehouseId || !whName.has(warehouseId)) continue
          add({ kind: 'parcelOrderWithoutBag', warehouseId, variantId: null, expected: 0, actual: r.n })
        }
      } else {
        const demand = await this.looseDemand(tenantId, defaultWh)
        for (const k of new Set([...agg.keys(), ...demand.keys()])) {
          const [warehouseId, variantId] = k.split('|') as [string, string]
          if (!whName.has(warehouseId)) continue
          const actual = agg.get(k)?.reserved ?? 0
          const expected = demand.get(k) ?? 0
          if (actual !== expected) add({ kind: 'reserved', warehouseId, variantId, expected, actual })
        }
      }
    }

    // ── Ready bags ──
    const [stocks, reservedBags, closedReserved, stagedBagUnits] = await Promise.all([
      this.prisma.wmsPrepackStock.findMany({
        where: { tenantId, warehouseId: { in: whIds } },
        select: {
          warehouseId: true,
          templateId: true,
          qtyParcels: true,
          qtyReserved: true,
          template: { select: { lines: { select: { variantId: true, qty: true } } } },
        },
      }),
      this.prisma.wmsPrepackAllocation.groupBy({
        by: ['warehouseId', 'templateId'],
        where: { tenantId, status: 'RESERVED' },
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<Array<{ warehouseId: string; templateId: string; n: number }>>`
        SELECT a."warehouseId", a."templateId", COUNT(*)::int AS n
        FROM "WmsPrepackAllocation" a JOIN "Order" o ON o.id = a."orderId"
        WHERE a."tenantId" = ${tenantId} AND a.status = 'RESERVED'::"WmsPrepackAllocationStatus"
          AND o.status::text NOT IN (${Prisma.join(BAG_KEEP_STATUSES)})
        GROUP BY a."warehouseId", a."templateId"
      `,
      this.prisma.$queryRaw<Array<{ warehouseId: string; variantId: string; units: number }>>`
        SELECT a."warehouseId", l."variantId", SUM(l.qty)::int AS units
        FROM "WmsPrepackAllocation" a
        JOIN "WmsPackTemplateLine" l ON l."templateId" = a."templateId"
        JOIN "Order" o ON o.id = a."orderId"
        WHERE a."tenantId" = ${tenantId} AND ${STAGED_BAG_SQL}
        GROUP BY a."warehouseId", l."variantId"
      `,
    ])
    const bagUnits = new Map<Key, number>()
    for (const s of stocks) {
      for (const l of s.template.lines) {
        const k = key(s.warehouseId, l.variantId)
        bagUnits.set(k, (bagUnits.get(k) ?? 0) + s.qtyParcels * l.qty)
      }
    }
    for (const k of new Set([...bagUnits.keys(), ...[...agg].filter(([, a]) => a.prepack !== 0).map(([k2]) => k2)])) {
      const [warehouseId, variantId] = k.split('|') as [string, string]
      if (!whName.has(warehouseId)) continue
      const actual = agg.get(k)?.prepack ?? 0
      const expected = bagUnits.get(k) ?? 0
      if (actual !== expected) add({ kind: 'bagUnits', warehouseId, variantId, expected, actual })
    }
    const reservedCount = new Map(reservedBags.map((r) => [`${r.warehouseId}|${r.templateId}`, r._count._all]))
    const stockKeys = new Set(stocks.map((s) => `${s.warehouseId}|${s.templateId}`))
    for (const s of stocks) {
      const expected = reservedCount.get(`${s.warehouseId}|${s.templateId}`) ?? 0
      if (s.qtyReserved !== expected) {
        add({ kind: 'bagReserved', warehouseId: s.warehouseId, variantId: null, templateId: s.templateId, expected, actual: s.qtyReserved })
      }
    }
    for (const [k, n] of reservedCount) {
      const [warehouseId, templateId] = k.split('|') as [string, string]
      if (!stockKeys.has(k) && whName.has(warehouseId)) {
        add({ kind: 'bagReserved', warehouseId, variantId: null, templateId, expected: n, actual: 0 })
      }
    }
    for (const r of closedReserved) {
      if (!whName.has(r.warehouseId)) continue
      add({ kind: 'bagReservedClosedOrder', warehouseId: r.warehouseId, variantId: null, templateId: r.templateId, expected: 0, actual: r.n })
    }

    // ── STAGING-OUT: scanned bags + picked units of open orders not shipped yet ──
    const pickedRows = await this.prisma.$queryRaw<Array<{ warehouseId: string; variantId: string; units: number }>>`
      SELECT t."warehouseId", pl."variantId", SUM(pl."qtyPicked")::int AS units
      FROM "PickTask" t
      JOIN "PickTaskLine" pl ON pl."taskId" = t.id
      JOIN "Order" o ON o.id = t."orderId"
      WHERE t."tenantId" = ${tenantId} AND t.status::text <> 'CANCELLED'
        AND o.status::text IN ('CONFIRMED', 'PACKING', 'READY_TO_SHIP', 'STORE_PICKUP', 'ON_HOLD',
                               'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED', 'RETURN_IN_TRANSIT')
        AND NOT EXISTS (
          SELECT 1 FROM "InventoryMovement" m
          WHERE m."orderId" = t."orderId" AND m.type = 'SHIP'::"InventoryMovementType"
        )
      GROUP BY t."warehouseId", pl."variantId"
    `
    const stagedExpected = new Map<Key, number>()
    for (const r of [...stagedBagUnits, ...pickedRows]) {
      const k = key(r.warehouseId, r.variantId)
      stagedExpected.set(k, (stagedExpected.get(k) ?? 0) + Number(r.units))
    }
    for (const k of new Set([...stagedExpected.keys(), ...[...agg].filter(([, a]) => a.staging !== 0).map(([k2]) => k2)])) {
      const [warehouseId, variantId] = k.split('|') as [string, string]
      if (!whName.has(warehouseId)) continue
      const actual = agg.get(k)?.staging ?? 0
      const expected = stagedExpected.get(k) ?? 0
      if (actual !== expected) add({ kind: 'staging', warehouseId, variantId, expected, actual })
    }

    // ── « Chez … »: open dotations ──
    const heldRows = await this.prisma.$queryRaw<Array<{ warehouseId: string; variantId: string; held: number }>>`
      SELECT h."warehouseId", l."variantId",
             SUM(l."qtyTaken" - l."qtyPrepacked" - l."qtyReturnedGood" - l."qtyReturnedDamaged" - l."qtyLost")::int AS held
      FROM "WmsHandout" h JOIN "WmsHandoutLine" l ON l."handoutId" = h.id
      WHERE h."tenantId" = ${tenantId} AND h.status = 'OPEN'
      GROUP BY h."warehouseId", l."variantId"
    `
    const heldExpected = new Map(heldRows.map((r) => [key(r.warehouseId, r.variantId), Number(r.held)]))
    for (const k of new Set([...heldExpected.keys(), ...[...agg].filter(([, a]) => a.held !== 0).map(([k2]) => k2)])) {
      const [warehouseId, variantId] = k.split('|') as [string, string]
      if (!whName.has(warehouseId)) continue
      const actual = agg.get(k)?.held ?? 0
      const expected = heldExpected.get(k) ?? 0
      if (actual !== expected) add({ kind: 'withPacker', warehouseId, variantId, expected, actual })
    }

    // ── Kits never hold stock of their own ──
    const kitLevels = await this.prisma.inventoryLevel.findMany({
      where: {
        warehouseId: { in: whIds },
        variant: { tenantId, isBundle: true, isQuantityOffer: false },
      },
      select: { warehouseId: true, variantId: true, onHand: true },
    })
    for (const l of kitLevels) {
      if (!whName.has(l.warehouseId)) continue
      add({ kind: 'kitLevel', warehouseId: l.warehouseId, variantId: l.variantId, expected: 0, actual: l.onHand })
    }

    // ── Cancelled orders must hold neither loose units nor a ready bag ──
    const cancelledLoose = await this.prisma.$queryRaw<
      Array<{ warehouseId: string; variantId: string; held: number }>
    >`
      SELECT m."warehouseId", m."variantId", (-SUM(m.qty))::int AS held
      FROM "InventoryMovement" m
      JOIN "Order" o ON o.id = m."orderId"
      WHERE m."tenantId" = ${tenantId}
        AND o.status = 'CANCELLED'::"OrderStatus"
        AND m.type IN ('RESERVE'::"InventoryMovementType", 'RELEASE'::"InventoryMovementType")
      GROUP BY m."warehouseId", m."variantId"
      HAVING (-SUM(m.qty)) > 0
    `
    for (const r of cancelledLoose) {
      if (!whName.has(r.warehouseId)) continue
      add({
        kind: 'cancelledOrderReservation',
        warehouseId: r.warehouseId,
        variantId: r.variantId,
        expected: 0,
        actual: Number(r.held),
      })
    }
    const cancelledBags = await this.prisma.$queryRaw<
      Array<{ warehouseId: string; templateId: string; n: number }>
    >`
      SELECT a."warehouseId", a."templateId", COUNT(*)::int AS n
      FROM "WmsPrepackAllocation" a
      JOIN "Order" o ON o.id = a."orderId"
      WHERE a."tenantId" = ${tenantId}
        AND a.status = 'RESERVED'::"WmsPrepackAllocationStatus"
        AND o.status = 'CANCELLED'::"OrderStatus"
      GROUP BY a."warehouseId", a."templateId"
    `
    for (const r of cancelledBags) {
      if (!whName.has(r.warehouseId)) continue
      add({
        kind: 'cancelledOrderReservation',
        warehouseId: r.warehouseId,
        variantId: null,
        templateId: r.templateId,
        expected: 0,
        actual: r.n,
      })
    }

    // ── Labels for the samples ──
    const sampleIds = [...new Set(issues.slice(0, SAMPLE_LIMIT).map((i) => i.variantId).filter((v): v is string => !!v))]
    if (sampleIds.length) {
      const variants = await this.prisma.variant.findMany({
        where: { tenantId, id: { in: sampleIds } },
        select: { id: true, sku: true, title: true, product: { select: { title: true } } },
      })
      const byId = new Map(variants.map((v) => [v.id, v]))
      for (const i of issues.slice(0, SAMPLE_LIMIT)) {
        const v = i.variantId ? byId.get(i.variantId) : null
        if (!v) continue
        i.sku = v.sku
        i.title = [v.product?.title, v.title].filter(Boolean).join(' — ')
      }
    }
    const variantKeys = new Set([...agg.keys(), ...ledger.keys()].map((k) => k.split('|')[1]))
    return report(variantKeys.size)
  }

  /** « Étagère » demand per warehouse + variant: reserved statuses, and later statuses while nothing was shipped. */
  private async looseDemand(tenantId: string, defaultWh: string | null): Promise<Map<Key, number>> {
    const orders = await this.prisma.order.findMany({
      where: {
        tenantId,
        OR: [
          { status: { in: LOOSE_RESERVED_STATUSES } },
          { status: { in: LATE_DEDUCT_STATUSES } },
          { status: OrderStatus.ON_HOLD, holdKeptReservation: true },
        ],
      },
      select: { id: true, status: true, warehouseId: true, lines: true },
    })
    const late = orders.filter((o) => o.status !== OrderStatus.ON_HOLD && !LOOSE_RESERVED_STATUSES.includes(o.status))
    const shipped = new Set<string>()
    for (let i = 0; i < late.length; i += 1000) {
      const ids = late.slice(i, i + 1000).map((o) => o.id)
      const rows = await this.prisma.inventoryMovement.findMany({
        where: { tenantId, orderId: { in: ids }, type: InventoryMovementType.SHIP },
        select: { orderId: true },
        distinct: ['orderId'],
      })
      for (const r of rows) if (r.orderId) shipped.add(r.orderId)
    }
    // A late status only keeps its reservation when it reserved first (RESERVE movement) and never shipped.
    const reservedLate = new Set<string>()
    const lateOpen = late.filter((o) => !shipped.has(o.id))
    for (let i = 0; i < lateOpen.length; i += 1000) {
      const ids = lateOpen.slice(i, i + 1000).map((o) => o.id)
      const rows = await this.prisma.inventoryMovement.findMany({
        where: { tenantId, orderId: { in: ids }, type: InventoryMovementType.RESERVE },
        select: { orderId: true },
        distinct: ['orderId'],
      })
      for (const r of rows) if (r.orderId) reservedLate.add(r.orderId)
    }
    const open = orders.filter((o) => LOOSE_RESERVED_STATUSES.includes(o.status) || o.status === OrderStatus.ON_HOLD || reservedLate.has(o.id))
    const demands = await this.stock.expandDemandMany(
      tenantId,
      open.map((o) => (Array.isArray(o.lines) ? o.lines : []) as StoredOrderLine[]),
    )
    const out = new Map<Key, number>()
    open.forEach((o, i) => {
      const wh = o.warehouseId ?? defaultWh
      if (!wh) return
      for (const [variantId, need] of demands[i]!) {
        const k = key(wh, variantId)
        out.set(k, (out.get(k) ?? 0) + need.qty)
      }
    })
    return out
  }
}
