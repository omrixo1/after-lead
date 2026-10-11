/** Préférences pagination liste Commandes Shopify (localStorage). */

export const SHOPIFY_ORDERS_PAGE_SIZE_OPTIONS = [10, 20, 25, 50, 100] as const

export type ShopifyOrdersPageSize = (typeof SHOPIFY_ORDERS_PAGE_SIZE_OPTIONS)[number]

const STORAGE_KEY = 'erp_shopify_orders_page_prefs_v1'

type Stored = {
  pageSize?: number
}

function read(): Stored {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    return JSON.parse(raw) as Stored
  } catch {
    return {}
  }
}

export function persistShopifyOrdersPagePrefs(partial: Partial<Stored>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...read(), ...partial }))
  } catch {
    // ignore quota / private mode
  }
}

export function normalizeShopifyOrdersPageSize(
  raw: unknown,
  fallback: ShopifyOrdersPageSize = 20,
): ShopifyOrdersPageSize {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback
  return (SHOPIFY_ORDERS_PAGE_SIZE_OPTIONS as readonly number[]).includes(raw)
    ? (raw as ShopifyOrdersPageSize)
    : fallback
}

export function getStoredShopifyOrdersPageSize(
  fallback: ShopifyOrdersPageSize = 20,
): ShopifyOrdersPageSize {
  return normalizeShopifyOrdersPageSize(read().pageSize, fallback)
}
