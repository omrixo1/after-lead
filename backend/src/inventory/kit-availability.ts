/**
 * How many complete kits can be built from component free stock:
 * min over components of floor(available ÷ qty).
 *
 * « Available » for kit math = on hand − reserved (per level, then summed).
 * Same helper for Catalogue, Kits tab, Stock, product detail, and POS.
 */

export type KitComponentStock = {
  variantId: string
  qty: number
  available: number
  title?: string | null
  sku?: string | null
}

export type KitAvailability = {
  /** Whole kits that can be assembled now. */
  kitsPossible: number
  /** Component that caps the count (for tooltips). */
  limiting: {
    variantId: string
    title: string
    available: number
    qty: number
  } | null
}

/** Free units on one inventory level: on hand − reserved (≥ 0). */
export function levelAvailableUnits(level: { onHand: number; reserved: number }): number {
  const onHand = Number(level.onHand) || 0
  const reserved = Number(level.reserved) || 0
  return Math.max(0, onHand - reserved)
}

/** Sum free units across levels (same formula everywhere). */
export function sumAvailableUnits(levels: Array<{ onHand: number; reserved: number }>): number {
  return levels.reduce((s, l) => s + levelAvailableUnits(l), 0)
}

export function kitAvailability(components: KitComponentStock[]): KitAvailability {
  if (!components.length) {
    return { kitsPossible: 0, limiting: null }
  }
  let min = Number.POSITIVE_INFINITY
  let limiting: KitAvailability['limiting'] = null
  for (const c of components) {
    const qty = Math.max(1, Math.trunc(c.qty) || 1)
    const avail = Math.max(0, Number.isFinite(c.available) ? c.available : 0)
    const n = Math.floor(avail / qty)
    if (n < min) {
      min = n
      limiting = {
        variantId: c.variantId,
        title: (c.title || c.sku || c.variantId).trim() || c.variantId,
        available: avail,
        qty,
      }
    }
  }
  return {
    kitsPossible: Number.isFinite(min) ? Math.max(0, min) : 0,
    limiting,
  }
}

/**
 * Kits possible for one pack given a free-units map for its components.
 * Shared by PacksService.list and ProductsService catalogue / stock / detail.
 */
export function kitsPossibleForComponents(
  components: Array<{ variantId: string; qty: number; title?: string | null; sku?: string | null }>,
  freeByVariantId: Map<string, number>,
): KitAvailability {
  return kitAvailability(
    components.map((c) => ({
      variantId: c.variantId,
      qty: c.qty,
      available: freeByVariantId.get(c.variantId) ?? 0,
      title: c.title,
      sku: c.sku,
    })),
  )
}
