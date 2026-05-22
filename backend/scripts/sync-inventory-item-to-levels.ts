/**
 * Copie le stock legacy `InventoryItem` → `InventoryLevel` (entrepôt par défaut),
 * puis remet les champs dépréciés de l’article à zéro.
 *
 * Usage (depuis backend/) :
 *   npx ts-node -r tsconfig-paths/register scripts/sync-inventory-item-to-levels.ts
 *   npx ts-node -r tsconfig-paths/register scripts/sync-inventory-item-to-levels.ts --tenant=<tenantId>
 *   npx ts-node -r tsconfig-paths/register scripts/sync-inventory-item-to-levels.ts --dry-run
 */
import { PrismaClient } from '@prisma/client'

import {
  aggregateInventoryLevels,
  getOrCreateInventoryLevel,
} from '../src/inventory/inventory-level.helper'

const prisma = new PrismaClient()

async function ensureDefaultWarehouse(tenantId: string): Promise<string> {
  const existing = await prisma.warehouse.findFirst({
    where: { tenantId, isDefault: true },
    select: { id: true },
  })
  if (existing) return existing.id
  const fallback = await prisma.warehouse.findFirst({
    where: { tenantId },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  })
  if (fallback) return fallback.id
  const created = await prisma.warehouse.create({
    data: { tenantId, name: 'Entrepôt principal', isDefault: true },
  })
  return created.id
}

function hasLegacyStock(item: {
  quantityInternal: number
  quantityReserved: number
  quantityIncoming: number
  quantityFulfillment: number
}): boolean {
  return (
    item.quantityInternal > 0 ||
    item.quantityReserved > 0 ||
    item.quantityIncoming > 0 ||
    item.quantityFulfillment > 0
  )
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run')
  const tenantArg = process.argv.find((a) => a.startsWith('--tenant='))
  const tenantFilter = tenantArg?.split('=')[1]?.trim() || null

  const items = await prisma.inventoryItem.findMany({
    where: {
      ...(tenantFilter ? { tenantId: tenantFilter } : {}),
      OR: [
        { quantityInternal: { gt: 0 } },
        { quantityReserved: { gt: 0 } },
        { quantityIncoming: { gt: 0 } },
        { quantityFulfillment: { gt: 0 } },
      ],
    },
    select: {
      id: true,
      tenantId: true,
      warehouseId: true,
      quantityInternal: true,
      quantityReserved: true,
      quantityIncoming: true,
      quantityFulfillment: true,
      inventoryLevels: {
        select: {
          warehouseId: true,
          quantityInternal: true,
          quantityReserved: true,
          quantityIncoming: true,
          quantityFulfillment: true,
        },
      },
    },
  })

  let synced = 0
  let zeroed = 0

  for (const item of items) {
    if (!item.tenantId) {
      console.warn(`[skip] item ${item.id} sans tenantId`)
      continue
    }
    const tenantId = item.tenantId
    const warehouseId =
      item.warehouseId?.trim() ||
      item.inventoryLevels[0]?.warehouseId ||
      (await ensureDefaultWarehouse(tenantId))

    const agg = aggregateInventoryLevels(item.inventoryLevels)
    const legacy = hasLegacyStock(item)
    const levelHasStock =
      agg.quantityInternal > 0 ||
      agg.quantityReserved > 0 ||
      agg.quantityIncoming > 0 ||
      agg.quantityFulfillment > 0

    if (!legacy && levelHasStock) {
      if (!dryRun) {
        await prisma.inventoryItem.update({
          where: { id: item.id },
          data: {
            quantityInternal: 0,
            quantityReserved: 0,
            quantityIncoming: 0,
            quantityFulfillment: 0,
            warehouseId: null,
          },
        })
      }
      zeroed += 1
      continue
    }

    if (!legacy) continue

    const targetInternal = Math.max(item.quantityInternal, agg.quantityInternal)
    const targetReserved = Math.max(item.quantityReserved, agg.quantityReserved)
    const targetIncoming = Math.max(item.quantityIncoming, agg.quantityIncoming)
    const targetFulfillment = Math.max(item.quantityFulfillment, agg.quantityFulfillment)

    console.log(
      `[${dryRun ? 'dry' : 'sync'}] item=${item.id} tenant=${tenantId} wh=${warehouseId} internal=${targetInternal} reserved=${targetReserved}`,
    )

    if (!dryRun) {
      await getOrCreateInventoryLevel(prisma, tenantId, item.id, warehouseId)
      await prisma.inventoryLevel.update({
        where: {
          inventoryItemId_warehouseId: { inventoryItemId: item.id, warehouseId },
        },
        data: {
          quantityInternal: targetInternal,
          quantityReserved: targetReserved,
          quantityIncoming: targetIncoming,
          quantityFulfillment: targetFulfillment,
        },
      })
      await prisma.inventoryItem.update({
        where: { id: item.id },
        data: {
          quantityInternal: 0,
          quantityReserved: 0,
          quantityIncoming: 0,
          quantityFulfillment: 0,
          warehouseId: null,
        },
      })
    }
    synced += 1
    zeroed += 1
  }

  console.log(
    `Terminé — candidats=${items.length} synced=${synced} zeroed=${zeroed} dryRun=${dryRun}`,
  )
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
