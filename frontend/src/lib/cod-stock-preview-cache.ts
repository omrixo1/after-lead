import type { CodStockPreviewResponse } from '@/lib/shopify-api'

const TTL_MS = 90_000

type CacheEntry = { at: number; value: CodStockPreviewResponse }

const cache = new Map<string, CacheEntry>()

export function codStockPreviewCacheKey(
  shopDomain: string,
  orderId: number,
  opts?: { deliveryUiOption?: string; deliveryType?: string },
): string {
  return `${shopDomain}|${orderId}|${opts?.deliveryUiOption ?? ''}|${opts?.deliveryType ?? ''}`
}

export function getCachedCodStockPreview(key: string): CodStockPreviewResponse | null {
  const hit = cache.get(key)
  if (!hit) return null
  if (Date.now() - hit.at > TTL_MS) {
    cache.delete(key)
    return null
  }
  return hit.value
}

export function setCachedCodStockPreview(key: string, value: CodStockPreviewResponse): void {
  cache.set(key, { at: Date.now(), value })
}

export function invalidateCodStockPreview(orderId: number, shopDomain?: string): void {
  const suffix = `|${orderId}|`
  for (const key of cache.keys()) {
    if (key.includes(suffix) && (!shopDomain || key.startsWith(`${shopDomain}|`))) {
      cache.delete(key)
    }
  }
}
