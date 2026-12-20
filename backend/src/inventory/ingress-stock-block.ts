import { OrderStatus } from '@prisma/client'

/** Tenant setting key, stored on TenantInventorySettings.stockRules (default OFF). */
export const BLOCK_ORDERS_WITHOUT_STOCK_BEFORE_CONFIRM = 'blockOrdersWithoutStockBeforeConfirm'

export function readBlockOrdersWithoutStockBeforeConfirm(stockRules: unknown): boolean {
  if (!stockRules || typeof stockRules !== 'object' || Array.isArray(stockRules)) return false
  return (stockRules as Record<string, unknown>)[BLOCK_ORDERS_WITHOUT_STOCK_BEFORE_CONFIRM] === true
}

export function writeBlockOrdersWithoutStockBeforeConfirm(
  stockRules: unknown,
  enabled: boolean,
): Record<string, unknown> {
  const base =
    stockRules && typeof stockRules === 'object' && !Array.isArray(stockRules)
      ? { ...(stockRules as Record<string, unknown>) }
      : {}
  base[BLOCK_ORDERS_WITHOUT_STOCK_BEFORE_CONFIRM] = enabled
  return base
}

/** New Shopify / manual orders: En attente unless the tenant blocks out-of-stock before confirmation. */
export function ingressStatusForStock(args: {
  stockOk: boolean
  blockBeforeConfirm: boolean
}): OrderStatus {
  if (args.blockBeforeConfirm && !args.stockOk) return OrderStatus.AWAITING_STOCK
  return OrderStatus.PENDING
}

/**
 * Status for an order still in the open confirmation window (PENDING / unconfirmed AWAITING_STOCK).
 * Confirmed Attente stock stays there until stock is reserved.
 */
export function nextOpenIngressStatus(args: {
  current: OrderStatus
  confirmedAt: Date | null | undefined
  stockOk: boolean
  blockBeforeConfirm: boolean
}): OrderStatus {
  if (args.current !== OrderStatus.PENDING && args.current !== OrderStatus.AWAITING_STOCK) {
    return args.current
  }
  if (args.confirmedAt && args.current === OrderStatus.AWAITING_STOCK) {
    return OrderStatus.AWAITING_STOCK
  }
  return ingressStatusForStock(args)
}
