import * as mockStore from '@/dashboard/mock-api/server-store'
import { scheduleMockStoreSync } from '@/dashboard/mock-api/mock-store-sync'
import { buildQuery, dashboardFetch } from '@/dashboard/lib/dashboard-fetch'
import { coercePrice } from '@/dashboard/lib/formatPrice'
import { productStatusFromApi, productStatusToApi } from '@/dashboard/lib/status-mappers'
import { type CursorPage, useMockSources } from '@/dashboard/lib/source-config'
import type { Collection, Product } from '@/dashboard/data/types'
import { ApiError } from '@/lib/api'

export type OpeningStockByWarehouseInput = {
  warehouseId: string
  qty: number
}

export type CreateNativeInventoryInput = {
  designation?: string
  sku?: string
  openingQty: number
  warehouseId?: string
  openingStockByWarehouse?: OpeningStockByWarehouseInput[]
}

export type ProductInput = Omit<Product, 'id' | 'handle' | 'updatedAt' | 'currency'> & {
  handle?: string
  websiteId: string
  /** Mode lien — article inventaire natif existant. */
  inventoryItemId?: string
  /** Mode création native — provisionne inventaire + fiche vitrine. */
  createInventory?: CreateNativeInventoryInput
}

export type InventoryPickerItem = {
  id: string
  designation: string
  sku: string | null
  stockQty: number
  inStock: boolean
  alreadyListed: boolean
  suggestedSalePrice?: number | null
  externalChannelLabels?: string[]
  externalStockNotAutoSynced?: boolean
}

export type ListProductsParams = {
  websiteId?: string
  cursor?: string
  limit?: number
  q?: string
  status?: Product['status'] | 'all'
  collectionId?: string
}

export type ListCollectionsParams = {
  cursor?: string
  limit?: number
  q?: string
  tree?: boolean
}

export type ListInventoryParams = {
  websiteId?: string
  cursor?: string
  limit?: number
  q?: string
}

type ApiProduct = {
  id: string
  websiteId: string
  title: string
  handle: string
  salePrice: number | string
  compareAtPrice?: number | string | null
  currency: string
  images: string[]
  inStock: boolean
  stockQty: number
  collectionIds: string[]
  status: string
  origin?: string
  externalChannelLabels?: string[]
  externalStockNotAutoSynced?: boolean
  updatedAt: string
}

function mapProductOrigin(raw?: string): Product['origin'] {
  return raw?.toUpperCase() === 'NATIVE' ? 'native' : 'linked'
}

type ApiCollection = {
  id: string
  title: string
  handle: string
  parentId?: string | null
  productIds: string[]
  productCount?: number
  childCount?: number
  updatedAt: string
  children?: ApiCollection[]
}

function mapProduct(row: ApiProduct): Product {
  return {
    id: row.id,
    websiteId: row.websiteId,
    title: row.title,
    handle: row.handle,
    price: coercePrice(row.salePrice),
    compareAtPrice:
      row.compareAtPrice != null ? coercePrice(row.compareAtPrice) : undefined,
    currency: 'TND',
    images: row.images ?? [],
    inStock: row.inStock,
    stockQty: row.stockQty,
    collectionIds: row.collectionIds ?? [],
    status: productStatusFromApi(row.status),
    origin: mapProductOrigin(row.origin),
    externalChannelLabels: row.externalChannelLabels,
    externalStockNotAutoSynced: row.externalStockNotAutoSynced,
    updatedAt: row.updatedAt,
  }
}

function mapCollection(row: ApiCollection): Collection {
  return {
    id: row.id,
    title: row.title,
    handle: row.handle,
    parentId: row.parentId ?? null,
    productIds: row.productIds ?? [],
    productCount: row.productCount ?? row.productIds?.length ?? 0,
    childCount: row.childCount ?? 0,
    updatedAt: row.updatedAt,
    children: row.children?.map(mapCollection),
  }
}

/** Aplatit une réponse API `tree=1` en liste avec parentId. */
export function flattenCollections(nodes: Collection[]): Collection[] {
  const out: Collection[] = []
  const walk = (list: Collection[]) => {
    for (const node of list) {
      const { children, ...rest } = node
      out.push(rest)
      if (children?.length) walk(children)
    }
  }
  walk(nodes)
  return out
}

function apiErrorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  return 'Erreur inattendue'
}

async function syncProductCollections(
  productId: string,
  nextIds: string[],
  prevIds: string[],
): Promise<void> {
  const next = new Set(nextIds)
  const prev = new Set(prevIds)
  const toAssign = [...next].filter((id) => !prev.has(id))
  const toUnassign = [...prev].filter((id) => !next.has(id))

  const byCollection = new Map<string, { assign: string[]; unassign: string[] }>()
  for (const collectionId of toAssign) {
    const bucket = byCollection.get(collectionId) ?? { assign: [], unassign: [] }
    bucket.assign.push(productId)
    byCollection.set(collectionId, bucket)
  }
  for (const collectionId of toUnassign) {
    const bucket = byCollection.get(collectionId) ?? { assign: [], unassign: [] }
    bucket.unassign.push(productId)
    byCollection.set(collectionId, bucket)
  }

  await Promise.all(
    [...byCollection.entries()].map(([collectionId, body]) =>
      dashboardFetch<ApiCollection>(`/storefront/collections/${collectionId}/products`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    ),
  )
}

async function syncCollectionProducts(
  collectionId: string,
  nextIds: string[],
  prevIds: string[],
): Promise<void> {
  const next = new Set(nextIds)
  const prev = new Set(prevIds)
  const assign = [...next].filter((id) => !prev.has(id))
  const unassign = [...prev].filter((id) => !next.has(id))
  if (assign.length === 0 && unassign.length === 0) return

  await dashboardFetch<ApiCollection>(`/storefront/collections/${collectionId}/products`, {
    method: 'POST',
    body: JSON.stringify({ assign, unassign }),
  })
}

async function fetchAllProducts(): Promise<Product[]> {
  const items: Product[] = []
  let cursor: string | undefined
  do {
    const page = await listProductsPage({ cursor, limit: 100 })
    items.push(...page.data)
    cursor = page.nextCursor ?? undefined
    if (!page.hasMore) break
  } while (cursor)
  return items
}

async function fetchAllCollections(): Promise<Collection[]> {
  const items: Collection[] = []
  let cursor: string | undefined
  do {
    const page = await listCollectionsPage({ cursor, limit: 100 })
    items.push(...page.data)
    cursor = page.nextCursor ?? undefined
    if (!page.hasMore) break
  } while (cursor)
  return items
}

export async function listProductsPage(
  params: ListProductsParams = {},
): Promise<CursorPage<Product>> {
  if (useMockSources()) {
    let rows = await mockStore.listProducts()
    const q = params.q?.trim().toLowerCase()
    if (q) rows = rows.filter((p) => p.title.toLowerCase().includes(q))
    if (params.status && params.status !== 'all') {
      rows = rows.filter((p) => p.status === params.status)
    }
    if (params.collectionId) {
      rows = rows.filter((p) => p.collectionIds.includes(params.collectionId!))
    }
    return { data: rows, nextCursor: null, hasMore: false, total: rows.length }
  }

  const suffix = buildQuery({
    websiteId: params.websiteId,
    cursor: params.cursor,
    limit: params.limit ?? 50,
    q: params.q,
    collectionId: params.collectionId,
    status:
      params.status && params.status !== 'all'
        ? productStatusToApi(params.status)
        : undefined,
  })
  const res = await dashboardFetch<CursorPage<ApiProduct>>(`/storefront/products${suffix}`)
  return {
    data: res.data.map(mapProduct),
    nextCursor: res.nextCursor,
    hasMore: res.hasMore,
    total: res.total,
  }
}

export async function listProducts(): Promise<Product[]> {
  if (useMockSources()) return mockStore.listProducts()
  return fetchAllProducts()
}

export async function listCollectionsPage(
  params: ListCollectionsParams = {},
): Promise<CursorPage<Collection>> {
  if (useMockSources()) {
    const rows = await mockStore.listCollections()
    return { data: rows, nextCursor: null, hasMore: false, total: rows.length }
  }

  const suffix = buildQuery({
    cursor: params.cursor,
    limit: params.limit ?? 50,
    q: params.q,
    tree: params.tree ? '1' : undefined,
  })
  const res = await dashboardFetch<CursorPage<ApiCollection>>(`/storefront/collections${suffix}`)
  const mapped = res.data.map(mapCollection)
  return {
    data: params.tree ? flattenCollections(mapped) : mapped,
    nextCursor: res.nextCursor,
    hasMore: res.hasMore,
    total: res.total,
  }
}

export async function listCollections(): Promise<Collection[]> {
  if (useMockSources()) return mockStore.listCollections()
  return fetchAllCollections()
}

export async function listInventoryItemsPage(
  params: ListInventoryParams = {},
): Promise<CursorPage<InventoryPickerItem>> {
  if (useMockSources()) {
    return { data: [], nextCursor: null, hasMore: false, total: 0 }
  }

  const suffix = buildQuery({
    websiteId: params.websiteId,
    cursor: params.cursor,
    limit: params.limit ?? 50,
    q: params.q,
  })
  return dashboardFetch<CursorPage<InventoryPickerItem>>(`/storefront/inventory-items${suffix}`)
}

export async function getProduct(id: string): Promise<Product | null> {
  if (useMockSources()) return mockStore.getProduct(id) ?? null
  try {
    const row = await dashboardFetch<ApiProduct>(`/storefront/products/${id}`)
    return mapProduct(row)
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null
    throw new Error(apiErrorMessage(err))
  }
}

export async function createProduct(input: ProductInput): Promise<Product> {
  if (useMockSources()) {
    const product = mockStore.createProduct(input)
    scheduleMockStoreSync()
    return product
  }

  const hasLink = Boolean(input.inventoryItemId?.trim())
  const hasNative = input.createInventory != null
  if (hasLink === hasNative) {
    throw new Error(
      hasLink && hasNative
        ? 'Création invalide : lien inventaire et création native sont mutuellement exclusifs.'
        : 'Indiquez un article inventaire ou créez un produit natif.',
    )
  }

  try {
    const body: Record<string, unknown> = {
      websiteId: input.websiteId,
      title: input.title,
      handle: input.handle,
      salePrice: input.price,
      compareAtPrice: input.compareAtPrice,
      images: input.images,
      status: productStatusToApi(input.status),
    }
    if (hasNative && input.createInventory) {
      body.createInventory = input.createInventory
    } else {
      body.inventoryItemId = input.inventoryItemId!.trim()
    }

    const row = await dashboardFetch<ApiProduct>('/storefront/products', {
      method: 'POST',
      body: JSON.stringify(body),
    })
    const product = mapProduct(row)
    if (input.collectionIds.length > 0) {
      await syncProductCollections(product.id, input.collectionIds, [])
      return (await getProduct(product.id)) ?? product
    }
    return product
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}

export async function updateProduct(id: string, patch: Partial<Product>): Promise<Product> {
  if (useMockSources()) {
    const product = mockStore.updateProduct(id, patch)
    if (!product) throw new Error('Produit introuvable')
    scheduleMockStoreSync()
    return product
  }

  const existing = await getProduct(id)
  if (!existing) throw new Error('Produit introuvable')

  const body: Record<string, unknown> = {}
  if (patch.title !== undefined) body.title = patch.title
  if (patch.handle !== undefined) body.handle = patch.handle
  if (patch.price !== undefined) body.salePrice = patch.price
  if (patch.compareAtPrice !== undefined) body.compareAtPrice = patch.compareAtPrice
  if (patch.images !== undefined) body.images = patch.images
  if (patch.status !== undefined) body.status = productStatusToApi(patch.status)

  try {
    const row = await dashboardFetch<ApiProduct>(`/storefront/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    })
    let product = mapProduct(row)

    if (patch.collectionIds !== undefined) {
      await syncProductCollections(product.id, patch.collectionIds, existing.collectionIds)
      product = (await getProduct(product.id)) ?? product
    }

    return product
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}

export async function deleteProduct(
  id: string,
  options?: { deleteInventory?: boolean },
): Promise<void> {
  if (useMockSources()) {
    mockStore.deleteProduct(id)
    scheduleMockStoreSync()
    return
  }

  const params = new URLSearchParams()
  if (options?.deleteInventory === true) params.set('deleteInventory', 'true')
  const qs = params.toString()
  const path = qs ? `/storefront/products/${id}?${qs}` : `/storefront/products/${id}`

  try {
    await dashboardFetch(path, { method: 'DELETE' })
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}

export async function duplicateProduct(id: string): Promise<Product> {
  if (useMockSources()) {
    const product = mockStore.duplicateProduct(id)
    if (!product) throw new Error('Produit introuvable')
    scheduleMockStoreSync()
    return product
  }

  try {
    const row = await dashboardFetch<ApiProduct>(`/storefront/products/${id}/duplicate`, {
      method: 'POST',
    })
    return mapProduct(row)
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}

export async function createCollection(input: {
  title: string
  handle?: string
  parentId?: string | null
  productIds?: string[]
}): Promise<Collection> {
  if (useMockSources()) {
    const col = mockStore.createCollection(input)
    scheduleMockStoreSync()
    return col
  }

  try {
    const row = await dashboardFetch<ApiCollection>('/storefront/collections', {
      method: 'POST',
      body: JSON.stringify({
        title: input.title,
        handle: input.handle,
        ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
      }),
    })
    if (input.productIds?.length) {
      await syncCollectionProducts(row.id, input.productIds, [])
      const refreshed = await dashboardFetch<ApiCollection>(`/storefront/collections/${row.id}`)
      return mapCollection(refreshed)
    }
    return mapCollection(row)
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}

export async function updateCollection(
  id: string,
  patch: Partial<Collection>,
): Promise<Collection> {
  if (useMockSources()) {
    const col = mockStore.updateCollection(id, patch)
    if (!col) throw new Error('Collection introuvable')
    scheduleMockStoreSync()
    return col
  }

  const existing = await dashboardFetch<ApiCollection>(`/storefront/collections/${id}`).catch(
    () => null,
  )
  if (!existing) throw new Error('Collection introuvable')

  const body: Record<string, unknown> = {}
  if (patch.title !== undefined) body.title = patch.title
  if (patch.handle !== undefined) body.handle = patch.handle
  if (patch.parentId !== undefined) body.parentId = patch.parentId

  try {
    const row = await dashboardFetch<ApiCollection>(`/storefront/collections/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    })

    if (patch.productIds !== undefined) {
      await syncCollectionProducts(id, patch.productIds, existing.productIds ?? [])
      const refreshed = await dashboardFetch<ApiCollection>(`/storefront/collections/${id}`)
      return mapCollection(refreshed)
    }

    return mapCollection(row)
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}

export async function deleteCollection(id: string): Promise<void> {
  if (useMockSources()) {
    mockStore.deleteCollection(id)
    scheduleMockStoreSync()
    return
  }

  try {
    await dashboardFetch(`/storefront/collections/${id}`, { method: 'DELETE' })
  } catch (err) {
    throw new Error(apiErrorMessage(err))
  }
}
