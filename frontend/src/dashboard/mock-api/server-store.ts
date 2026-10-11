import {
  createInitialStore,
  DEFAULT_WEBSITE_THEME,
  defaultPageContent,
  makeId,
  makeProductHandle,
} from '../data/seed'
import type {
  Collection,
  DashboardMockStore,
  PageEditorContent,
  Product,
  StorePage,
  Website,
} from '../data/types'

let store: DashboardMockStore = createInitialStore()

function touch() {
  /* in-memory only */
}

function clone<T>(value: T): T {
  return structuredClone(value)
}

export function getStoreSnapshot(): DashboardMockStore {
  return clone(store)
}

export function resetStore() {
  store = createInitialStore()
}

function normalizePageContent(raw: unknown): PageEditorContent {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>
    if (Array.isArray(obj.sections)) {
      return { sections: clone(obj.sections) as PageEditorContent['sections'] }
    }
    if (Array.isArray(obj.templates) && obj.templates.length > 0) {
      const first = obj.templates[0] as { sections?: PageEditorContent['sections'] }
      if (Array.isArray(first?.sections)) {
        return { sections: clone(first.sections) }
      }
    }
  }
  return defaultPageContent()
}

function sanitizeStoreSnapshot(next: DashboardMockStore): DashboardMockStore {
  const sanitized = clone(next)
  sanitized.products ??= []
  sanitized.collections ??= []
  sanitized.websites ??= []
  sanitized.pages ??= []
  sanitized.pageContents ??= {}
  sanitized.websiteThemes ??= {}

  for (const page of sanitized.pages) {
    const existing = sanitized.pageContents[page.id]
    sanitized.pageContents[page.id] = normalizePageContent(existing)
  }

  for (const website of sanitized.websites) {
    const theme =
      sanitized.websiteThemes[website.id] ??
      website.theme ??
      clone(DEFAULT_WEBSITE_THEME)
    sanitized.websiteThemes[website.id] = theme
    website.theme = theme
  }

  return sanitized
}

export function replaceStore(next: DashboardMockStore) {
  store = sanitizeStoreSnapshot(next)
  touch()
}

// ——— Products ———

export function listProducts(): Product[] {
  return clone(store.products)
}

export function getProduct(id: string): Product | undefined {
  return clone(store.products.find((p) => p.id === id))
}

function syncProductCollections(productId: string, collectionIds: string[]) {
  for (const col of store.collections) {
    const has = collectionIds.includes(col.id)
    const listed = col.productIds.includes(productId)
    if (has && !listed) col.productIds.push(productId)
    if (!has && listed) col.productIds = col.productIds.filter((id) => id !== productId)
  }
}

export function createProduct(input: Omit<Product, 'id' | 'handle' | 'updatedAt' | 'currency'> & { handle?: string }): Product {
  const product: Product = {
    ...input,
    origin: input.origin ?? 'native',
    id: makeId('prd'),
    currency: 'TND',
    handle: input.handle ?? makeProductHandle(input.title),
    updatedAt: new Date().toISOString(),
  }
  store.products.unshift(product)
  syncProductCollections(product.id, product.collectionIds)
  touch()
  return clone(product)
}

export function updateProduct(id: string, patch: Partial<Product>): Product | null {
  const idx = store.products.findIndex((p) => p.id === id)
  if (idx < 0) return null
  store.products[idx] = {
    ...store.products[idx],
    ...patch,
    id,
    updatedAt: new Date().toISOString(),
  }
  if (patch.collectionIds) {
    syncProductCollections(id, store.products[idx].collectionIds)
  }
  touch()
  return clone(store.products[idx])
}

export function deleteProduct(id: string): boolean {
  const before = store.products.length
  store.products = store.products.filter((p) => p.id !== id)
  for (const col of store.collections) {
    col.productIds = col.productIds.filter((pid) => pid !== id)
  }
  touch()
  return store.products.length < before
}

export function duplicateProduct(id: string): Product | null {
  const src = store.products.find((p) => p.id === id)
  if (!src) return null
  return createProduct({
    ...src,
    title: `${src.title} (copie)`,
    status: 'draft',
    handle: makeProductHandle(`${src.title} copie`),
  })
}

// ——— Collections ———

export function listCollections(): Collection[] {
  return clone(store.collections)
}

export function createCollection(input: {
  title: string
  handle?: string
  parentId?: string | null
  productIds?: string[]
}): Collection {
  if (input.parentId) {
    const parent = store.collections.find((c) => c.id === input.parentId)
    if (!parent) throw new Error('Catégorie parente introuvable.')
    if (parent.parentId) {
      throw new Error('Impossible de créer un 3ᵉ niveau de catégorie.')
    }
  }
  const col: Collection = {
    id: makeId('col'),
    title: input.title,
    handle: input.handle ?? makeProductHandle(input.title),
    parentId: input.parentId ?? null,
    productIds: input.productIds ?? [],
    updatedAt: new Date().toISOString(),
  }
  store.collections.push(col)
  touch()
  return clone(col)
}

export function updateCollection(id: string, patch: Partial<Collection>): Collection | null {
  const idx = store.collections.findIndex((c) => c.id === id)
  if (idx < 0) return null
  if (patch.parentId) {
    const parent = store.collections.find((c) => c.id === patch.parentId)
    if (!parent) throw new Error('Catégorie parente introuvable.')
    if (parent.parentId) throw new Error('Impossible de créer un 3ᵉ niveau de catégorie.')
    const hasChildren = store.collections.some((c) => c.parentId === id)
    if (hasChildren) {
      throw new Error('Une catégorie avec des sous-catégories ne peut pas devenir sous-catégorie.')
    }
  }
  store.collections[idx] = {
    ...store.collections[idx],
    ...patch,
    id,
    updatedAt: new Date().toISOString(),
  }
  touch()
  return clone(store.collections[idx])
}

export function deleteCollection(id: string): boolean {
  const before = store.collections.length
  store.collections = store.collections
    .filter((c) => c.id !== id)
    .map((c) => (c.parentId === id ? { ...c, parentId: null } : c))
  touch()
  return store.collections.length < before
}

// ——— Websites ———

const SUBDOMAIN_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/

function normalizeSubdomainStem(subdomain: string): string {
  let stem = subdomain.toLowerCase().trim()
  while (/-copie(-\d+)?$/.test(stem)) {
    stem = stem.replace(/-copie(-\d+)?$/, '')
  }
  stem = stem.replace(/-+/g, '-').replace(/^-|-$/g, '')
  return stem || 'site'
}

function allocateUniqueSubdomain(fromSubdomain: string): string {
  const stem = normalizeSubdomainStem(fromSubdomain)
  for (let n = 1; n <= 100; n += 1) {
    const candidate = n === 1 ? `${stem}-copie` : `${stem}-copie-${n}`
    if (SUBDOMAIN_PATTERN.test(candidate) && !subdomainTaken(candidate)) {
      return candidate
    }
  }
  const fallback = `${stem}-${Math.random().toString(36).slice(2, 7)}`
  if (SUBDOMAIN_PATTERN.test(fallback) && !subdomainTaken(fallback)) return fallback
  return `${stem}-x${Date.now().toString(36).slice(-4)}`
}

function normalizeSlugStem(slug: string): string {
  let stem = slug.trim() || '/page'
  while (/-copie(-\d+)?$/.test(stem)) {
    stem = stem.replace(/-copie(-\d+)?$/, '')
  }
  return stem || '/page'
}

function slugTakenInWebsite(websiteId: string, slug: string): boolean {
  return store.pages.some((p) => p.websiteId === websiteId && p.slug === slug)
}

function allocateUniquePageSlug(websiteId: string, fromSlug: string): string {
  const stem = normalizeSlugStem(fromSlug)
  for (let n = 1; n <= 100; n += 1) {
    const candidate = n === 1 ? `${stem}-copie` : `${stem}-copie-${n}`
    if (!slugTakenInWebsite(websiteId, candidate)) return candidate
  }
  return `${stem}-copie-${Date.now().toString(36).slice(-4)}`
}

export function listWebsites(): Website[] {
  return clone(store.websites)
}

export function getWebsite(id: string): Website | undefined {
  return clone(store.websites.find((w) => w.id === id))
}

export function createWebsite(input: { name: string; subdomain: string }): Website {
  if (subdomainTaken(input.subdomain)) {
    throw new Error('Subdomain taken')
  }
  const theme = clone(DEFAULT_WEBSITE_THEME)
  const website: Website = {
    id: makeId('web'),
    name: input.name,
    subdomain: input.subdomain,
    status: 'draft',
    theme,
    updatedAt: new Date().toISOString(),
  }
  store.websites.unshift(website)
  store.websiteThemes[website.id] = theme
  const systemKeys = ['home', 'product', 'cart', 'collection'] as const
  for (const key of systemKeys) {
    const page: StorePage = {
      id: `page-${website.id}-${key}`,
      websiteId: website.id,
      name: key === 'home' ? 'Accueil' : key === 'product' ? 'Produit' : key === 'cart' ? 'Panier' : 'Collection',
      type: 'system',
      systemKey: key,
      slug: key === 'home' ? '/' : `/${key}`,
      status: 'draft',
      updatedAt: new Date().toISOString(),
    }
    store.pages.push(page)
    store.pageContents[page.id] = defaultPageContent(input.name)
  }
  touch()
  return clone(website)
}

export function updateWebsite(id: string, patch: Partial<Website>): Website | null {
  const idx = store.websites.findIndex((w) => w.id === id)
  if (idx < 0) return null
  store.websites[idx] = { ...store.websites[idx], ...patch, id, updatedAt: new Date().toISOString() }
  touch()
  return clone(store.websites[idx])
}

export function deleteWebsite(id: string): boolean {
  const before = store.websites.length
  store.websites = store.websites.filter((w) => w.id !== id)
  const pageIds = store.pages.filter((p) => p.websiteId === id).map((p) => p.id)
  store.pages = store.pages.filter((p) => p.websiteId !== id)
  for (const pid of pageIds) delete store.pageContents[pid]
  delete store.websiteThemes[id]
  touch()
  return store.websites.length < before
}

export function duplicateWebsite(id: string): Website | null {
  const src = store.websites.find((w) => w.id === id)
  if (!src) return null

  const subdomain = allocateUniqueSubdomain(src.subdomain)

  const theme = clone(store.websiteThemes[src.id] ?? src.theme ?? DEFAULT_WEBSITE_THEME)
  const website: Website = {
    id: makeId('web'),
    name: `${src.name} (copie)`,
    subdomain,
    status: 'draft',
    theme,
    updatedAt: new Date().toISOString(),
  }
  store.websites.unshift(website)
  store.websiteThemes[website.id] = theme

  const srcPages = store.pages.filter((p) => p.websiteId === id)
  for (const srcPage of srcPages) {
    const page: StorePage = {
      ...srcPage,
      id: makeId('page'),
      websiteId: website.id,
      status: 'draft',
      updatedAt: new Date().toISOString(),
    }
    store.pages.push(page)
    const content = store.pageContents[srcPage.id]
    store.pageContents[page.id] = normalizePageContent(content)
  }

  touch()
  return clone(website)
}

// ——— Pages ———

export function listPages(websiteId: string): StorePage[] {
  return clone(store.pages.filter((p) => p.websiteId === websiteId))
}

export function getPage(id: string): StorePage | undefined {
  return clone(store.pages.find((p) => p.id === id))
}

export function createLandingPage(websiteId: string, input: { name: string; slug: string }): StorePage {
  const page: StorePage = {
    id: makeId('page'),
    websiteId,
    name: input.name,
    type: 'landing',
    slug: input.slug.startsWith('/') ? input.slug : `/${input.slug}`,
    status: 'draft',
    updatedAt: new Date().toISOString(),
  }
  store.pages.push(page)
  const website = store.websites.find((w) => w.id === websiteId)
  store.pageContents[page.id] = defaultPageContent(website?.name)
  touch()
  return clone(page)
}

export function updatePage(id: string, patch: Partial<StorePage>): StorePage | null {
  const idx = store.pages.findIndex((p) => p.id === id)
  if (idx < 0) return null
  if (store.pages[idx].type === 'system' && patch.slug) {
    delete patch.slug
  }
  store.pages[idx] = { ...store.pages[idx], ...patch, id, updatedAt: new Date().toISOString() }
  touch()
  return clone(store.pages[idx])
}

export function deletePage(id: string): boolean {
  const page = store.pages.find((p) => p.id === id)
  if (!page || page.type === 'system') return false
  store.pages = store.pages.filter((p) => p.id !== id)
  delete store.pageContents[id]
  touch()
  return true
}

export function duplicatePage(id: string): StorePage | null {
  const src = store.pages.find((p) => p.id === id)
  if (!src) return null
  const page: StorePage = {
    ...src,
    id: makeId('page'),
    name: `${src.name} (copie)`,
    type: 'landing',
    systemKey: undefined,
    slug: allocateUniquePageSlug(src.websiteId, src.slug),
    status: 'draft',
    updatedAt: new Date().toISOString(),
  }
  store.pages.push(page)
  const srcContent = store.pageContents[id]
  store.pageContents[page.id] = normalizePageContent(srcContent)
  touch()
  return clone(page)
}

export function getPageContent(pageId: string): PageEditorContent | null {
  const content = store.pageContents[pageId]
  return content ? normalizePageContent(content) : null
}

export function getWebsiteTheme(websiteId: string): Record<string, unknown> {
  return clone(
    store.websiteThemes[websiteId] ??
      store.websites.find((w) => w.id === websiteId)?.theme ??
      DEFAULT_WEBSITE_THEME,
  )
}

export function saveWebsiteTheme(websiteId: string, theme: Record<string, unknown>): boolean {
  if (!store.websites.some((w) => w.id === websiteId)) return false
  const next = clone(theme)
  store.websiteThemes[websiteId] = next
  const idx = store.websites.findIndex((w) => w.id === websiteId)
  if (idx >= 0) store.websites[idx].theme = next
  touch()
  return true
}

export function savePageContent(pageId: string, content: PageEditorContent): boolean {
  if (!store.pages.some((p) => p.id === pageId)) return false
  store.pageContents[pageId] = normalizePageContent(content)
  const pageIdx = store.pages.findIndex((p) => p.id === pageId)
  if (pageIdx >= 0) {
    store.pages[pageIdx].updatedAt = new Date().toISOString()
  }
  touch()
  return true
}

export function subdomainTaken(subdomain: string, exceptId?: string): boolean {
  return store.websites.some(
    (w) => w.subdomain === subdomain && w.id !== exceptId,
  )
}
