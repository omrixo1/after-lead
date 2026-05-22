import type { ShopifyOrder } from '@/lib/shopify-api'

/** Entrepôt de préparation lié à la commande universelle (ERP). */
export function formatOrderPreparationWarehouse(order: ShopifyOrder): string {
  const name = order.warehouseName?.trim()
  if (name) {
    return order.warehouseUnresolvedSplit ? `${name} (lignes multi-entrepôts)` : name
  }
  const id = order.warehouseId?.trim()
  return id || '—'
}
