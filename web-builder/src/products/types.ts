/**
 * Contrat catalogue — forme attendue de l'API After Lead (dashboard ERP).
 * Le builder ne stocke que des références (ProductQuery) ; ces types décrivent
 * ce que productSource.ts doit retourner après hydratation.
 *
 * Prix en millimes (entier) : 39 000 millimes = 39,000 DT (3 décimales TND).
 */
export type Product = {
  id: string
  title: string
  /** Prix en millimes — évite les erreurs float sur 3 décimales TND */
  price: number
  compareAtPrice?: number
  currency: 'TND'
  image: string
  images?: string[]
  inStock: boolean
  stockQty?: number
  collectionIds: string[]
  handle: string
}

export type Collection = {
  id: string
  title: string
  handle: string
  productIds: string[]
  parentId?: string | null
}

/** Référence stockée dans le builder — jamais de données produit inline. */
export type ProductQuery = {
  source: 'collection' | 'manual'
  collectionId?: string
  productIds?: string[]
  limit: number
  /** Si true et collection parente : inclut les produits des sous-catégories. */
  includeSubcollections?: boolean
}
