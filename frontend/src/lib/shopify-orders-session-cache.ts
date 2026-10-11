import type { ShopifyOrdersResponse } from '@/lib/shopify-api'
import {
  SESSION_DATA_CACHE_TTL_MS,
  sessionCacheGet,
  sessionCacheSet,
} from '@/lib/session-data-cache'

const NS = 'shopify-orders-first'

export function shopifyOrdersFirstPageCacheKey(
  shopDomain: string,
  periodFrom: string,
  periodTo: string,
  financialStatus: string,
  orderStatus: string,
  limit: number,
  fulfillmentConfigType: string,
): string {
  return `${shopDomain}\u0000${periodFrom}\u0000${periodTo}\u0000${financialStatus}\u0000${orderStatus}\u0000${limit}\u0000${fulfillmentConfigType}`
}

export function getShopifyOrdersFirstPageCache(
  shopDomain: string,
  periodFrom: string,
  periodTo: string,
  financialStatus: string,
  orderStatus: string,
  limit: number,
  fulfillmentConfigType: string,
  ttlMs = SESSION_DATA_CACHE_TTL_MS,
): ShopifyOrdersResponse | null {
  return sessionCacheGet<ShopifyOrdersResponse>(
    NS,
    shopifyOrdersFirstPageCacheKey(
      shopDomain,
      periodFrom,
      periodTo,
      financialStatus,
      orderStatus,
      limit,
      fulfillmentConfigType,
    ),
    ttlMs,
  )
}

export function setShopifyOrdersFirstPageCache(
  shopDomain: string,
  periodFrom: string,
  periodTo: string,
  financialStatus: string,
  orderStatus: string,
  limit: number,
  fulfillmentConfigType: string,
  payload: ShopifyOrdersResponse,
): void {
  sessionCacheSet(
    NS,
    shopifyOrdersFirstPageCacheKey(
      shopDomain,
      periodFrom,
      periodTo,
      financialStatus,
      orderStatus,
      limit,
      fulfillmentConfigType,
    ),
    {
      orders: payload.orders.map((o) => ({
        ...o,
        line_items: Array.isArray(o.line_items) ? o.line_items.map((li) => ({ ...li })) : [],
      })),
      nextPageInfo: payload.nextPageInfo,
      showFulfillmentConfigBadges: payload.showFulfillmentConfigBadges,
    },
  )
}
