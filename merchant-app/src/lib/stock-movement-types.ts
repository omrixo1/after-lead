import type { MessageKey } from '@/lib/i18n'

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
] as const

export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number]

const KNOWN = new Set<string>(STOCK_MOVEMENT_TYPES)

export function movementTypeLabel(
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
  type: string,
): string {
  return KNOWN.has(type) ? t(`stock.movementType.${type as StockMovementType}`) : type
}
