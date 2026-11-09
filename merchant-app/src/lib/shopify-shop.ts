/** Normalise un domaine boutique Shopify (lowercase, sans protocole/chemin). */
export function normalizeShopifyShop(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
}

export function isValidMyshopifyDomain(shop: string): boolean {
  return /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)
}

export function shopifyShopPrefix(shop: string): string {
  return shop.replace(/\.myshopify\.com$/, '')
}
