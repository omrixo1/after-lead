/** Persist the last selected WMS warehouse per user (same browser can host several users). */

import { storageGet, storageSet } from '@/lib/storage'

export const WMS_WAREHOUSE_EVENT = 'erp:wms-warehouse'

export function readLastWarehouseId(userId?: string | null): string | null {
  try {
    const id = userId ? { userId } : undefined
    const v =
      storageGet<string>('wmsLastWarehouse', id ? { identity: id } : undefined) ??
      (userId ? storageGet<string>('wmsLastWarehouse') : null)
    return v?.trim() || null
  } catch {
    return null
  }
}

export function writeLastWarehouseId(id: string, userId?: string | null) {
  try {
    storageSet('wmsLastWarehouse', id, userId ? { identity: { userId } } : undefined)
  } catch {
    /* ignore quota / private mode */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(WMS_WAREHOUSE_EVENT, { detail: id }))
  }
}

type ProviderAware = { kind?: string | null; providerManaged?: boolean }

/** Stored and shipped by a fulfillment provider (Shipper, …): a stock source, never one of our operations. */
export function isProviderManaged(w: ProviderAware) {
  return w.providerManaged ?? w.kind === 'EXTERNAL_FULFILLMENT'
}

/** Warehouses offered for our own operations (preparation, transfers, receptions, WMS, POS…). */
export function operationalWarehouses<T extends ProviderAware>(rows: T[]): T[] {
  return rows.filter((w) => !isProviderManaged(w))
}

/** Display name of a fulfillment provider key (`shipper` → `Shipper`). */
export function fulfillmentProviderName(key: string | null | undefined) {
  if (!key) return ''
  return key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' ')
}

export function isWmsWarehouse(w: ProviderAware & { archivedAt?: string | null }) {
  return !isProviderManaged(w) && !w.archivedAt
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