import type { DeliveryFailureReason } from '@/lib/delivery-reasons-api'
import {
  SESSION_DATA_CACHE_TTL_MS,
  sessionCacheGet,
  sessionCacheInvalidatePrefix,
  sessionCacheSet,
} from '@/lib/session-data-cache'

const SESSION_NS = 'delivery-failure-reasons'
const LS_KEY = 'erp_delivery_failure_reasons_v1'

export const DELIVERY_REASONS_LS_TTL_MS = 24 * 60 * 60 * 1000

type LsStore = Record<string, { rows: DeliveryFailureReason[]; fetchedAt: number }>

function cloneRows(rows: DeliveryFailureReason[]): DeliveryFailureReason[] {
  return rows.map((r) => ({ ...r }))
}

function readLs(): LsStore {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) return {}
    return JSON.parse(raw) as LsStore
  } catch {
    return {}
  }
}

function writeLs(store: LsStore): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(store))
  } catch {
    /* quota / mode privé */
  }
}

export function deliveryReasonsCacheKey(user: {
  tenantId?: string | null
  id: string
}): string {
  return user.tenantId?.trim() || user.id
}

export function getDeliveryReasonsFromLocalStorage(
  cacheKey: string,
  ttlMs = DELIVERY_REASONS_LS_TTL_MS,
): DeliveryFailureReason[] | null {
  const key = cacheKey.trim()
  if (!key) return null
  const entry = readLs()[key]
  if (!entry?.rows?.length) return null
  if (ttlMs > 0 && Date.now() - entry.fetchedAt > ttlMs) return null
  return cloneRows(entry.rows)
}

export function setDeliveryReasonsLocalStorage(
  cacheKey: string,
  rows: DeliveryFailureReason[],
): void {
  const key = cacheKey.trim()
  if (!key) return
  const store = readLs()
  store[key] = { rows: cloneRows(rows), fetchedAt: Date.now() }
  writeLs(store)
}

export function getDeliveryReasonsSession(
  cacheKey: string,
  ttlMs = SESSION_DATA_CACHE_TTL_MS,
): DeliveryFailureReason[] | null {
  const key = cacheKey.trim()
  if (!key) return null
  const hit = sessionCacheGet<DeliveryFailureReason[]>(SESSION_NS, key, ttlMs)
  return hit?.length ? cloneRows(hit) : null
}

export function setDeliveryReasonsSession(
  cacheKey: string,
  rows: DeliveryFailureReason[],
): void {
  const key = cacheKey.trim()
  if (!key) return
  sessionCacheSet(SESSION_NS, key, cloneRows(rows))
}

export function hydrateDeliveryReasons(cacheKey: string): DeliveryFailureReason[] | null {
  return (
    getDeliveryReasonsSession(cacheKey) ?? getDeliveryReasonsFromLocalStorage(cacheKey)
  )
}

export function persistDeliveryReasons(
  cacheKey: string,
  rows: DeliveryFailureReason[],
): void {
  setDeliveryReasonsSession(cacheKey, rows)
  setDeliveryReasonsLocalStorage(cacheKey, rows)
}

export function invalidateDeliveryReasonsCache(cacheKey?: string | null): void {
  const key = cacheKey?.trim()
  if (key) {
    sessionCacheInvalidatePrefix(SESSION_NS, key)
    const store = readLs()
    delete store[key]
    writeLs(store)
    return
  }
  sessionCacheInvalidatePrefix(SESSION_NS, '')
  try {
    localStorage.removeItem(LS_KEY)
  } catch {
    /* ignore */
  }
}
