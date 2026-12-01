/** Units inside ready bags, summed over a per-warehouse breakdown (« dont X en colis prêts »). */
export function bagUnitsOf(byWarehouse: ReadonlyArray<{ inBags?: number }> | null | undefined): number {
  return (byWarehouse ?? []).reduce((n, w) => n + Math.max(0, w.inBags ?? 0), 0)
}

/** Units staged for shipping (packed, not yet in ready bags) — « en expédition ». */
export function expeditionUnitsOf(byWarehouse: ReadonlyArray<{ inExpedition?: number }> | null | undefined): number {
  return (byWarehouse ?? []).reduce((n, w) => n + Math.max(0, w.inExpedition ?? 0), 0)
}
