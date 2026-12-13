/**
 * How many complete kits can be built from component free stock:
 * min over components of floor(available ÷ qty).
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
