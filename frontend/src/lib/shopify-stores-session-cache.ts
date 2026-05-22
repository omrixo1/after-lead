import type { ShopifyStore } from '@/lib/shopify-api'
import {
  sessionCacheClearNamespace,
  sessionCacheGet,
  sessionCacheSet,
} from '@/lib/session-data-cache'

const NS = 'shopify-stores'
const KEY = 'list'

export function getShopifyStoresSessionCache(): ShopifyStore[] | null {
  return sessionCacheGet<ShopifyStore[]>(NS, KEY)
}

export function setShopifyStoresSessionCache(rows: ShopifyStore[]): void {
  sessionCacheSet(
    NS,
    KEY,
    rows.map((s) => ({ ...s })),
  )
}

export function invalidateShopifyStoresSessionCache(): void {
  sessionCacheClearNamespace(NS)
}
