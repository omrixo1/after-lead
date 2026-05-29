import type {
  ChannelIntegrationSummary,
  InventoryLevelRow,
  InventorySourceStatus,
  WarehouseRow,
} from '@/lib/inventory-api'
import { getAuthTokenHint } from '@/lib/auth-token-hint'
import {
  SESSION_DATA_CACHE_TTL_MS,
  sessionCacheClearNamespace,
  sessionCacheGet,
  sessionCacheSet,
} from '@/lib/session-data-cache'

const NS_WAREHOUSES = 'inventory-warehouses'
const NS_INTEGRATIONS = 'inventory-integrations'
const NS_LEVELS = 'inventory-levels'
const NS_SOURCE = 'inventory-source-status'

const WAREHOUSES_LOCAL_KEY = 'erp.inventory.warehouses.v1'
const WAREHOUSES_LOCAL_TTL_MS = 10 * 60 * 1000

type WarehousesLocalEntry = {
  tokenHint: string
  fetchedAt: number
  rows: WarehouseRow[]
}

export function getWarehousesSessionCache(): WarehouseRow[] | null {
  return sessionCacheGet<WarehouseRow[]>(NS_WAREHOUSES, 'list')
}

export function setWarehousesSessionCache(rows: WarehouseRow[]): void {
  sessionCacheSet(
    NS_WAREHOUSES,
    'list',
    rows.map((r) => ({ ...r })),
  )
}

export function invalidateWarehousesSessionCache(): void {
  sessionCacheClearNamespace(NS_WAREHOUSES)
}

export function readWarehousesLocalCache(token: string): WarehouseRow[] | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(WAREHOUSES_LOCAL_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as WarehousesLocalEntry
    if (!parsed?.rows || !Array.isArray(parsed.rows)) return null
    if (parsed.tokenHint !== getAuthTokenHint(token)) return null
    if (Date.now() - parsed.fetchedAt > WAREHOUSES_LOCAL_TTL_MS) return null
    return parsed.rows.map((r) => ({ ...r }))
  } catch {
    return null
  }
}

export function writeWarehousesLocalCache(token: string, rows: WarehouseRow[]): void {
  if (typeof window === 'undefined') return
  try {
    const entry: WarehousesLocalEntry = {
      tokenHint: getAuthTokenHint(token),
      fetchedAt: Date.now(),
      rows: rows.map((r) => ({ ...r })),
    }
    window.localStorage.setItem(WAREHOUSES_LOCAL_KEY, JSON.stringify(entry))
  } catch {
    // quota / mode privé
  }
}

export function clearWarehousesLocalCache(token: string): void {
  invalidateWarehousesSessionCache()
  if (typeof window === 'undefined') return
  try {
    const raw = window.localStorage.getItem(WAREHOUSES_LOCAL_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as WarehousesLocalEntry
    if (parsed?.tokenHint === getAuthTokenHint(token)) {
      window.localStorage.removeItem(WAREHOUSES_LOCAL_KEY)
    }
  } catch {
    // no-op
  }
}

export function getChannelIntegrationsSessionCache(): ChannelIntegrationSummary[] | null {
  return sessionCacheGet<ChannelIntegrationSummary[]>(NS_INTEGRATIONS, 'list')
}

export function setChannelIntegrationsSessionCache(rows: ChannelIntegrationSummary[]): void {
  sessionCacheSet(
    NS_INTEGRATIONS,
    'list',
    rows.map((r) => ({ ...r })),
  )
}

export function inventoryLevelsCacheKey(filters: {
  status?: string
  warehouseId?: string
  search?: string
  limit: number
}): string {
  return JSON.stringify({
    status: filters.status ?? '',
    warehouseId: filters.warehouseId ?? '',
    search: filters.search ?? '',
    limit: filters.limit,
  })
}

export type InventoryLevelsBundle = {
  levels: InventoryLevelRow[]
  warehouses: WarehouseRow[]
  sourceStatus: InventorySourceStatus | null
  totalQuantityDamaged?: number
}

export function getInventoryLevelsSessionCache(key: string): InventoryLevelsBundle | null {
  return sessionCacheGet<InventoryLevelsBundle>(NS_LEVELS, key)
}

export function setInventoryLevelsSessionCache(key: string, bundle: InventoryLevelsBundle): void {
  sessionCacheSet(NS_LEVELS, key, {
    levels: bundle.levels.map((r) => ({ ...r })),
    warehouses: bundle.warehouses.map((r) => ({ ...r })),
    sourceStatus: bundle.sourceStatus ? { ...bundle.sourceStatus } : null,
    totalQuantityDamaged: bundle.totalQuantityDamaged ?? 0,
  })
}

export function invalidateInventoryLevelsSessionCache(): void {
  sessionCacheClearNamespace(NS_LEVELS)
}

export function getInventorySourceStatusSessionCache(): InventorySourceStatus | null {
  return sessionCacheGet<InventorySourceStatus>(NS_SOURCE, 'status')
}

export function setInventorySourceStatusSessionCache(status: InventorySourceStatus | null): void {
  if (!status) return
  sessionCacheSet(NS_SOURCE, 'status', { ...status })
}

export { SESSION_DATA_CACHE_TTL_MS as INVENTORY_SESSION_CACHE_TTL_MS }

/** staleTime React Query pour la liste entrepôts (rarement modifiée en session). */
export const WAREHOUSES_QUERY_STALE_MS = 10 * 60 * 1000
