import type { Prisma } from '@prisma/client'

/**
 * Quantity offers: "1 pièce / 2 pièces / 3 pièces" are variants of ONE physical item.
 * An offer variant is a bundle (Variant.isBundle) with exactly one component (base × N), flagged
 * Variant.isQuantityOffer so packs / stock lists can tell it apart from commercial packs.
 */

/** Prisma filter: variants that are real stock items (never an offer). */
export const NOT_QUANTITY_OFFER = { isQuantityOffer: false } satisfies Prisma.VariantWhereInput

export const MAX_OFFER_QUANTITY = 50

/** Offers sellable from the base's available units: floor(base / N), never negative. */
export function offerAvailable(baseAvailable: number, n: number): number {
  if (!Number.isFinite(baseAvailable) || !Number.isFinite(n) || n <= 0) return 0
  return Math.max(0, Math.floor(Math.max(0, baseAvailable) / Math.trunc(n)))
}

const WORD_NUMBERS: Record<string, number> = {
  un: 1, une: 1, one: 1, deux: 2, two: 2, trois: 3, three: 3, quatre: 4, four: 4, cinq: 5, five: 5,
  six: 6, sept: 7, seven: 7, huit: 8, eight: 8, neuf: 9, nine: 9, dix: 10, ten: 10,
}

function fold(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/×/g, 'x')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .trim()
}

function toNumber(token: string): number | null {
  if (/^\d+$/.test(token)) return Number(token)
  return WORD_NUMBERS[token] ?? null
}

const NUM = '(\\d{1,3}|un|une|one|deux|two|trois|three|quatre|four|cinq|five|six|sept|seven|huit|eight|neuf|nine|dix|ten)'
const UNIT = '(?:pieces?|pcs?|unites?|units?|items?|articles?|bouteilles?|flacons?|boites?|sachets?|packs?|paires?|pairs?|قطع[ةه]?|حبات?)'

/** A title that is only a number ("2"); capped so shoe sizes (38, 40…) are never read as quantities. */
const BARE = new RegExp(`^${NUM}$`)
const BARE_MAX = 12

/** Ordered: explicit multipliers first, bare number last. */
const PATTERNS: RegExp[] = [
  new RegExp(`(?:^|[^a-z0-9])x\\s*${NUM}(?![a-z0-9])`), // x2, x 2
  new RegExp(`(?:^|[^a-z0-9])${NUM}\\s*x(?![a-z0-9])`), // 2x, 2 x
  new RegExp(`(?:lot|pack|bundle|set|kit|offre|offer|buy|achetez|pack de|lot de)\\s*(?:de|of|:)?\\s*${NUM}(?![a-z0-9])`),
  new RegExp(`(?:^|[^a-z0-9])${NUM}\\s*${UNIT}(?![a-z0-9])`),
  BARE,
]

/** Quantity encoded in a variant title segment ("2 pièces", "x2", "Pack 3", "lot de 3"), or null. */
export function guessOfferQuantity(title: string): number | null {
  const segments = String(title ?? '').split(/\s*[/|]\s*/)
  for (const raw of segments) {
    const seg = fold(raw)
    if (!seg) continue
    for (const re of PATTERNS) {
      const m = seg.match(re)
      if (!m) continue
      const n = toNumber(m[1]!)
      if (n == null || n < 1 || n > MAX_OFFER_QUANTITY) continue
      if (re === BARE && n > BARE_MAX) continue
      return n
    }
  }
  return null
}

/** Title without its quantity segment: groups "Rouge / 1 pièce" with "Rouge / 2 pièces". */
function groupKey(title: string): string {
  const kept = String(title ?? '')
    .split(/\s*[/|]\s*/)
    .filter((seg) => guessOfferQuantity(seg) == null)
  return fold(kept.join(' / '))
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
