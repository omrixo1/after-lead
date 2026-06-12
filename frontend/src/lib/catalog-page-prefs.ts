export type CatalogPageTab = 'products' | 'collections'
export type CatalogSortKey = 'price' | 'stock' | 'updated'
export type CatalogCategorySortKey = 'title' | 'updated'
export type CatalogDisplayMode = 'collapsed' | 'expanded'

const STORAGE_KEY = 'erp_catalog_page_prefs_v1'

export type CatalogPagePrefs = {
  tab?: CatalogPageTab
  websiteId?: string
  search?: string
  statusFilter?: 'all' | 'active' | 'draft'
  collectionFilter?: string
  sortKey?: CatalogSortKey
  categorySearch?: string
  categorySort?: CatalogCategorySortKey
  categoryDisplayMode?: CatalogDisplayMode
}

function read(): CatalogPagePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    return JSON.parse(raw) as CatalogPagePrefs
  } catch {
    return {}
  }
}

export function readCatalogPagePrefs(): CatalogPagePrefs {
  return read()
}

export function persistCatalogPagePrefs(partial: Partial<CatalogPagePrefs>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...read(), ...partial }))
  } catch {
    // quota / navigation privée
  }
}
