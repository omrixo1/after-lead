/** Pack margin: sold unit price minus sum of component costs × qty. */
export function packUnitMargin(
  unitPrice: number,
  components: Array<{ qty: number; costPrice?: number | null }>,
): number {
  const cost = components.reduce((s, c) => s + Number(c.costPrice ?? 0) * c.qty, 0)
  return Math.round((Number(unitPrice) - cost) * 1000) / 1000
}
