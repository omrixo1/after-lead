import type { FulfillmentNavigationPayload } from '@/context/fulfillment-navigation-context'
import { getAuthTokenHint } from '@/lib/auth-token-hint'
import { sessionCacheGet, sessionCacheSet } from '@/lib/session-data-cache'

const STORAGE_KEY = 'erp.fulfillment.navigation.v1'
const SESSION_NS = 'fulfillment-navigation'
export const FULFILLMENT_NAV_CACHE_TTL_MS = 10 * 60 * 1000

function sessionNavKey(token: string, shopDomain: string | null): string {
  return `${getAuthTokenHint(token)}\u0000${shopDomain?.trim().toLowerCase() ?? ''}`
}

type FulfillmentNavigationCacheEntry = {
  tokenHint: string
  shopDomain: string | null
  fetchedAt: number
  value: FulfillmentNavigationPayload
}

export function readFulfillmentNavigationCache(
  token: string,
  shopDomain: string | null,
  ttlMs: number = FULFILLMENT_NAV_CACHE_TTL_MS,
): FulfillmentNavigationPayload | null {
  if (typeof window === 'undefined') return null
  const mem = sessionCacheGet<FulfillmentNavigationPayload>(
    SESSION_NS,
    sessionNavKey(token, shopDomain),
    ttlMs,
  )
  if (mem) return { ...mem }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as FulfillmentNavigationCacheEntry
    if (!parsed?.value || typeof parsed.fetchedAt !== 'number') return null
    if (parsed.tokenHint !== getAuthTokenHint(token)) return null
    const normShop = shopDomain?.trim().toLowerCase() ?? null
    const normCached = parsed.shopDomain?.trim().toLowerCase() ?? null
    if (normCached !== normShop) return null
    if (ttlMs > 0 && Date.now() - parsed.fetchedAt > ttlMs) return null
    const value = { ...parsed.value }
    sessionCacheSet(SESSION_NS, sessionNavKey(token, shopDomain), value)
    return value
  } catch {
    return null
  }
}

export function writeFulfillmentNavigationCache(
  token: string,
  shopDomain: string | null,
  value: FulfillmentNavigationPayload,
): void {
  if (typeof window === 'undefined') return
  try {
    const entry: FulfillmentNavigationCacheEntry = {
      tokenHint: getAuthTokenHint(token),
      shopDomain: shopDomain?.trim().toLowerCase() ?? null,
      fetchedAt: Date.now(),
      value: { ...value },
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entry))
    sessionCacheSet(SESSION_NS, sessionNavKey(token, shopDomain), { ...value })
  } catch {
    sessionCacheSet(SESSION_NS, sessionNavKey(token, shopDomain), { ...value })
  }
}

export function clearFulfillmentNavigationCache(token: string): void {
  if (typeof window === 'undefined') return
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as FulfillmentNavigationCacheEntry
    if (parsed?.tokenHint === getAuthTokenHint(token)) {
      window.localStorage.removeItem(STORAGE_KEY)
    }
  } catch {
    // no-op
  }
}
