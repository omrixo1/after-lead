/**
 * Scopes OAuth par défaut (alignés setup-meta / authorize URL).
 * - unauthenticated_read_product_listings: Storefront API Shop.brand (squareLogo / logo)
 * - read_themes: fallback theme settings_data.json logo
 */
export const DEFAULT_SHOPIFY_SCOPES =
  'read_orders,write_orders,read_products,read_inventory,write_inventory,write_merchant_managed_fulfillment_orders,unauthenticated_read_product_listings,read_themes'

export function resolveShopifyScopesCsv(envValue?: string | null): string {
  return envValue?.trim() || DEFAULT_SHOPIFY_SCOPES
}

export function parseShopifyScopes(csv: string | null | undefined): string[] {
  if (!csv?.trim()) return []
  return [
    ...new Set(
      csv
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ].sort()
}

export function missingShopifyScopes(
  granted: string[] | null | undefined,
  requiredCsv: string,
): string[] {
  const have = new Set((granted ?? []).map((s) => s.trim()).filter(Boolean))
  return parseShopifyScopes(requiredCsv).filter((s) => !have.has(s))
}
