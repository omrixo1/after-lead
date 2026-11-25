import { MAX_OFFER_QUANTITY, normalizeOfferText, parseQuantity } from './quantity-offer-parse'

/**
 * Candidate quantity offers, found with two DETERMINISTIC rules (no scoring):
 *  1. Same SKU in one product → same physical item; N comes from the variant name ("2 pièces", "x2", "2+1" = 3,
 *     "حبتين"…) or, when the name has no number, from the price ratio rounded (inside 0.6N–1.05N, else "à vérifier").
 *  2. SKU suffix "-x2", "-X3", "_x2" → base = the SKU without the suffix (same or another product), N = the suffix.
 * Nothing here converts anything: the merchant reviews and confirms (see QuantityOfferCandidatesService).
 *
 * Duplicate SKUs that are NOT a consistent quantity offer (same SKU across different products, or inside one
 * product with no quantity / price not ≈ N × base / a different option such as size or colour) are never merged
 * and never proposed: they are reported as SKU conflicts (see `analyseSkuDuplicates`).
 */

export const PRICE_RATIO_MIN = 0.6
export const PRICE_RATIO_MAX = 1.05

export type CandidateVariant = {
  id: string
  productId: string
  productTitle: string
  title: string
  sku: string | null
  price: number | null
}

/** sku-suffix: "-x2" SKU rule · sku-name: same SKU, N read from the name · sku-price: same SKU, N from the price ratio. */
export type CandidateSource = 'sku-suffix' | 'sku-name' | 'sku-price'
/** ready: nothing to doubt · review: "à vérifier" (price outside 0.6N–1.05N, guessed or ambiguous base). */
export type CandidateStatus = 'ready' | 'review'
export type CandidateReason = 'price-off' | 'base-guess' | 'base-ambiguous'

export type CandidateItem = {
  variantId: string
  baseVariantId: string
  n: number
  source: CandidateSource
  status: CandidateStatus
  reason: CandidateReason | null
  /** variantPrice / basePrice when both are known. */
  ratio: number | null
}

export type CandidateProduct = {
  productId: string
  productTitle: string
  items: CandidateItem[]
}

/** Case/space-insensitive SKU key (null for an empty SKU). */
export function normalizeSku(sku: string | null | undefined): string | null {
  const key = (sku ?? '').trim().toLowerCase()
  return key || null
}

/** "ABC-x2", "ABC-X3", "ABC_x2" → { base: "ABC", n }. N must be 2..50. */
export function parseSkuSuffix(sku: string | null | undefined): { base: string; n: number } | null {
  const m = /^(.*[^\s\-_])\s*[-_]\s*[xX](\d{1,2})$/.exec((sku ?? '').trim())
  if (!m) return null
  const n = Number(m[2])
  if (!Number.isInteger(n) || n < 2 || n > MAX_OFFER_QUANTITY) return null
  return { base: m[1]!.trim(), n }
}

/** Quantity written in a variant name ("2 pièces", "x2", "pack de 3", "2+1", "حبتين"…); also reads "Rouge / 2 pièces". */
export function quantityFromName(title: string | null | undefined): number | null {
  const raw = (title ?? '').trim()
  if (!raw) return null
  const whole = parseQuantity(raw)
  if (whole?.n) return whole.n
  for (const segment of raw.split(/[/|]/)) {
    const hit = parseQuantity(segment.trim())
    if (hit?.n) return hit.n
  }
  return null
}

/**
 * What is left of a variant name once its quantity is removed ("Rouge / 2 pièces" → "rouge", "2 pièces" → "").
 * Two variants of one SKU can only be the same item sold ×N when this is identical (same colour, same size…).
 * Wording that only says « offer » (offre, promo, pack, lot…) is not an option.
 */
const OFFER_WORDS = new Set(['offre', 'offres', 'offer', 'promo', 'promotion', 'pack', 'lot', 'bundle', 'duo', 'trio', 'deal'])

export function optionSignature(title: string | null | undefined): string {
  const parts: string[] = []
  for (const segment of String(title ?? '').split(/[/|]/)) {
    const raw = segment.trim()
    if (!raw) continue
    const text = parseQuantity(raw)?.rest ?? normalizeOfferText(raw)
    const clean = text
      .split(/\s+/)
      .filter((w) => !OFFER_WORDS.has(w))
      .join(' ')
      .replace(/^[\s\-:+]+|[\s\-:+]+$/g, '')
    if (!clean || clean === 'default title' || clean === 'default' || clean === 'defaut') continue
    parts.push(clean)
  }
  return parts.sort().join('|')
}

export function priceRatioOk(ratio: number | null, n: number): boolean {
  if (ratio == null || n < 2) return false
  return ratio >= PRICE_RATIO_MIN * n && ratio <= PRICE_RATIO_MAX * n
}

/** No number in the name: N = price ratio rounded (≥ 2); `ok` when the ratio is inside 0.6N–1.05N. */
export function quantityFromPrice(price: number | null, basePrice: number | null): { n: number; ratio: number; ok: boolean } | null {
  if (price == null || basePrice == null || price <= 0 || basePrice <= 0) return null
  const ratio = Math.round((price / basePrice) * 1000) / 1000
  const n = Math.round(ratio)
  if (n < 2 || n > MAX_OFFER_QUANTITY) return null
  return { n, ratio, ok: priceRatioOk(ratio, n) }
}

function priceOf(v: CandidateVariant): number | null {
  return v.price != null && Number.isFinite(v.price) && v.price > 0 ? v.price : null
}

function ratioOf(price: number | null, basePrice: number | null): number | null {
  if (price == null || basePrice == null) return null
  return Math.round((price / basePrice) * 1000) / 1000
}

/** Rule 1 on ONE group of variants sharing a SKU (same product). */
export function detectSameSkuGroup(group: CandidateVariant[]): CandidateItem[] {
  if (group.length < 2) return []
  const parsed = group.map((v) => ({ v, n: quantityFromName(v.title), price: priceOf(v) }))
  const ones = parsed.filter((p) => p.n === 1)
  if (ones.length > 1) return [] // two "1 pièce": nothing deterministic

  const cheapest = <T extends { price: number | null }>(rows: T[]) =>
    [...rows].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity))[0]!

  let base = ones[0]
  let baseN = 1
  let baseGuess = false
  if (!base) {
    const plain = parsed.filter((p) => p.n == null)
    if (plain.length) {
      base = cheapest(plain)
    } else {
      // Every variant states a quantity but none is "1": the smallest one is a guess, never "ready".
      base = [...parsed].sort((a, b) => (a.n as number) - (b.n as number) || (a.price ?? Infinity) - (b.price ?? Infinity))[0]
      baseN = base!.n as number
      baseGuess = true
    }
  }
  if (!base) return []

  const items: CandidateItem[] = []
  for (const p of parsed) {
    if (p === base) continue
    const ratio = ratioOf(p.price, base.price)
    if (p.n != null) {
      const n = p.n / baseN
      if (!Number.isInteger(n) || n < 2 || n > MAX_OFFER_QUANTITY) continue
      // Same SKU but another colour / size: not the same item sold in a bigger quantity.
      if (optionSignature(p.v.title) !== optionSignature(base.v.title)) continue
      items.push({
        variantId: p.v.id,
        baseVariantId: base.v.id,
        n,
        source: 'sku-name',
        status: baseGuess ? 'review' : 'ready',
        reason: baseGuess ? 'base-guess' : null,
        ratio,
      })
      continue
    }
    const fallback = quantityFromPrice(p.price, base.price)
    // No quantity in the name: the price must be ≈ N × base (0.6N–1.05N) and nothing else may differ
    // (a "Taille L" priced 2× "Taille S" is a different article, not a 2-pack).
    if (!fallback || !fallback.ok) continue
    if (optionSignature(p.v.title) !== optionSignature(base.v.title)) continue
    items.push({
      variantId: p.v.id,
      baseVariantId: base.v.id,
      n: fallback.n,
      source: 'sku-price',
      status: baseGuess ? 'review' : 'ready',
      reason: baseGuess ? 'base-guess' : null,
      ratio: fallback.ratio,
    })
  }
  return items
}

export type SkuConflictKind = 'cross-product' | 'inconsistent'

export type SkuConflictGroup = {
  /** Normalized SKU (lower-case, trimmed). */
  key: string
  kind: SkuConflictKind
  variantIds: string[]
}

export type SkuAnalysis = {
  products: CandidateProduct[]
  conflicts: SkuConflictGroup[]
}

/**
 * Candidates + SKU conflicts over a tenant's stockable variants (no packs, no variants that already are offers).
 * Rule 2 (SKU suffix) wins over rule 1 for the variant it matches.
 *
 * A group of variants sharing one SKU is either:
 *  - a consistent quantity offer inside ONE product (name "2 pièces"/"x2" or price ≈ N × base, same colour/size)
 *    → candidate, nothing else;
 *  - anything else (several products, no quantity, price off, other option, quantity offer the merchant ignored)
 *    → SKU conflict: no candidate, no merge, each variant keeps its own stock.
 */
export function analyseSkuDuplicates(variants: CandidateVariant[], opts: { ignored?: ReadonlySet<string> } = {}): SkuAnalysis {
  const byId = new Map(variants.map((v) => [v.id, v]))
  const bySku = new Map<string, CandidateVariant[]>()
  for (const v of variants) {
    const key = normalizeSku(v.sku)
    if (key) bySku.set(key, [...(bySku.get(key) ?? []), v])
  }

  const items: Array<CandidateItem & { productId: string }> = []
  const conflicts: SkuConflictGroup[] = []
  const asOffer = new Set<string>()

  // Rule 2 — SKU suffix.
  for (const v of variants) {
    const suffix = parseSkuSuffix(v.sku)
    if (!suffix) continue
    const key = normalizeSku(suffix.base)
    const bases = (key ? bySku.get(key) : null)?.filter((b) => b.id !== v.id && !parseSkuSuffix(b.sku)) ?? []
    if (!bases.length) continue
    let base = bases[0]!
    let reason: CandidateReason | null = null
    if (bases.length > 1) {
      const sameProduct = bases.filter((b) => b.productId === v.productId)
      base =
        sameProduct.length === 1
          ? sameProduct[0]!
          : [...bases].sort((a, b) => (priceOf(a) ?? Infinity) - (priceOf(b) ?? Infinity))[0]!
      reason = sameProduct.length === 1 ? null : 'base-ambiguous'
    }
    items.push({
      productId: v.productId,
      variantId: v.id,
      baseVariantId: base.id,
      n: suffix.n,
      source: 'sku-suffix',
      status: reason ? 'review' : 'ready',
      reason,
      ratio: ratioOf(priceOf(v), priceOf(base)),
    })
    asOffer.add(v.id)
  }

  // Rule 1 — same SKU: one product + consistent quantity = candidate, everything else = conflict.
  const groups = new Map<string, CandidateVariant[]>()
  for (const v of variants) {
    const key = normalizeSku(v.sku)
    if (!key || asOffer.has(v.id)) continue
    groups.set(key, [...(groups.get(key) ?? []), v])
  }
  for (const [key, group] of groups) {
    if (group.length < 2) continue
    if (new Set(group.map((v) => v.productId)).size > 1) {
      conflicts.push({ key, kind: 'cross-product', variantIds: group.map((v) => v.id) })
      continue
    }
    const found = detectSameSkuGroup(group)
    const explained =
      found.length === group.length - 1 && found.every((i) => !opts.ignored?.has(i.variantId))
    if (!explained) {
      conflicts.push({ key, kind: 'inconsistent', variantIds: group.map((v) => v.id) })
      continue
    }
    for (const item of found) items.push({ ...item, productId: byId.get(item.variantId)!.productId })
  }

  // A variant used as a base cannot itself become an offer (no chains).
  const offerIds = new Set(items.map((i) => i.variantId))
  const usable = items.filter((i) => !offerIds.has(i.baseVariantId))

  const products = new Map<string, CandidateProduct>()
  for (const { productId, ...item } of usable) {
    const offer = byId.get(item.variantId)!
    const row = products.get(productId) ?? { productId, productTitle: offer.productTitle, items: [] }
    row.items.push(item)
    products.set(productId, row)
  }
  return {
    products: [...products.values()].sort((a, b) => a.productTitle.localeCompare(b.productTitle)),
    conflicts: conflicts.sort((a, b) => a.key.localeCompare(b.key)),
  }
}

/** Candidate products only (see analyseSkuDuplicates for the conflicts). */
export function detectOfferCandidates(variants: CandidateVariant[]): CandidateProduct[] {
  return analyseSkuDuplicates(variants).products
}
