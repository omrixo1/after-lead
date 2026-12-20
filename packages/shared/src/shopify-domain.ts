/** Normalize and compare Shopify shop domains (merchant + API). */

export type ShopifyDomainParse =
  | { ok: true; shop: string }
  | { ok: false; reason: 'required' | 'invalid' }

export function parseShopifyShopDomain(raw: string): ShopifyDomainParse {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/$/, '')
    .split('/')[0]
    ?.split('?')[0]
    ?.trim() ?? ''
  if (!cleaned) return { ok: false, reason: 'required' }
  const shop = cleaned.endsWith('.myshopify.com') ? cleaned : `${cleaned}.myshopify.com`
  if (!shop.endsWith('.myshopify.com')) return { ok: false, reason: 'required' }
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) return { ok: false, reason: 'invalid' }
  if (shop === '.myshopify.com') return { ok: false, reason: 'invalid' }
  return { ok: true, shop }
}

export function shopifyShopHandle(domain: string): string {
  return domain.trim().toLowerCase().replace(/\.myshopify\.com$/, '')
}

/** Fold 0/o so look-alike handles compare equal. */
export function shopifyLookalikeKey(domain: string): string {
  return shopifyShopHandle(domain).replace(/o/g, '0')
}

export function findShopifyLookalike(candidate: string, existing: string[]): string | null {
  const parsed = parseShopifyShopDomain(candidate)
  if (!parsed.ok) return null
  const key = shopifyLookalikeKey(parsed.shop)
  for (const row of existing) {
    const other = parseShopifyShopDomain(row)
    if (!other.ok) continue
    if (other.shop === parsed.shop) continue
    if (shopifyLookalikeKey(other.shop) === key) return other.shop
  }
  return null
}
