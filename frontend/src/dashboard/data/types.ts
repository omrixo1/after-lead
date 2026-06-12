/** Contrat catalogue marchand — prix en TND décimal (39 = 39,000 DT). */
export type ProductStatus = 'active' | 'draft'

export type StorefrontProductOrigin = 'native' | 'linked'

export type Product = {
  id: string
  websiteId: string
  title: string
  price: number
  compareAtPrice?: number
  currency: 'TND'
  images: string[]
  inStock: boolean
  stockQty?: number
  collectionIds: string[]
  status: ProductStatus
  handle: string
  origin: StorefrontProductOrigin
  externalChannelLabels?: string[]
  externalStockNotAutoSynced?: boolean
  updatedAt: string
}

export type Collection = {
  id: string
  title: string
  handle: string
  parentId?: string | null
  productIds: string[]
  productCount?: number
  childCount?: number
  updatedAt: string
  children?: Collection[]
}

export type WebsiteStatus = 'draft' | 'published'

export type Website = {
  id: string
  name: string
  subdomain: string
  status: WebsiteStatus
  theme?: Record<string, unknown>
  updatedAt: string
}

export type StorePageType = 'system' | 'landing'
export type StorePageStatus = 'draft' | 'published'

export type StorePage = {
  id: string
  websiteId: string
  name: string
  type: StorePageType
  systemKey?: 'home' | 'product' | 'cart' | 'collection'
  slug: string
  status: StorePageStatus
  updatedAt: string
}

/** Contenu persisté d’une page — sections uniquement (theme sur Website). */
export type PageEditorContent = {
  sections: Array<{
    id: string
    type: string
    props: Record<string, unknown>
    blocks: Array<{ id: string; type: string; props: Record<string, unknown> }>
  }>
}

export type DashboardMockStore = {
  schemaVersion?: number
  products: Product[]
  collections: Collection[]
  websites: Website[]
  pages: StorePage[]
  pageContents: Record<string, PageEditorContent>
  /** Thème global par site (miroir Website.theme backend). */
  websiteThemes: Record<string, Record<string, unknown>>
}
