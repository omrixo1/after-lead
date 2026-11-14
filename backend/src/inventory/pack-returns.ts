/**
 * Expand a pack return into component putaway lines.
 * `mode: 'whole'` returns all components × order line qty;
 * `mode: 'partial'` uses the selected component qtys as absolute units to restock.
 */
export function expandPackReturn(args: {
  orderLineQty: number
  components: Array<{ variantId: string; qty: number; title?: string }>
  mode: 'whole' | 'partial'
  selected?: Array<{ variantId: string; qty: number }>
}): Array<{ variantId: string; qty: number; title?: string }> {
  if (args.mode === 'whole') {
    return args.components.map((c) => ({
      variantId: c.variantId,
      qty: c.qty * Math.max(1, Math.trunc(args.orderLineQty)),
      title: c.title,
    }))
  }
  const allowed = new Map(args.components.map((c) => [c.variantId, c]))
  const out: Array<{ variantId: string; qty: number; title?: string }> = []
  for (const s of args.selected ?? []) {
    const max = allowed.get(s.variantId)
    if (!max) continue
    const qty = Math.min(Math.max(0, Math.trunc(s.qty)), max.qty * Math.max(1, Math.trunc(args.orderLineQty)))
    if (qty <= 0) continue
    out.push({ variantId: s.variantId, qty, title: max.title })
  }
  return out
}
