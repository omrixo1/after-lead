/** Libellé court pour un sélecteur « filtrer par entrepôt » (Pack & Pick, Retours, etc.). */
export function warehouseFilterTriggerLabel(
  warehouseId: string,
  warehouses: ReadonlyArray<{ id: string; name: string }>,
): string {
  if (!warehouseId.trim()) return 'Entrepôt'
  const row = warehouses.find((w) => w.id === warehouseId)
  return row?.name?.trim() || 'Entrepôt'
}
