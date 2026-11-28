export type LineSourceTag = 'upsell' | 'cross_sell'

/**
 * Tag of a line the agent adds or re-prices (mirror of the server rule, used for the optimistic line):
 * a product the customer did not order = cross-sell; one they ordered = no tag while the order holds no more units of
 * it than it arrived with (removed then added back = just the original), upsell as soon as it holds more.
 * `originalUnits` missing (old card): every untagged line counts as an original.
 */
export function lineSourceTag(
  productId: string | null | undefined,
  units: number,
  others: Array<{ productId?: string | null; quantity: number; source?: string }>,
  originalUnits?: Record<string, number>,
): LineSourceTag | undefined {
  if (!productId) return undefined
  const original =
    originalUnits?.[productId] ??
    (others.some((l) => !l.source && l.productId === productId) ? 1 : undefined)
  if (original === undefined) return 'cross_sell'
  const total = units + others.filter((l) => l.productId === productId).reduce((n, l) => n + l.quantity, 0)
  return total <= original ? undefined : 'upsell'
}
