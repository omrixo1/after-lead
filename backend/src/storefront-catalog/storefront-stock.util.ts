import {
  aggregateInventoryLevels,
  levelAvailable,
  type InventoryLevelQuantities,
} from '../inventory/inventory-level.helper'

export type StorefrontStockSnapshot = {
  stockQty: number
  inStock: boolean
}

/** Agrège les niveaux entrepôt — lecture seule, jamais d’écriture inventaire. */
export function stockSnapshotFromLevels(
  levels: InventoryLevelQuantities[],
): StorefrontStockSnapshot {
  const agg = aggregateInventoryLevels(levels)
  const stockQty = levelAvailable(agg)
  return { stockQty, inStock: stockQty > 0 }
}
