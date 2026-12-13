import { Prisma } from '@prisma/client'

/**
 * Temporary kit-state markers stored as VariantBarcode values until the
 * Variant.kitSource / kitPendingShopify / kitIgnoredAt migration is applied.
 * Every barcode *read* path (scan, export, sync soft-match, labels, Shipper)
 * must exclude these via `isKitMarkerBarcode` / `excludeKitMarkerBarcodes`.
 */
export const KIT_MARKER_BARCODE_PREFIX = 'al:kit:'

/** Internal barcode marking a kit whose composition is owned by Shopify sync. */
export const KIT_SHOPIFY_BARCODE_PREFIX = 'al:kit:shopify:'

/** Shopify marked requiresComponents but components are not resolved yet. */
export const KIT_PENDING_BARCODE_PREFIX = 'al:kit:pending:'

/** Merchant said « Ce n'est pas un kit » — hide from « À définir ». */
export const KIT_IGNORE_BARCODE_PREFIX = 'al:kit:ignore:'

export function kitShopifyBarcode(variantId: string): string {
  return `${KIT_SHOPIFY_BARCODE_PREFIX}${variantId}`
}

export function kitPendingBarcode(variantId: string): string {
  return `${KIT_PENDING_BARCODE_PREFIX}${variantId}`
}

export function kitIgnoreBarcode(variantId: string): string {
  return `${KIT_IGNORE_BARCODE_PREFIX}${variantId}`
}

export function isKitMarkerBarcode(value: string | null | undefined): boolean {
  return Boolean(value && value.startsWith(KIT_MARKER_BARCODE_PREFIX))
}

export function isKitShopifyBarcode(value: string | null | undefined): boolean {
  return Boolean(value && value.startsWith(KIT_SHOPIFY_BARCODE_PREFIX))
}

export function isKitPendingBarcode(value: string | null | undefined): boolean {
  return Boolean(value && value.startsWith(KIT_PENDING_BARCODE_PREFIX))
}

export function isKitIgnoreBarcode(value: string | null | undefined): boolean {
  return Boolean(value && value.startsWith(KIT_IGNORE_BARCODE_PREFIX))
}

/** Prisma `where` fragment: drop fake kit-state barcodes from lookup lists. */
export function excludeKitMarkerBarcodes(
  where: Prisma.VariantBarcodeWhereInput = {},
): Prisma.VariantBarcodeWhereInput {
  return {
    AND: [where, { NOT: { value: { startsWith: KIT_MARKER_BARCODE_PREFIX } } }],
  }
}

/**
 * Probable mixed kit from the product / variant title.
 * Same-product « 2 pièces » quantity offers are handled separately (Offres).
 */
const KIT_TITLE_RE =
  /(?:\+|\&|\bcoffret\b|\bkit\b|\bbundle\b|\bpack\s*mixte\b)/i

export function titleLooksLikeKit(...parts: Array<string | null | undefined>): boolean {
  const text = parts.filter(Boolean).join(' ').trim()
  if (!text) return false
  return KIT_TITLE_RE.test(text)
}
