/** A catalog sync just finished (Shopify / WooCommerce): the catalog workspace re-checks for new quantity-offer candidates. */
export const CATALOG_SYNCED_EVENT = 'afterlead:catalog-synced'

export function notifyCatalogSynced() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CATALOG_SYNCED_EVENT))
}
