import type { CodOrderConfirmation, ShopifyOrder } from '@/lib/shopify-api'
import {
  SESSION_DATA_CACHE_TTL_MS,
  sessionCacheGet,
  sessionCacheSet,
  sessionCacheUpdate,
} from '@/lib/session-data-cache'

const NS = 'delivery-queue'

export type DeliveryQueueCacheEntry = {
  orders: ShopifyOrder[]
  conf: Record<string, CodOrderConfirmation>
}

export function getDeliveryQueueCache(
  shopDomain: string,
  ttlMs = SESSION_DATA_CACHE_TTL_MS,
): DeliveryQueueCacheEntry | null {
  return sessionCacheGet<DeliveryQueueCacheEntry>(NS, shopDomain, ttlMs)
}

export function setDeliveryQueueCache(
  shopDomain: string,
  orders: ShopifyOrder[],
  conf: Record<string, CodOrderConfirmation>,
): void {
  sessionCacheSet<DeliveryQueueCacheEntry>(NS, shopDomain, {
    orders: orders.map((o) => ({
      ...o,
      line_items: Array.isArray(o.line_items) ? o.line_items.map((li) => ({ ...li })) : [],
    })),
    conf: { ...conf },
  })
}

export function patchDeliveryQueueConf(
  shopDomain: string,
  orderId: string,
  row: CodOrderConfirmation,
): void {
  sessionCacheUpdate<DeliveryQueueCacheEntry>(NS, shopDomain, (prev) => ({
    ...prev,
    conf: { ...prev.conf, [orderId]: row },
  }))
}
