import { Prisma } from '@prisma/client'

import type { PrismaService } from '../prisma/prisma.service'

/**
 * Locations that are part of a process, not storage bins: they keep their stock when
 * « Emplacements (zones & casiers) » is switched off (picked orders wait in STAGING-OUT, ready
 * parcels sit in COLIS-PRETS, a dotation sits « Chez <préparateur> »).
 */
export const FLOW_LOCATION_CODES = ['STOCK-GENERAL', 'STAGING-OUT', 'COLIS-PRETS'] as const

export type WmsDisablePreview = {
  /** True when switching off changes nothing (no stock outside STOCK-GENERAL, no open task). */
  nothingToDo: boolean
  warehouses: Array<{
    id: string
    name: string
    locations: Array<{ id: string; code: string; variants: number; units: number }>
    units: number
  }>
  totals: { locations: number; variants: number; units: number }
  openPutawayTasks: number
  openPickTasks: number
  openPickWaves: number
}

type Db = PrismaService | Prisma.TransactionClient

/** Bin stock and open warehouse tasks of a tenant (read-only, set-based). */
export async function wmsDisablePreview(db: Db, tenantId: string): Promise<WmsDisablePreview> {
  const [rows, putaway, picks, waves] = await Promise.all([
    db.$queryRaw<
      Array<{
        warehouseId: string
        warehouseName: string
        locationId: string
        code: string
        variants: number
        units: number
      }>
    >`
      SELECT w.id AS "warehouseId", w.name AS "warehouseName", l.id AS "locationId", l.code,
             COUNT(DISTINCT il."variantId")::int AS variants,
             COALESCE(SUM(il."onHand"), 0)::int AS units
      FROM "InventoryLevel" il
      JOIN "WarehouseLocation" l ON l.id = il."locationId"
      JOIN "Warehouse" w ON w.id = il."warehouseId"
      WHERE w."tenantId" = ${tenantId}
        AND w.kind = 'INTERNAL'
        AND l."heldByUserId" IS NULL
        AND l."isDefault" = false
        AND l.code NOT IN (${Prisma.join([...FLOW_LOCATION_CODES])})
        AND (il."onHand" <> 0 OR il."incoming" <> 0 OR il."reserved" <> 0
             OR il."qualityControl" <> 0 OR il."damaged" <> 0 OR il."safetyStock" <> 0)
      GROUP BY w.id, w.name, l.id, l.code
      ORDER BY w.name, l.code
    `,
    db.putawayTask.count({ where: { tenantId, status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
    db.pickTask.count({ where: { tenantId, status: { in: ['OPEN', 'IN_PROGRESS', 'SHORT'] } } }),
    db.pickWave.count({ where: { tenantId, status: { in: ['OPEN', 'PICKING', 'SORTING'] } } }),
  ])

  const byWh = new Map<string, WmsDisablePreview['warehouses'][number]>()
  for (const r of rows) {
    const wh = byWh.get(r.warehouseId) ?? { id: r.warehouseId, name: r.warehouseName, locations: [], units: 0 }
    wh.locations.push({ id: r.locationId, code: r.code, variants: r.variants, units: r.units })
    wh.units += r.units
    byWh.set(r.warehouseId, wh)
  }
  const warehouses = [...byWh.values()]
  const variantRows = rows.length
    ? await db.$queryRaw<Array<{ n: number }>>`
        SELECT COUNT(DISTINCT il."variantId")::int AS n
        FROM "InventoryLevel" il
        WHERE il."locationId" IN (${Prisma.join(rows.map((r) => r.locationId))})
          AND (il."onHand" <> 0 OR il."incoming" <> 0 OR il."reserved" <> 0
               OR il."qualityControl" <> 0 OR il."damaged" <> 0 OR il."safetyStock" <> 0)
      `
    : [{ n: 0 }]
  const totals = {
    locations: rows.length,
    variants: variantRows[0]?.n ?? 0,
    units: warehouses.reduce((n, w) => n + w.units, 0),
  }
  return {
    nothingToDo: rows.length === 0 && putaway === 0 && picks === 0 && waves === 0,
    warehouses,
    totals,
    openPutawayTasks: putaway,
    openPickTasks: picks,
    openPickWaves: waves,
  }
}

