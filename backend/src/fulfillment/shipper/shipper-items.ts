/**
 * Delivery only: the parcel Shipper receives lists the order's REAL products (each created by hand on Shipper and
 * linked to an After Lead variant), not one generic parcel. Pure planning, no database: the caller loads the order,
 * the variants and the links.
 */

export type ShipperOrderLine = {
  variantId?: string | null
  title?: string | null
  quantity?: number | null
  unitPrice?: number | null
  lineType?: string | null
  requiresShipping?: boolean | null
}

export type ShipperVariantInfo = {
  id: string
  sku: string | null
  title: string
  productTitle: string
  price: number
  requiresShipping: boolean
  isBundle: boolean
  /** Bundle / pack / quantity offer: the physical variants it is made of (qty per bundle unit). */
  components: Array<{ variantId: string; qty: number }>
}

export type ShipperItem = { id: string; quantity: number; total_price: number }

export type ShipperItemProblem = {
  variantId: string | null
  /** « Product — Variant », the name the packer knows. */
  label: string
  /** unlinked: not linked to a Shipper product · sku_missing: the variant has no SKU to link by. */
  reason: 'unlinked' | 'sku_missing'
}

export type ShipperItemsPlan = {
  items: ShipperItem[]
  problems: ShipperItemProblem[]
  /** Lines that are never shipped (gift card, digital): ignored, not a problem. */
  nonPhysical: number
}

const round3 = (n: number) => Math.round(n * 1000) / 1000

/** « Product — Variant »; just the product when the variant carries the same name (default variant). */
export function variantLabel(v: { productTitle: string; title: string }): string {
  const product = v.productTitle.trim()
  const variant = v.title.trim()
  if (!variant || variant.toLowerCase() === product.toLowerCase()) return product || variant || '—'
  return product ? `${product} — ${variant}` : variant
}

type Entry = { variantId: string; qty: number; value: number }

/**
 * Items for a delivery-only parcel.
 * - one entry per physical product: a pack / quantity offer is split into its components (each its own line, the
 *   line value shared by list price);
 * - `total` = what the customer pays for the products (order total minus the shipping fee): the order-level discount
 *   is spread over the lines by value, so the items add up to it exactly (the remainder lands on the biggest line);
 * - the same Shipper product on several lines becomes one line (2 units of an item = one line, quantity 2).
 */
export function planShipperItems(args: {
  lines: ShipperOrderLine[]
  variants: ReadonlyMap<string, ShipperVariantInfo>
  /** After Lead variant id → Shipper item id. */
  links: ReadonlyMap<string, string>
  /** Amount the items must add up to (order total − shipping fee). */
  total: number
}): ShipperItemsPlan {
  const problems: ShipperItemProblem[] = []
  const seenProblem = new Set<string>()
  let nonPhysical = 0
  const addProblem = (p: ShipperItemProblem) => {
    const key = `${p.variantId ?? ''}|${p.label}|${p.reason}`
    if (seenProblem.has(key)) return
    seenProblem.add(key)
    problems.push(p)
  }

  const entries: Entry[] = []
  for (const line of args.lines) {
    if (line.lineType === 'CUSTOM') continue
    if (line.requiresShipping === false) {
      nonPhysical += 1
      continue
    }
    const qty = Math.max(0, Math.trunc(Number(line.quantity ?? 1)))
    if (!qty) continue
    const lineValue = qty * Number(line.unitPrice ?? 0)
    const variantId = typeof line.variantId === 'string' && line.variantId ? line.variantId : null
    const variant = variantId ? args.variants.get(variantId) : undefined
    if (!variantId || !variant) {
      addProblem({ variantId, label: (line.title ?? '').trim() || '—', reason: 'unlinked' })
      continue
    }
    if (!variant.requiresShipping) {
      nonPhysical += 1
      continue
    }
    if (!variant.isBundle) {
      entries.push({ variantId, qty, value: lineValue })
      continue
    }
    if (!variant.components.length) {
      addProblem({ variantId, label: variantLabel(variant), reason: 'unlinked' })
      continue
    }
    // Share the line value between the components by list price × quantity (by quantity when they are all free).
    const parts = variant.components.map((c) => ({
      variantId: c.variantId,
      qty: c.qty * qty,
      weight: (args.variants.get(c.variantId)?.price ?? 0) * c.qty * qty,
    }))
    const weightSum = parts.reduce((s, p) => s + p.weight, 0)
    const qtySum = parts.reduce((s, p) => s + p.qty, 0)
    for (const p of parts) {
      const share = weightSum > 0 ? p.weight / weightSum : qtySum > 0 ? p.qty / qtySum : 0
      entries.push({ variantId: p.variantId, qty: p.qty, value: lineValue * share })
    }
  }

  // Link every entry to its Shipper item; merge entries that land on the same item.
  const merged = new Map<string, { id: string; quantity: number; value: number }>()
  for (const e of entries) {
    const itemId = args.links.get(e.variantId)
    if (!itemId) {
      const info = args.variants.get(e.variantId)
      addProblem({
        variantId: e.variantId,
        label: info ? variantLabel(info) : '—',
        reason: info && !(info.sku ?? '').trim() ? 'sku_missing' : 'unlinked',
      })
      continue
    }
    const cur = merged.get(itemId)
    if (cur) {
      cur.quantity += e.qty
      cur.value += e.value
    } else {
      merged.set(itemId, { id: itemId, quantity: e.qty, value: e.value })
    }
  }

  const rows = [...merged.values()]
  const target = Math.max(0, round3(args.total))
  const valueSum = rows.reduce((s, r) => s + r.value, 0)
  const qtySum = rows.reduce((s, r) => s + r.quantity, 0)
  const items: ShipperItem[] = rows.map((r) => ({
    id: r.id,
    quantity: r.quantity,
    total_price: round3(
      valueSum > 0 ? (r.value / valueSum) * target : qtySum > 0 ? (r.quantity / qtySum) * target : 0,
    ),
  }))
  // Rounding remainder on the biggest line, so the parcel adds up to the amount to collect.
  if (items.length) {
    const remainder = round3(target - items.reduce((s, i) => s + i.total_price, 0))
    if (remainder !== 0) {
      const biggest = items.reduce((a, b) => (b.total_price > a.total_price ? b : a))
      biggest.total_price = round3(biggest.total_price + remainder)
    }
  }
  return { items, problems, nonPhysical }
}
