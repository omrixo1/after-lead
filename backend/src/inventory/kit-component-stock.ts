import type { PrismaClient } from '@prisma/client'

import { NOT_HELD_LEVEL } from './stock-position'
import { sumAvailableUnits } from './kit-availability'

/**
 * Available units per component variant: Σ max(0, onHand − reserved) on non-held levels.
 * Optional warehouseId scopes to one warehouse; otherwise all non-archived warehouses of the tenant.
 */
export async function loadComponentAvailableMap(
  prisma: PrismaClient,
  args: { tenantId: string; variantIds: string[]; warehouseId?: string | null },
): Promise<Map<string, number>> {
  const free = new Map<string, number>()
  const ids = [...new Set(args.variantIds.filter(Boolean))]
  for (const id of ids) free.set(id, 0)
  if (!ids.length) return free

  const levels = await prisma.inventoryLevel.findMany({
    where: {
      variantId: { in: ids },
      warehouse: { tenantId: args.tenantId, archivedAt: null },
      ...(args.warehouseId ? { warehouseId: args.warehouseId } : {}),
      ...NOT_HELD_LEVEL,
    },
    select: { variantId: true, onHand: true, reserved: true },
  })

  const byVariant = new Map<string, typeof levels>()
  for (const l of levels) {
    const list = byVariant.get(l.variantId) ?? []
    list.push(l)
    byVariant.set(l.variantId, list)
  }
  for (const [variantId, vLevels] of byVariant) {
    free.set(variantId, sumAvailableUnits(vLevels))
  }
  return free
}
