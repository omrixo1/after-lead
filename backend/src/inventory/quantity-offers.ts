import type { Prisma } from '@prisma/client'

import { MAX_OFFER_QUANTITY, normalizeOfferText, parseQuantity } from './quantity-offer-parse'

/**
 * Quantity offers: "1 pièce / 2 pièces / 3 pièces" are variants of ONE physical item.
 * An offer variant is a bundle (Variant.isBundle) with exactly one component (base × N), flagged
 * Variant.isQuantityOffer so packs / stock lists can tell it apart from commercial packs.
 */

/** Prisma filter: variants that are real stock items (never an offer). */
export const NOT_QUANTITY_OFFER = { isQuantityOffer: false } satisfies Prisma.VariantWhereInput

export { MAX_OFFER_QUANTITY }

/** Offers sellable from the base's available units: floor(base / N), never negative. */
export function offerAvailable(baseAvailable: number, n: number): number {
  if (!Number.isFinite(baseAvailable) || !Number.isFinite(n) || n <= 0) return 0
  return Math.max(0, Math.floor(Math.max(0, baseAvailable) / Math.trunc(n)))
}

/** Quantity encoded in a variant title segment ("2 pièces", "x2", "Pack 3", "lot de 3", "2+1", "حبتين"), or null. */
export function guessOfferQuantity(title: string): number | null {
  const segments = String(title ?? '').split(/\s*[/|]\s*/)
  for (const raw of segments) {
    const q = parseQuantity(raw)
    if (q) return q.n
  }
  return null
}

/** Title without its quantity segment: groups "Rouge / 1 pièce" with "Rouge / 2 pièces". */
function groupKey(title: string): string {
  const kept = String(title ?? '')
    .split(/\s*[/|]\s*/)
    .filter((seg) => guessOfferQuantity(seg) == null)
  return normalizeOfferText(kept.join(' / '))
}

export type OfferProposalItem = {
  variantId: string
  qty: number | null
  /** Base variant id this offer is a multiple of; null for the base itself or when unresolved. */
  baseVariantId: string | null
  role: 'base' | 'offer' | 'unknown'
}

/**
 * Propose base + N per variant from titles. Variants group by their non-quantity options
 * ("Rouge" / "Bleu"); each group's N=1 variant is the base. Nothing is applied: the merchant confirms.
 */
export function proposeQuantityOffers(
  variants: Array<{ id: string; title: string }>,
): { items: OfferProposalItem[]; detected: boolean } {
  const parsed = variants.map((v) => ({ id: v.id, qty: guessOfferQuantity(v.title), key: groupKey(v.title) }))
  const groups = new Map<string, typeof parsed>()
  for (const p of parsed) groups.set(p.key, [...(groups.get(p.key) ?? []), p])

  const items: OfferProposalItem[] = []
  let detected = false
  for (const members of groups.values()) {
    const ones = members.filter((m) => m.qty === 1)
    const multiples = members.filter((m) => m.qty != null && m.qty > 1)
    const base = ones.length === 1 ? ones[0]! : null
    for (const m of members) {
      if (base && m.id === base.id && multiples.length) {
        items.push({ variantId: m.id, qty: 1, baseVariantId: null, role: 'base' })
      } else if (base && m.qty != null && m.qty > 1) {
        detected = true
        items.push({ variantId: m.id, qty: m.qty, baseVariantId: base.id, role: 'offer' })
      } else {
        items.push({ variantId: m.id, qty: m.qty, baseVariantId: null, role: 'unknown' })
      }
    }
  }
  const order = new Map(variants.map((v, i) => [v.id, i]))
  items.sort((a, b) => (order.get(a.variantId) ?? 0) - (order.get(b.variantId) ?? 0))
  return { items, detected }
}

type OfferDb = Pick<Prisma.TransactionClient, 'bundleComponent'>

export type OfferInfo = { baseVariantId: string; qty: number }

/** variantId → { base, N } for the given variants that are quantity offers (others absent). */
export async function loadOfferInfo(db: OfferDb, variantIds: string[]): Promise<Map<string, OfferInfo>> {
  const out = new Map<string, OfferInfo>()
  const ids = [...new Set(variantIds.filter(Boolean))]
  if (!ids.length) return out
  const rows = await db.bundleComponent.findMany({
    where: { bundleVariantId: { in: ids }, bundleVariant: { isQuantityOffer: true } },
    select: { bundleVariantId: true, componentVariantId: true, qty: true },
  })
  for (const r of rows) out.set(r.bundleVariantId, { baseVariantId: r.componentVariantId, qty: r.qty })
  return out
}

/** Offers built on the given base variants (for stock push and availability refresh). */
export async function loadOffersOfBases(
  db: OfferDb,
  baseVariantIds: string[],
): Promise<Array<{ offerVariantId: string; baseVariantId: string; qty: number }>> {
  const ids = [...new Set(baseVariantIds.filter(Boolean))]
  if (!ids.length) return []
  const rows = await db.bundleComponent.findMany({
    where: { componentVariantId: { in: ids }, bundleVariant: { isQuantityOffer: true } },
    select: { bundleVariantId: true, componentVariantId: true, qty: true },
  })
  return rows.map((r) => ({ offerVariantId: r.bundleVariantId, baseVariantId: r.componentVariantId, qty: r.qty }))
}
