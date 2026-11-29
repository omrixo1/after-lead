/** Units inside ready bags, summed over a per-warehouse breakdown (« dont X en colis prêts »). */
export function bagUnitsOf(byWarehouse: ReadonlyArray<{ inBags?: number }> | null | undefined): number {
  return (byWarehouse ?? []).reduce((n, w) => n + Math.max(0, w.inBags ?? 0), 0)
}
