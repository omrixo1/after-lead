import { Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'

/**
 * One stock rule for every screen, check and channel push:
 *
 *   En main     = physical units in the warehouse, loose + inside ready bags (COLIS-PRETS, or STAGING-OUT once
 *                 the bag was scanned for an order that has not shipped yet: still the same packed bag).
 *                 Units a packer holds on an open dotation (« Chez <préparateur> ») are NOT in it.
 *   Chez préparateur = units on open dotations: shown apart, never disponible until the dotation is closed.
 *   Engagé      = units reserved by orders: loose reservations (InventoryLevel.reserved) + the units of the
 *                 ready bags reserved for an order (a reserved « Pack ×N » = N units), until the order ships.
 *   Disponible  = En main − Engagé − Contrôle qualité − Endommagé − Sécurité.
 */

export const PREPACK_LOCATION = 'COLIS-PRETS'

/** Prisma filter: the stock the warehouse really holds (no open-dotation location). */
export const NOT_HELD_LEVEL = { location: { heldByUserId: null } } as const

/** Prisma `include`/`select` fragment so level rows carry what {@link positionOf} needs. */
export const LEVEL_LOCATION_SELECT = { location: { select: { code: true, heldByUserId: true } } } as const

export type PositionLevel = {
  onHand: number
  reserved: number
  qualityControl?: number | null
  damaged?: number | null
  safetyStock?: number | null
  incoming?: number | null
  location?: { code: string; heldByUserId: string | null } | null
}

export type StockPosition = {
  /** Physical units in the warehouse (loose + in ready bags), without open dotations. */
  onHand: number
  /** Of which sitting in « Colis prêts » (COLIS-PRETS shelf only — not staged for a send). */
  inBags: number
  /**
   * Units of bags already scanned / sent and waiting in STAGING-OUT (not shipped out of stock yet).
   * Still part of onHand and engaged; shown separately so packers do not read them as « en colis prêts ».
   */
  inExpedition: number
  /** Units currently with a packer (open dotation). */
  withPacker: number
  /** Orders' reservations: loose + bags. */
  reserved: number
  reservedBags: number
  qualityControl: number
  damaged: number
  safetyStock: number
  incoming: number
  available: number
}

export type PositionOpts = {
  /** Units of ready bags reserved by orders (see {@link loadBagEngaged}). */
  bagEngaged?: number
  /** Of those, units of bags already scanned for an order (moved COLIS-PRETS → STAGING-OUT, not shipped). */
  bagStaged?: number
  /** Shop-managed stock (CHANNEL source): the shop does the reservations, not us. */
  channelMode?: boolean
}

export function positionOf(levels: readonly PositionLevel[], opts: PositionOpts = {}): StockPosition {
  let onHand = 0
  let inBags = 0
  let withPacker = 0
  let reserved = 0
  let qc = 0
  let damaged = 0
  let safety = 0
  let incoming = 0
  for (const l of levels) {
    if (l.location?.heldByUserId) {
      withPacker += l.onHand
      continue
    }
    onHand += l.onHand
    if (l.location?.code === PREPACK_LOCATION) inBags += l.onHand
    reserved += l.reserved
    qc += l.qualityControl ?? 0
    damaged += l.damaged ?? 0
    safety += l.safetyStock ?? 0
    incoming += l.incoming ?? 0
  }
  const reservedBags = opts.channelMode ? 0 : Math.max(0, opts.bagEngaged ?? 0)
  // Staged bags stay in onHand / engaged, but are NOT labelled « colis prêts ».
  const staged = opts.channelMode ? 0 : Math.max(0, opts.bagStaged ?? 0)
  const inExpedition = Math.min(Math.max(0, onHand - inBags), staged)
  const engaged = reserved + reservedBags
  const available = opts.channelMode ? onHand - reserved : onHand - engaged - qc - damaged - safety
  return {
    onHand,
    inBags,
    inExpedition,
    withPacker,
    reserved: engaged,
    reservedBags,
    qualityControl: qc,
    damaged,
    safetyStock: safety,
    incoming,
    available,
  }
}

/** Units of reserved ready bags, per warehouse and variant. */
export class BagEngaged {
  constructor(
    private readonly byKey: Map<string, number>,
    private readonly stagedByKey: Map<string, number> = new Map(),
  ) {}

  static empty() {
    return new BagEngaged(new Map())
  }

  /** {@link positionOf} options for one warehouse + variant. */
  opts(warehouseId: string, variantId: string): Pick<PositionOpts, 'bagEngaged' | 'bagStaged'> {
    const key = BagEngaged.key(warehouseId, variantId)
    return { bagEngaged: this.byKey.get(key) ?? 0, bagStaged: this.stagedByKey.get(key) ?? 0 }
  }

  private static key(warehouseId: string, variantId: string) {
    return `${warehouseId}|${variantId}`
  }

  of(warehouseId: string, variantId: string): number {
    return this.byKey.get(BagEngaged.key(warehouseId, variantId)) ?? 0
  }

  /** All warehouses (a screen without a warehouse filter). */
  ofAny(variantId: string): number {
    let n = 0
    for (const [k, v] of this.byKey) if (k.endsWith(`|${variantId}`)) n += v
    return n
  }

  static fromRows(rows: Array<{ warehouseId: string; variantId: string; units: number; staged?: number }>) {
    const m = new Map<string, number>()
    const staged = new Map<string, number>()
    for (const r of rows) {
      const key = BagEngaged.key(r.warehouseId, r.variantId)
      m.set(key, Number(r.units) || 0)
      if (r.staged) staged.set(key, Number(r.staged) || 0)
    }
    return new BagEngaged(m, staged)
  }
}

type Db = Pick<PrismaService, '$queryRaw' | 'tenantInventorySettings'> | Prisma.TransactionClient

/**
 * Order statuses in which the units of a USED bag can still wait in STAGING-OUT: from the scan until the stock leaves
 * (SHIP movement, at shipping or at delivery depending on the stock rules) or the bag is put back (cancel / return).
 */
export const STAGED_BAG_ORDER_STATUSES = [
  'CONFIRMED',
  'AWAITING_PARCEL',
  'PACKING',
  'READY_TO_SHIP',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERY_FAILED',
  'RETURN_IN_TRANSIT',
  'ON_HOLD',
  'STORE_PICKUP',
] as const

/** SQL filter on `a` (WmsPrepackAllocation) + `o` (Order): a USED bag whose units are still in STAGING-OUT. */
export const STAGED_BAG_SQL = Prisma.sql`(
  a.status = 'USED'::"WmsPrepackAllocationStatus"
  AND o.status::text IN (${Prisma.join([...STAGED_BAG_ORDER_STATUSES])})
  AND NOT EXISTS (
    SELECT 1 FROM "InventoryMovement" m
    WHERE m."orderId" = a."orderId" AND m.type = 'SHIP'::"InventoryMovementType"
  )
)`

/**
 * Units committed to orders inside ready bags: bags RESERVED for an order, plus bags USED by an open order whose units
 * still wait in STAGING-OUT (until the SHIP movement — at shipping or at delivery — or until the bag is put back).
 * Tenant-wide, one small query.
 * « Colis prêts uniquement » only: there an order reserves bags and never loose units. In the other modes a bag attached
 * to an order mirrors the loose reservation already counted in `InventoryLevel.reserved` (no double count).
 */
export async function loadBagEngaged(
  db: Db,
  tenantId: string,
  /** Pass reservationMode when the caller already loaded TenantInventorySettings (avoids a duplicate round-trip). */
  knownReservationMode?: string | null,
): Promise<BagEngaged> {
  // Other modes: nothing to add, skip the join (a plain indexed read instead of the aggregate).
  let mode = knownReservationMode
  if (mode === undefined) {
    const row = await (db as PrismaService).tenantInventorySettings.findUnique({
      where: { tenantId },
      select: { reservationMode: true },
    })
    mode = row?.reservationMode ?? null
  }
  if (mode !== 'PARCEL_ONLY') return BagEngaged.empty()
  const rows = await (db as PrismaService).$queryRaw<
    Array<{ warehouseId: string; variantId: string; units: number; staged: number }>
  >(
    Prisma.sql`
      SELECT a."warehouseId" AS "warehouseId", l."variantId" AS "variantId", SUM(l.qty)::int AS units,
             SUM(CASE WHEN a.status = 'USED' THEN l.qty ELSE 0 END)::int AS staged
      FROM "WmsPrepackAllocation" a
      JOIN "WmsPackTemplateLine" l ON l."templateId" = a."templateId"
      JOIN "Order" o ON o.id = a."orderId"
      JOIN "TenantInventorySettings" ts ON ts."tenantId" = a."tenantId"
      WHERE a."tenantId" = ${tenantId}
        AND ts."reservationMode"::text = 'PARCEL_ONLY'
        AND (a.status = 'RESERVED' OR ${STAGED_BAG_SQL})
      GROUP BY a."warehouseId", l."variantId"
    `,
  )
  return BagEngaged.fromRows(rows)
}
