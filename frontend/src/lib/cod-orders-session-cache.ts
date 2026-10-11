import type { CodOrderConfirmation, ShopifyOrder } from '@/lib/shopify-api'
import {
  SESSION_DATA_CACHE_TTL_MS,
  sessionCacheGet,
  sessionCacheInvalidatePrefix,
  sessionCacheSet,
  sessionCacheUpdate,
} from '@/lib/session-data-cache'

const NS = 'cod-orders'

export type CodOrdersCacheEntry = {
  orders: ShopifyOrder[]
  confirmations: Record<string, CodOrderConfirmation>
}

export function codOrdersCacheKey(shopDomain: string, periodFrom: string, periodTo: string): string {
  return `${shopDomain}\u0000${periodFrom}\u0000${periodTo}`
}

export function getCodOrdersCache(
  shopDomain: string,
  periodFrom: string,
  periodTo: string,
  ttlMs = SESSION_DATA_CACHE_TTL_MS,
): CodOrdersCacheEntry | null {
  return sessionCacheGet<CodOrdersCacheEntry>(NS, codOrdersCacheKey(shopDomain, periodFrom, periodTo), ttlMs)
}

export function setCodOrdersCache(
  shopDomain: string,
  periodFrom: string,
  periodTo: string,
  orders: ShopifyOrder[],
  confirmations: Record<string, CodOrderConfirmation>,
): void {
  const entry: CodOrdersCacheEntry = {
    orders: orders.map((o) => ({
      ...o,
      line_items: Array.isArray(o.line_items) ? o.line_items.map((li) => ({ ...li })) : [],
    })),
    confirmations: { ...confirmations },
  }
  sessionCacheSet(NS, codOrdersCacheKey(shopDomain, periodFrom, periodTo), entry)
}

export function patchCodOrdersCacheRow(
  shopDomain: string,
  periodFrom: string,
  periodTo: string,
  orderId: string,
  row: CodOrderConfirmation,
): void {
  const key = codOrdersCacheKey(shopDomain, periodFrom, periodTo)
  sessionCacheUpdate<CodOrdersCacheEntry>(NS, key, (prev) => ({
    ...prev,
    confirmations: { ...prev.confirmations, [orderId]: row },
  }))
}

export function invalidateCodOrdersCacheForShop(shopDomain: string): void {
  sessionCacheInvalidatePrefix(NS, `${shopDomain}\u0000`)
}
