export type OrderLineMappingStatus = 'MAPPED' | 'UNMAPPED' | 'CUSTOM'

export type StoredOrderLine = {
  externalProductId?: string
  externalVariantId?: string
  sku?: string
  title: string
  variantTitle?: string
  quantity: number
  unitPrice: number
  /** Prix catalogue conservé quand la ligne est offerte (commande gratuite). */
  originalUnitPrice?: number
  imageUrl?: string
  variantId?: string | null
  productId?: string | null
  mappingStatus?: OrderLineMappingStatus
  /** Ligne EasySell / custom sans variante canal — n’affecte pas le stock. */
  lineType?: 'PRODUCT' | 'CUSTOM'
  /** false = non physique (carte cadeau / digital) : hors stock et hors expédition. */
  requiresShipping?: boolean
  /** Snapshot catalogue au mapping (titre / image ERP). */
  catalogTitle?: string
  catalogImageUrl?: string
  /** Remise du canal (EasySell / offres de quantité) en % de la valeur brute de la ligne ; suit la quantité. 0 = retirée par l'agent. */
  channelDiscountPct?: number
  /** Nom de la remise côté canal (« QUANTITY DISCOUNT »…), affichage seulement. */
  channelDiscountLabel?: string
  /** Variante canal vendue par N unités (« 2 pièces » → 2) : quantity / unitPrice sont déjà en unités physiques. */
  unitsPerItem?: number
  /** Quantité commandée côté canal (avant × unitsPerItem). */
  channelQuantity?: number
  /** Ligne ajoutée par l'agent depuis « + Ajouter » : même produit qu'une ligne d'origine = upsell, autre produit = cross_sell.
   * Absent = ligne d'origine (canal / saisie). */
  source?: 'upsell' | 'cross_sell'
  /** Pack commercial (Variant.isBundle) — composants figés à la confirmation. */
  isBundle?: boolean
  bundleComponents?: Array<{
    variantId: string
    componentVariantId?: string
    qty: number
    title?: string
    unitCost?: number | null
    free?: boolean
  }>
}

/** États où la commande détient une réservation locale (After Lead). */
/** AT_FULFILLMENT n’est pas réservé : Shipper détient déjà les unités envoyées. */
export const RESERVED_ORDER_STATUSES = ['CONFIRMED', 'PACKING', 'READY_TO_SHIP', 'STORE_PICKUP'] as const
export type ReservedOrderStatus = (typeof RESERVED_ORDER_STATUSES)[number]

export function isReservedStatus(status: string): boolean {
  return (RESERVED_ORDER_STATUSES as readonly string[]).includes(status)
}

export type CatalogVariantInput = {
  externalProductId: string
  externalVariantId: string
  productTitle: string
  variantTitle: string
  description?: string | null
  /**
   * Channel product status (Shopify: ACTIVE | DRAFT | ARCHIVED).
   * Mapped onto Product.status on sync (DRAFT needs ProductStatus.DRAFT — additive migration).
   */
  productStatus?: 'ACTIVE' | 'DRAFT' | 'ARCHIVED' | null
  sku?: string | null
  barcode?: string | null
  price: number
  /** Coût unitaire canal (Shopify unitCost) — sinon null. */
  costPrice?: number | null
  imageUrl?: string | null
  productImageUrl?: string | null
  weightGrams?: number | null
  inventoryItemId?: string | null
  /** false si inventaire non suivi côté canal. */
  inventoryTracked?: boolean
  /** Shopify inventoryPolicy: CONTINUE allows selling at 0. */
  inventoryPolicy?: 'DENY' | 'CONTINUE' | null
  /** false = digital / gift card / pas d’expédition. */
  requiresShipping?: boolean
  /** Qty available Shopify (somme locations) — import seulement si demandé. */
  channelOnHand?: number | null
  /** Shopify native bundle parent (ProductVariant.requiresComponents). */
  requiresComponents?: boolean
  /** Shopify ProductVariant.productVariantComponents → external variant ids. */
  bundleComponents?: Array<{ externalVariantId: string; qty: number }>
}

/** Map a channel product status onto After Lead ProductStatus (ACTIVE | DRAFT | ARCHIVED). */
export function mapChannelProductStatus(
  status: CatalogVariantInput['productStatus'],
): 'ACTIVE' | 'DRAFT' | 'ARCHIVED' {
  const s = String(status ?? 'ACTIVE').toUpperCase()
  if (s === 'ARCHIVED') return 'ARCHIVED'
  if (s === 'DRAFT') return 'DRAFT'
  return 'ACTIVE'
}

/**
 * Affichage « suivi » inventaire.
 * After Lead owns stock: every physical variant is tracked (Shopify `inventoryTracked` is ignored).
 * Channel mode: « Non suivi » only when Shopify tracking is off AND there is no local level.
 */
export function isInventoryDisplayTracked(args: {
  inventoryTracked?: boolean | null
  hasLocalLevel: boolean
  mappedToMaster?: boolean
  /** True when stockSourceMode is After Lead (not CHANNEL). */
  afterLeadSource?: boolean
}): boolean {
  if (args.afterLeadSource) return true
  if (args.hasLocalLevel) return true
  if (args.inventoryTracked === false) return false
  return args.mappedToMaster !== false
}

export type StockShortage = {
  variantId: string
  title: string
  sku: string | null
  need: number
  available: number
}

/** Message drawer / UI pour commandes AWAITING_STOCK. */
export function formatStockHoldReason(shortages: StockShortage[]): string {
  if (!shortages.length) return 'En attente de stock'
  const parts = shortages.map(
    (s) => `${s.title} : ${s.available} dispo, ${s.need} demandé${s.need > 1 ? 's' : ''}`,
  )
  return parts.join(' · ')
}

/**
 * Disponible unique — After Lead : onHand − reserved − compartiments ;
 * Boutique : stock boutique (onHand miroir) − nos réservations locales pour
 * les commandes confirmées non expédiées. Même règle que le miroir Shipper :
 * le stock externe moins l’engagé chez nous, pour ne jamais survendre
 * pendant que la boutique affiche encore l’ancienne quantité.
 * À utiliser partout (pick, UI, levelsForVariants).
 */
export function availableOf(
  level: {
    onHand: number
    reserved: number
    qualityControl?: number
    damaged?: number
    safetyStock?: number
  },
  channelMode: boolean,
): number {
  if (channelMode) return level.onHand - level.reserved
  // Disponible = Physique − Engagé − Contrôle qualité − Endommagé − Sécurité.
  return (
    level.onHand -
    level.reserved -
    (level.qualityControl ?? 0) -
    (level.damaged ?? 0) -
    (level.safetyStock ?? 0)
  )
}

/** Disponible à la vente d’un niveau (compartiments déduits). */
export function availableBucketOf(level: {
  onHand: number
  reserved: number
  qualityControl?: number
  damaged?: number
  safetyStock?: number
}): number {
  return availableOf(level, false)
}
