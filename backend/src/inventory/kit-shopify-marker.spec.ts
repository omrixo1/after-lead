import {
  KIT_IGNORE_BARCODE_PREFIX,
  KIT_MARKER_BARCODE_PREFIX,
  KIT_PENDING_BARCODE_PREFIX,
  KIT_SHOPIFY_BARCODE_PREFIX,
  excludeKitMarkerBarcodes,
  isKitIgnoreBarcode,
  isKitMarkerBarcode,
  isKitPendingBarcode,
  isKitShopifyBarcode,
  kitIgnoreBarcode,
  kitPendingBarcode,
  kitShopifyBarcode,
} from './kit-shopify-marker'

describe('kit marker barcodes', () => {
  it('builds prefixed values', () => {
    expect(kitShopifyBarcode('abc')).toBe(`${KIT_SHOPIFY_BARCODE_PREFIX}abc`)
    expect(kitPendingBarcode('abc')).toBe(`${KIT_PENDING_BARCODE_PREFIX}abc`)
    expect(kitIgnoreBarcode('abc')).toBe(`${KIT_IGNORE_BARCODE_PREFIX}abc`)
  })

  it('detects any al:kit: marker (and specific kinds)', () => {
    expect(isKitMarkerBarcode('al:kit:shopify:x')).toBe(true)
    expect(isKitMarkerBarcode('al:kit:pending:x')).toBe(true)
    expect(isKitMarkerBarcode('al:kit:ignore:x')).toBe(true)
    expect(isKitMarkerBarcode('6190123456789')).toBe(false)
    expect(isKitMarkerBarcode(null)).toBe(false)
    expect(isKitShopifyBarcode(kitShopifyBarcode('v1'))).toBe(true)
    expect(isKitPendingBarcode(kitPendingBarcode('v1'))).toBe(true)
    expect(isKitIgnoreBarcode(kitIgnoreBarcode('v1'))).toBe(true)
  })

  it('excludeKitMarkerBarcodes ANDs NOT startsWith for Prisma where', () => {
    expect(excludeKitMarkerBarcodes({ tenantId: 't1', variantId: 'v1' })).toEqual({
      AND: [
        { tenantId: 't1', variantId: 'v1' },
        { NOT: { value: { startsWith: KIT_MARKER_BARCODE_PREFIX } } },
      ],
    })
    expect(excludeKitMarkerBarcodes()).toEqual({
      AND: [{}, { NOT: { value: { startsWith: KIT_MARKER_BARCODE_PREFIX } } }],
    })
  })
})
