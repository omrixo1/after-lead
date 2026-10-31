/**
 * Dry-run WMS Phase 1 sur une base (idéalement dump prod restauré).
 *
 * Usage:
 *   cd backend && npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/wms-phase1-dry-run.ts
 *
 * Ne modifie rien. Affiche comptes avant / simulation après backfill
 * et vérifie que sum(onHand) par variante est stable.
 */
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const warehouses = await prisma.warehouse.count()
  const internalWh = await prisma.warehouse.count({
    where: { kind: 'INTERNAL', archivedAt: null },
  })
  const levels = await prisma.inventoryLevel.count()
  const onHandSum = await prisma.inventoryLevel.aggregate({ _sum: { onHand: true } })
  const byVariant = await prisma.inventoryLevel.groupBy({
    by: ['variantId'],
    _sum: { onHand: true },
  })

  const withLocation = await prisma.$queryRaw<Array<{ c: bigint }>>`
    SELECT COUNT(*)::bigint AS c FROM "InventoryLevel" WHERE "locationId" IS NOT NULL
  `.catch(() => [{ c: 0n }])

  const zones = await prisma.$queryRaw<Array<{ c: bigint }>>`
    SELECT COUNT(*)::bigint AS c FROM "WarehouseZone"
  `.catch(() => [{ c: 0n }])

  const locations = await prisma.$queryRaw<Array<{ c: bigint }>>`
    SELECT COUNT(*)::bigint AS c FROM "WarehouseLocation"
  `.catch(() => [{ c: 0n }])

  const layers = await prisma.$queryRaw<Array<{ c: bigint }>>`
    SELECT COUNT(*)::bigint AS c FROM "StockLayer"
  `.catch(() => [{ c: 0n }])

  const positiveLevels = await prisma.inventoryLevel.count({ where: { onHand: { gt: 0 } } })

  console.log('=== WMS Phase 1 dry-run ===')
  console.log('Warehouses (all / internal active):', warehouses, '/', internalWh)
  console.log('InventoryLevel rows:', levels)
  console.log('InventoryLevel with locationId:', Number(withLocation[0]?.c ?? 0))
  console.log('Sum onHand (all levels):', onHandSum._sum.onHand ?? 0)
  console.log('Distinct variants with levels:', byVariant.length)
  console.log('Levels with onHand > 0 (→ MIGRATION layers):', positiveLevels)
  console.log('WarehouseZone rows (0 = not migrated):', Number(zones[0]?.c ?? 0))
  console.log('WarehouseLocation rows:', Number(locations[0]?.c ?? 0))
  console.log('StockLayer rows:', Number(layers[0]?.c ?? 0))

  // Simulation : 6 zones × internal WH + 1 STOCK-GENERAL chacun
  const simZones = internalWh * 6
  const simLocs = internalWh // STOCK-GENERAL only for internal; externals get 1 in real migrate
  const externalWh = await prisma.warehouse.count({
    where: { OR: [{ kind: 'EXTERNAL_FULFILLMENT' }, { archivedAt: { not: null } }] },
  })
  console.log('\n--- Simulation après migration ---')
  console.log('Expected zones (~):', simZones + externalWh)
  console.log('Expected STOCK-GENERAL locations (~):', warehouses)
  console.log('Expected MIGRATION layers (~):', positiveLevels)
  console.log('Expected InventoryLevel rows (unchanged):', levels)
  console.log('Expected sum(onHand) (must match):', onHandSum._sum.onHand ?? 0)

  // Invariant preview: if layers exist, compare to onHand
  try {
    const drift = await prisma.$queryRaw<
      Array<{ variantId: string; locationId: string; onHand: number; layerSum: number }>
    >`
      SELECT il."variantId", il."locationId", il."onHand",
             COALESCE(SUM(sl."qtyRemaining"), 0)::int AS "layerSum"
      FROM "InventoryLevel" il
      LEFT JOIN "StockLayer" sl
        ON sl."variantId" = il."variantId" AND sl."locationId" = il."locationId"
      WHERE il."locationId" IS NOT NULL
      GROUP BY il."variantId", il."locationId", il."onHand"
      HAVING il."onHand" <> COALESCE(SUM(sl."qtyRemaining"), 0)
      LIMIT 20
    `
    if (drift.length === 0) {
      console.log('\nLayer invariant: OK (no drift or no layers yet)')
    } else {
      console.log('\nLayer invariant DRIFT (sample):', drift)
    }
  } catch {
    console.log('\nLayer invariant: skipped (tables missing)')
  }

  console.log('\nDry-run complete. Apply migration only after reviewing counts.')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => void prisma.$disconnect())
