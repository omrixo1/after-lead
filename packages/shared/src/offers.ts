/**
 * Quantity offers (EasySell-style): « 1 / 2 / 3 units » at a fixed price.
 *
 * An offer of a product = a pack format (units N) + either a fixed price for the N units or a discount %.
 * Confirmation agents pick an offer instead of typing a quantity. Everything price-related is computed here so the
 * server (source of truth) and the app (preview) agree to the millime.
 */

export type OfferSpec = {
  units: number
  /** Fixed price for the N units (wins over the %), or null. */
  price: number | null
  /** Discount % on N × unit price, or null (= no discount). */
  discountPct: number | null
}

export type ComputedOffer = {
  units: number
  /** N × unit price, before discount. */
  gross: number
  /** Amount knocked off the gross (≥ 0). */
  discountAmount: number
  /** What the customer pays for the N units. */
  price: number
  /** Exact % to store on the order line so that gross × % = discountAmount (to the millime). */
  discountPct: number
  /** true when the offer is a fixed price rather than a %. */
  fixed: boolean
}

/**
 * No built-in discounts: a workspace has no offers until the merchant configures them (per product, or as an explicit
 * workspace default). Kept as an (empty) export so existing imports keep working.
 */
export const BUILTIN_OFFER_DISCOUNTS: Readonly<Record<number, number>> = {}

/** Sizes offered when a product has no offer configured: just « Unité » (×1). */
export const DEFAULT_OFFER_UNITS: readonly number[] = [1]

/** Permission that keeps the free quantity −/+ (default: owner / admin only). */
export const EDIT_QUANTITY_PERMISSION = 'confirmation.edit_quantity'

const round3 = (n: number) => Math.round(n * 1000) / 1000

/** Half-up to the centime, on millime integers (22.455 → 22.46). */
function roundDiscountMillimes(millimes: number): number {
  return Math.round(millimes / 10 + 1e-9) * 10
}

export function computeOffer(unitPrice: number, spec: OfferSpec): ComputedOffer {
  const units = Math.max(1, Math.floor(spec.units))
  const unit = Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice : 0
  const grossMillimes = Math.round(units * unit * 1000)
  let discountMillimes = 0
  const fixed = spec.price != null && Number.isFinite(spec.price) && spec.price >= 0
  if (fixed) {
    discountMillimes = Math.max(0, grossMillimes - Math.round(Number(spec.price) * 1000))
  } else if (spec.discountPct != null && Number.isFinite(spec.discountPct) && spec.discountPct > 0) {
    const pct = Math.min(100, spec.discountPct)
    discountMillimes = Math.min(grossMillimes, roundDiscountMillimes((grossMillimes * pct) / 100))
  }
  const gross = grossMillimes / 1000
  const discountAmount = discountMillimes / 1000
  return {
    units,
    gross,
    discountAmount,
    price: round3(gross - discountAmount),
    discountPct: grossMillimes > 0 ? (discountMillimes / grossMillimes) * 100 : 0,
    fixed,
  }
}

export type OfferLineKind =
  /** The line is exactly one of the product's offers: switchable. */
  | 'OFFER'
  /** The shop priced it (discount that matches no offer): locked, removable only, never recomputed. */
  | 'SHOP'
  /** No discount and no matching offer (plain quantity at full price). */
  | 'PLAIN'

export type OfferLineInput = { quantity: number; unitPrice: number; discountPct?: number | null }

export type OfferLineMatch = { kind: OfferLineKind; offer: ComputedOffer | null }

/** Net of a line (gross − discount at its stored %, rounded to the millime like the order totals). */
export function lineNetPrice(line: OfferLineInput): number {
  const gross = round3(Number(line.quantity) * Number(line.unitPrice))
  const pct = Math.min(100, Math.max(0, Number(line.discountPct) || 0))
  return round3(gross - round3((gross * pct) / 100))
}

/**
 * Which offer a stored line is. `offers` are computed on the LINE's unit price. A channel line (qty N + discount) whose
 * net matches the offer of N units is that offer; any other discounted line is the shop's own offer.
 */
export function matchLineOffer(line: OfferLineInput, offers: ComputedOffer[]): OfferLineMatch {
  const net = lineNetPrice(line)
  const hit = offers.find((o) => o.units === Number(line.quantity) && Math.abs(o.price - net) < 0.0015)
  if (hit) return { kind: 'OFFER', offer: hit }
  if ((Number(line.discountPct) || 0) > 0) return { kind: 'SHOP', offer: null }
  return { kind: 'PLAIN', offer: null }
}

/** Signed difference of switching from the current line to an offer (« +12.470 »). */
export function offerDelta(line: OfferLineInput, offer: ComputedOffer): number {
  return round3(offer.price - lineNetPrice(line))
}

/** Where an offer size comes from (same as /offers/variants). */
export type OfferSource = 'override' | 'default' | 'base'

/** Computed offer plus its source, for pack vs quantity-discount display. */
export type OfferChoice = ComputedOffer & { source: OfferSource }

/**
 * How to badge a line in the order drawer / list / banner:
 * - real VariantOffer (`override`) or channel unitsPerItem → Pack ×N
 * - workspace default % or shop quantity-discount → ×N + −%
 */
export type LinePackDisplay = {
  /** « Pack ×N » — product VariantOffer or channel sold-as-N. */
  packN: number | null
  /** « ×N » — quantity-discount / multi-qty without a product pack. */
  qtyN: number | null
  /** « −30 % » when the line carries a discount. */
  discountPct: number | null
}

export type LinePackDisplayInput = OfferLineInput & {
  unitsPerItem?: number | null
}

export function linePackDisplay(
  line: LinePackDisplayInput,
  choices: OfferChoice[] = [],
): LinePackDisplay {
  const discountPct = (Number(line.discountPct) || 0) > 0 ? Number(line.discountPct) : null
  const unitsPerItem = Math.floor(Number(line.unitsPerItem) || 0)
  if (unitsPerItem > 1) {
    return { packN: unitsPerItem, qtyN: null, discountPct }
  }

  const match = matchLineOffer(line, choices)
  if (match.kind === 'OFFER' && match.offer && match.offer.units > 1) {
    const choice = choices.find((c) => c.units === match.offer!.units)
    const source = choice?.source ?? 'override'
    const pct =
      discountPct ??
      (match.offer.discountPct > 0 ? match.offer.discountPct : null)
    if (source === 'override') {
      return { packN: match.offer.units, qtyN: null, discountPct: pct }
    }
    // Workspace default quantity rule — not a product VariantOffer.
    return { packN: null, qtyN: match.offer.units, discountPct: pct }
  }

  if (match.kind === 'SHOP') {
    const qty = Math.floor(Number(line.quantity) || 0)
    return { packN: null, qtyN: qty > 1 ? qty : null, discountPct }
  }

  return { packN: null, qtyN: null, discountPct }
}

/** Banner / title fragment: « Title · pack ×N » or « Title · ×N ». */
export function linePackBannerLabel(
  title: string,
  display: LinePackDisplay,
  qtyFallback?: number,
): { kind: 'pack' | 'qty' | 'plain'; title: string; n: number } {
  if (display.packN && display.packN > 1) {
    return { kind: 'pack', title, n: display.packN }
  }
  const n = display.qtyN && display.qtyN > 1 ? display.qtyN : qtyFallback && qtyFallback > 1 ? qtyFallback : 0
  if (n > 1) return { kind: 'qty', title, n }
  return { kind: 'plain', title, n: 1 }
}
