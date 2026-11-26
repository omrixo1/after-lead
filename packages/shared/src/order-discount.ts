/**
 * Channel discount on order lines (EasySell / Shopify quantity offers…).
 *
 * Channels send the unit price BEFORE discount and a NET order total. The discount of a line is stored as a
 * percentage of its gross value (`channelDiscountPct`), so it follows the quantity when an agent edits the line
 * (same % per unit). Orders stored before the field existed derive one uniform % from the gap between the lines
 * and the total.
 */

export type DiscountableLine = {
  quantity: number
  unitPrice: number
  channelDiscountPct?: number | null
  /** Channel's name for the discount (« QUANTITY DISCOUNT », a code…), display only. */
  channelDiscountLabel?: string | null
}

const round3 = (n: number) => Math.round(n * 1000) / 1000
const round6 = (n: number) => Math.round(n * 1000000) / 1000000

/** 6 decimals: offer lines store the exact % (discount / gross) so the amount stays right to the millime. */
export function clampDiscountPct(raw: unknown): number {
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.min(100, round6(n))
}

export function lineGross(l: Pick<DiscountableLine, 'quantity' | 'unitPrice'>): number {
  return round3(Number(l.quantity) * Number(l.unitPrice))
}

/** Discount amount of one line for a given %, rounded to the millime. */
export function lineDiscountAmount(l: Pick<DiscountableLine, 'quantity' | 'unitPrice'>, pct: number): number {
  return round3((lineGross(l) * clampDiscountPct(pct)) / 100)
}

/** Percentage of each line: the stored one, or one uniform % derived from the lines-vs-total gap (old orders). */
export function effectiveLineDiscountPcts(
  lines: DiscountableLine[],
  order: { total: number; shippingFee: number },
): number[] {
  if (lines.some((l) => typeof l.channelDiscountPct === 'number')) {
    return lines.map((l) => clampDiscountPct(l.channelDiscountPct))
  }
  const sub = lines.reduce((s, l) => s + lineGross(l), 0)
  const fee = Number.isFinite(Number(order.shippingFee)) && Number(order.shippingFee) > 0 ? Number(order.shippingFee) : 0
  const gap = sub + fee - Number(order.total)
  const pct = sub > 0 && gap > 0.0005 ? clampDiscountPct((gap / sub) * 100) : 0
  return lines.map(() => pct)
}

export function totalLineDiscount(lines: DiscountableLine[], pcts: number[]): number {
  return round3(lines.reduce((s, l, i) => s + lineDiscountAmount(l, pcts[i] ?? 0), 0))
}

export type EditedLine = DiscountableLine & { variantId?: string | null; title?: string; variantTitle?: string | null }

/**
 * Agent edited the lines: every line that existed keeps its % (never raised; the client may lower it, 0 = removed),
 * a new line has none. Returns the new % per line, both discounts and the new net total.
 */
export function reapplyChannelDiscount(args: {
  oldLines: EditedLine[]
  newLines: EditedLine[]
  oldTotal: number
  oldShippingFee: number
  newShippingFee: number
}): { pcts: number[]; oldDiscount: number; newDiscount: number; subtotal: number; total: number } {
  const oldPcts = effectiveLineDiscountPcts(args.oldLines, { total: args.oldTotal, shippingFee: args.oldShippingFee })
  const used = new Set<number>()
  const matchOld = (l: EditedLine): number => {
    const byVariant = l.variantId
      ? args.oldLines.findIndex((o, i) => !used.has(i) && o.variantId === l.variantId)
      : -1
    if (byVariant >= 0) return byVariant
    return args.oldLines.findIndex(
      (o, i) => !used.has(i) && !o.variantId && !l.variantId && o.title === l.title && (o.variantTitle ?? null) === (l.variantTitle ?? null),
    )
  }
  const pcts = args.newLines.map((l) => {
    const idx = matchOld(l)
    if (idx < 0) return 0
    used.add(idx)
    const old = oldPcts[idx] ?? 0
    return typeof l.channelDiscountPct === 'number' ? Math.min(old, clampDiscountPct(l.channelDiscountPct)) : old
  })
  const subtotal = round3(args.newLines.reduce((s, l) => s + lineGross(l), 0))
  const newDiscount = totalLineDiscount(args.newLines, pcts)
  return {
    pcts,
    oldDiscount: totalLineDiscount(args.oldLines, oldPcts),
    newDiscount,
    subtotal,
    total: round3(subtotal - newDiscount + Number(args.newShippingFee)),
  }
}

/** Channel name of the order's discount (first line that carries one), or null. */
export function orderDiscountLabel(lines: Array<Pick<DiscountableLine, 'channelDiscountLabel'>>): string | null {
  for (const l of lines) {
    const label = typeof l.channelDiscountLabel === 'string' ? l.channelDiscountLabel.trim() : ''
    if (label) return label.slice(0, 80)
  }
  return null
}
