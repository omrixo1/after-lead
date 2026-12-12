/** Internal barcode marking a kit whose composition is owned by Shopify sync. */
export const KIT_SHOPIFY_BARCODE_PREFIX = 'al:kit:shopify:'

export function kitShopifyBarcode(variantId: string): string {
  return `${KIT_SHOPIFY_BARCODE_PREFIX}${variantId}`
}

export function isKitShopifyBarcode(value: string | null | undefined): boolean {
  return Boolean(value && value.startsWith(KIT_SHOPIFY_BARCODE_PREFIX))
}
