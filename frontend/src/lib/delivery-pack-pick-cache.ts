import type { PackPickOrder } from '@/lib/pack-pick-api'
import {
  SESSION_DATA_CACHE_TTL_MS,
  sessionCacheGet,
  sessionCacheInvalidatePrefix,
  sessionCacheSet,
} from '@/lib/session-data-cache'

const SESSION_NS = 'delivery-pack-pick-queues'
const LS_KEY = 'erp_delivery_pack_pick_queues_v1'
const DRIVER_SESSION_KEY = 'driver-assigned'

/** Données affichables immédiatement au retour sur la page (localStorage). */
export const DELIVERY_PACK_PICK_LS_TTL_MS = 30 * 60 * 1000

export type DeliveryPackPickQueues = {
  internal: PackPickOrder[]
  external: PackPickOrder[]
}

type LsStore = Record<string, DeliveryPackPickQueues & { fetchedAt: number }>

function cloneQueues(data: DeliveryPackPickQueues): DeliveryPackPickQueues {
  return {
    internal: data.internal.map((r) => ({ ...r, order: { ...r.order } })),
    external: data.external.map((r) => ({ ...r, order: { ...r.order } })),
  }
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

export function getDeliveryPackPickQueuesFromLocalStorage(
  shopDomain: string,
  ttlMs = DELIVERY_PACK_PICK_LS_TTL_MS,
): DeliveryPackPickQueues | null {
  const key = shopDomain.trim()
  if (!key) return null
  const entry = readLs()[key]
  if (!entry) return null
  if (ttlMs > 0 && Date.now() - entry.fetchedAt > ttlMs) return null
  return cloneQueues(entry)
}

export function setDeliveryPackPickQueuesLocalStorage(
  shopDomain: string,
  data: DeliveryPackPickQueues,
): void {
  const key = shopDomain.trim()
  if (!key) return
  const store = readLs()
  store[key] = { ...cloneQueues(data), fetchedAt: Date.now() }
  writeLs(store)
}

export function getDeliveryPackPickQueuesSession(
  shopDomain: string,
  ttlMs = SESSION_DATA_CACHE_TTL_MS,
): DeliveryPackPickQueues | null {
  const key = shopDomain.trim()
  if (!key) return null
  const hit = sessionCacheGet<DeliveryPackPickQueues>(SESSION_NS, key, ttlMs)
  return hit ? cloneQueues(hit) : null
}

export function setDeliveryPackPickQueuesSession(
  shopDomain: string,
  data: DeliveryPackPickQueues,
): void {
  const key = shopDomain.trim()
  if (!key) return
  sessionCacheSet(SESSION_NS, key, cloneQueues(data))
}

export function hydrateDeliveryPackPickQueues(shopDomain: string): DeliveryPackPickQueues | null {
  return (
    getDeliveryPackPickQueuesSession(shopDomain) ??
    getDeliveryPackPickQueuesFromLocalStorage(shopDomain)
  )
}

export function persistDeliveryPackPickQueues(
  shopDomain: string,
  data: DeliveryPackPickQueues,
): void {
  setDeliveryPackPickQueuesSession(shopDomain, data)
  setDeliveryPackPickQueuesLocalStorage(shopDomain, data)
}

export function invalidateDeliveryPackPickCache(shopDomain?: string | null): void {
  const key = shopDomain?.trim()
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

export function getDriverDeliveryOrdersSession(
  ttlMs = SESSION_DATA_CACHE_TTL_MS,
): PackPickOrder[] | null {
  const hit = sessionCacheGet<PackPickOrder[]>(SESSION_NS, DRIVER_SESSION_KEY, ttlMs)
  return hit ? hit.map((r) => ({ ...r, order: { ...r.order } })) : null
}

export function setDriverDeliveryOrdersSession(rows: PackPickOrder[]): void {
  sessionCacheSet(
    SESSION_NS,
    DRIVER_SESSION_KEY,
    rows.map((r) => ({ ...r, order: { ...r.order } })),
  )
}

export function getDriverDeliveryOrdersFromLocalStorage(
  ttlMs = DELIVERY_PACK_PICK_LS_TTL_MS,
): PackPickOrder[] | null {
  const entry = readLs()[DRIVER_SESSION_KEY]
  if (!entry) return null
  if (ttlMs > 0 && Date.now() - entry.fetchedAt > ttlMs) return null
  return entry.internal.map((r) => ({ ...r, order: { ...r.order } }))
}

export function persistDriverDeliveryOrders(rows: PackPickOrder[]): void {
  setDriverDeliveryOrdersSession(rows)
  const store = readLs()
  store[DRIVER_SESSION_KEY] = {
    internal: rows.map((r) => ({ ...r, order: { ...r.order } })),
    external: [],
    fetchedAt: Date.now(),
  }
  writeLs(store)
}

export function invalidateDriverDeliveryCache(): void {
  sessionCacheInvalidatePrefix(SESSION_NS, DRIVER_SESSION_KEY)
  const store = readLs()
  delete store[DRIVER_SESSION_KEY]
  writeLs(store)
}
