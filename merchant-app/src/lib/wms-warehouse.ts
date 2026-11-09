/** Persist last selected WMS warehouse per browser user. */

const STORAGE_KEY = 'erp_wms_last_warehouse_id'
export const WMS_WAREHOUSE_EVENT = 'erp:wms-warehouse'

export function readLastWarehouseId(): string | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return v?.trim() || null
  } catch {
    return null
  }
}

export function writeLastWarehouseId(id: string) {
  try {
    localStorage.setItem(STORAGE_KEY, id)
  } catch {
    /* ignore quota / private mode */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(WMS_WAREHOUSE_EVENT, { detail: id }))
  }
}

export function isWmsWarehouse(w: { kind?: string | null; archivedAt?: string | null }) {
  return w.kind !== 'EXTERNAL_FULFILLMENT' && !w.archivedAt
}

export function pickDefaultWarehouseId(
  warehouses: Array<{ id: string; isDefault?: boolean; active?: boolean; archivedAt?: string | null }>,
): string | null {
  const active = warehouses.filter((w) => w.active !== false && !w.archivedAt)
  if (!active.length) return null
  const last = readLastWarehouseId()
  if (last && active.some((w) => w.id === last)) return last
  return active.find((w) => w.isDefault)?.id ?? active[0]?.id ?? null
}

export function wmsLiveMapPath(warehouseId: string) {
  return `/app/wms/warehouses/${warehouseId}/layout?mode=live`
}

export function wmsDesignPath(warehouseId: string) {
  return `/app/wms/warehouses/${warehouseId}/layout?mode=design`
}
