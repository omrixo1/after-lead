/**
 * Units-per-item multiplier of a channel variant (ProductMapping.unitsPerItem).
 *
 * A Shopify variant "2 pièces" that shares its SKU with "1 pièce" maps to the SAME ERP variant: one sold item is
 * 2 physical units. The order line is therefore stored in physical units — quantity × N, unit price ÷ N (the line
 * total is unchanged) — so reservation, packing, the shipping debit and returns, which all read `Order.lines`,
 * handle the right number of units without knowing about the multiplier.
 */

const MAX_UNITS_PER_ITEM = 50

export type UnitsLineFields = {
  quantity?: unknown
  unitPrice?: unknown
  unitsPerItem?: unknown
}

export function normalizeUnitsPerItem(value: unknown): number {
  const n = Math.trunc(Number(value))
  return Number.isFinite(n) && n >= 1 && n <= MAX_UNITS_PER_ITEM ? n : 1
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000
}

/** Line expressed in physical units. Idempotent: a line already carrying `unitsPerItem` is returned untouched. */
export function applyUnitsPerItem<T extends Record<string, unknown>>(line: T, unitsPerItem: number): T {
  const n = normalizeUnitsPerItem(unitsPerItem)
  if (n <= 1 || line.unitsPerItem != null) return line
  const quantity = Math.trunc(Number(line.quantity))
  if (!Number.isFinite(quantity) || quantity < 1) return line
  const unitPrice = Number(line.unitPrice)
  return {
    ...line,
    quantity: quantity * n,
    ...(Number.isFinite(unitPrice) ? { unitPrice: round3(unitPrice / n) } : {}),
    unitsPerItem: n,
    channelQuantity: quantity,
  }
}

/** Channel stock for a mapping: whole items of N units that can still be sold (N = 1: the figure is unchanged). */
export function channelAvailable(availableUnits: number, unitsPerItem: number): number {
  const n = normalizeUnitsPerItem(unitsPerItem)
  if (n <= 1) return availableUnits
  return Math.floor(Math.max(0, availableUnits) / n)
}
