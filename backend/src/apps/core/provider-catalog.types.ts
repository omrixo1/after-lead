/**
 * Types génériques catalogue / inventaire / locations — aucun provider nommé.
 * Les adaptateurs exposent ces formes via AppAdapter.
 */

export type ExternalLocation = {
  id: string
  /** Id legacy / alternatif pour matching souple (ex. digits only). */
  legacyId: string | null
  name: string
  address: string | null
  address1: string | null
  city: string | null
  province: string | null
  isActive: boolean
}

export type NormalizedCatalogVariant = {
  externalProductId: string
  externalVariantId: string
  inventoryItemId: string | null
  title: string
  productTitle: string
  sku: string | null
  barcode: string | null
  price: number | null
  costPrice: number | null
  imageUrl: string | null
  inventoryTracked: boolean
  requiresShipping: boolean
  /** Quantité on-hand totale (tous emplacements) si connue. */
  onHand: number | null
  /** Quantités par externalLocationId. */
  onHandByLocation?: Record<string, number>
  status?: string
}

export type NormalizedCatalogProduct = {
  externalProductId: string
  title: string
  imageUrl: string | null
  status: string
  variants: NormalizedCatalogVariant[]
}

export type InventoryLevelSnapshot = {
  inventoryItemId: string
  externalLocationId: string | null
  available: number | null
}

export type CatalogSyncOptions = {
  /** Importer aussi les quantités stock du canal. */
  importChannelStock?: boolean
}

export type CatalogSyncResult = {
  productsUpserted: number
  variantsUpserted: number
  mappingsUpserted: number
  stockUpdated?: number
}
