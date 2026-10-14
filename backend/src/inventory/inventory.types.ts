export type OrderLineMappingStatus = 'MAPPED' | 'UNMAPPED'

export type StoredOrderLine = {
  externalProductId?: string
  externalVariantId?: string
  sku?: string
  title: string
  variantTitle?: string
  quantity: number
  unitPrice: number
  imageUrl?: string
  variantId?: string | null
  mappingStatus?: OrderLineMappingStatus
}

export type CatalogVariantInput = {
  externalProductId: string
  externalVariantId: string
  productTitle: string
  variantTitle: string
  description?: string | null
  sku?: string | null
  barcode?: string | null
  price: number
  imageUrl?: string | null
  productImageUrl?: string | null
  weightGrams?: number | null
  inventoryItemId?: string | null
  /** Qty on hand Shopify (optional initial import). */
  shopifyOnHand?: number | null
}

export type StockShortage = {
  variantId: string
  title: string
  sku: string | null
  need: number
  available: number
}
