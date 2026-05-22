const STORAGE_KEY = 'erp_preparation_warehouse_filter_v1'

let memoryCachedWarehouseId: string | null | undefined

/** Dernier entrepôt choisi dans l’en-tête (Pack & Pick, Retours, etc.). */
export function getStoredPreparationWarehouseId(): string | null {
  if (memoryCachedWarehouseId !== undefined) return memoryCachedWarehouseId
  try {
    const v = localStorage.getItem(STORAGE_KEY)?.trim()
    memoryCachedWarehouseId = v || null
  } catch {
    memoryCachedWarehouseId = null
  }
  return memoryCachedWarehouseId
}

export function setStoredPreparationWarehouseId(warehouseId: string | null): void {
  const id = warehouseId?.trim() || null
  memoryCachedWarehouseId = id
  try {
    if (id) localStorage.setItem(STORAGE_KEY, id)
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // private mode / quota
  }
}

/** Préfère l’id en cours, puis le stockage, sinon le premier entrepôt disponible. */
export function resolvePreparationWarehouseId(
  warehouses: ReadonlyArray<{ id: string }>,
  preferredId?: string | null,
): string {
  if (warehouses.length === 0) return ''
  const fromPreferred = preferredId?.trim()
  if (fromPreferred && warehouses.some((w) => w.id === fromPreferred)) {
    return fromPreferred
  }
  const stored = getStoredPreparationWarehouseId()
  if (stored && warehouses.some((w) => w.id === stored)) {
    return stored
  }
  return warehouses[0]!.id
}
