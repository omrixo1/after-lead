export type PrepackLine = { variantId: string; qty: number }

/** Merges duplicate variants, drops empty lines, sorts by variant id. */
export function normalizePrepackLines(lines: PrepackLine[]): PrepackLine[] {
  const merged = new Map<string, number>()
  for (const l of lines) {
    const qty = Math.trunc(Number(l.qty))
    if (!l.variantId || !Number.isFinite(qty) || qty <= 0) continue
    merged.set(l.variantId, (merged.get(l.variantId) ?? 0) + qty)
  }
  return [...merged]
    .map(([variantId, qty]) => ({ variantId, qty }))
    .sort((a, b) => (a.variantId < b.variantId ? -1 : a.variantId > b.variantId ? 1 : 0))
}

/** Template identity: `variantId:qty` sorted, joined by `|`. Same contents ⇒ same signature. */
export function prepackSignature(lines: PrepackLine[]): string {
  return normalizePrepackLines(lines)
    .map((l) => `${l.variantId}:${l.qty}`)
    .join('|')
}

/**
 * Signature of an order's physical demand (the same lines the pick task uses).
 * null when a line has no product mapping: the parcel would not cover the whole order.
 */
export function orderPrepackSignature(
  lines: unknown,
  /** Quantity offers: a line of "2 pièces" ×1 counts as 2 units of its base item. */
  offers?: ReadonlyMap<string, { baseVariantId: string; qty: number }>,
): string | null {
  if (!Array.isArray(lines) || lines.length === 0) return null
  const out: PrepackLine[] = []
  for (const raw of lines) {
    const l = raw as { variantId?: string | null; quantity?: number | null }
    const qty = Number(l?.quantity ?? 0)
    if (!Number.isFinite(qty) || qty <= 0) continue
    if (!l.variantId) return null
    const offer = offers?.get(l.variantId)
    out.push(offer ? { variantId: offer.baseVariantId, qty: qty * offer.qty } : { variantId: l.variantId, qty })
  }
  if (!out.length) return null
  return prepackSignature(out)
}

export function formatTemplateCode(n: number): string {
  return `PK-${String(n).padStart(6, '0')}`
}

const TEMPLATE_CODE_RE = /^PK-\d{6,}$/

export function looksLikeTemplateCode(raw: string): boolean {
  return TEMPLATE_CODE_RE.test(raw.trim().toUpperCase())
}
