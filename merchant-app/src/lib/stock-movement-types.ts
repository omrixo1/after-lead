import type { MessageKey } from '@/lib/i18n'
import type { MovementDisplayKind } from '@/lib/inventory-api'

/** Mirrors Prisma `InventoryMovementType`. */
export const STOCK_MOVEMENT_TYPES = [
  'RECEIVE',
  'ADJUST',
  'RESERVE',
  'RELEASE',
  'SHIP',
  'RETURN_IN',
  'DAMAGED',
  'TRANSFER',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'MOVE',
  'PUTAWAY',
  'PICK',
  'INTERNAL_RELEASE',
  'INTERNAL_RETURN',
] as const

export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number]

const KNOWN = new Set<string>(STOCK_MOVEMENT_TYPES)

export function movementTypeLabel(
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
  type: string,
): string {
  return KNOWN.has(type) ? t(`stock.movementType.${type as StockMovementType}`) : type
}

/** Filter / badge kinds for Stock › Mouvements (Shopify-style history). */
export const MOVEMENT_DISPLAY_KINDS = [
  'RECEIVE_SUPPLIER',
  'SHIP_SALE',
  'INTERNAL_RELEASE',
  'RETURN_CUSTOMER',
  'INTERNAL_RETURN',
  'HANDOUT_OUT',
  'HANDOUT_RETURN',
  'PREPACK',
  'ADJUST',
  'DAMAGE_LOSS',
  'INTERNAL_TRANSFER',
  'ORDER_RESERVATION',
  'ORDER_RELEASE',
] as const satisfies readonly MovementDisplayKind[]

export type MovementDisplayKindFilter = (typeof MOVEMENT_DISPLAY_KINDS)[number]

export function movementDisplayKindLabel(
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
  kind: string,
): string {
  const key = `stock.movementKind.${kind}` as MessageKey
  try {
    return t(key)
  } catch {
    return kind
  }
}
