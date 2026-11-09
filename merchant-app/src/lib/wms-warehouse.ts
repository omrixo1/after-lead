/** Persist the last selected WMS warehouse per user (same browser can host several users). */

const STORAGE_KEY = 'erp_wms_last_warehouse_id'
export const WMS_WAREHOUSE_EVENT = 'erp:wms-warehouse'

const keyFor = (userId?: string | null) => (userId ? `${STORAGE_KEY}:${userId}` : STORAGE_KEY)

export function readLastWarehouseId(userId?: string | null): string | null {
  try {
    const v = localStorage.getItem(keyFor(userId)) ?? (userId ? localStorage.getItem(STORAGE_KEY) : null)
    return v?.trim() || null
  } catch {
    return null
  }
}

export function writeLastWarehouseId(id: string, userId?: string | null) {
  try {
    localStorage.setItem(keyFor(userId), id)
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

/**
 * Last warehouse the user picked (even inactive: they chose it on purpose), else the
 * default active one, else the first active, else the first non-archived.
 */
export function pickDefaultWarehouseId(
  warehouses: Array<{ id: string; isDefault?: boolean; active?: boolean; archivedAt?: string | null }>,
  userId?: string | null,
): string | null {
  const live = warehouses.filter((w) => !w.archivedAt)
  if (!live.length) return null
  const last = readLastWarehouseId(userId)
  if (last && live.some((w) => w.id === last)) return last
  const active = live.filter((w) => w.active !== false)
  return active.find((w) => w.isDefault)?.id ?? active[0]?.id ?? live[0]?.id ?? null
}

export function wmsLiveMapPath(warehouseId: string) {
  return `/app/wms/warehouses/${warehouseId}/layout?mode=live`
}

export function wmsDesignPath(warehouseId: string) {
  return `/app/wms/warehouses/${warehouseId}/layout?mode=design`
}
