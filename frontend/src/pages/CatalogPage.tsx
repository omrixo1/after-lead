import {
  ChevronDown,
  ChevronRight,
  Copy,
  CornerDownRight,
  FolderOpen,
  Loader2,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { StorefrontProductImage } from '@/components/storefront/StorefrontProductImage'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { SimpleModal } from '@/dashboard/components/SimpleModal'
import {
  ProductFormSheet,
  type ProductFormValues,
} from '@/dashboard/components/ProductFormSheet'
import {
  createCollection,
  createProduct,
  deleteCollection,
  deleteProduct,
  duplicateProduct,
  listCollectionsPage,
  listProductsPage,
  updateCollection,
  updateProduct,
} from '@/dashboard/data/catalogSource'
import { listWebsites } from '@/dashboard/data/websitesSource'
import type { Collection, Product, Website } from '@/dashboard/data/types'
import {
  buildCollectionTree,
  collectionBreadcrumb,
  filterCollectionTree,
  flattenCollectionTree,
  inferCollectionKind,
  inferKindFromParent,
  kindHierarchyHint,
  kindLabel,
  parentOptionsForKind,
  sortCollectionTree,
  type CollectionKind,
  type CollectionTreeNode,
} from '@/dashboard/lib/collection-tree'
import { formatPrice } from '@/dashboard/lib/formatPrice'
import {
  readCatalogListCache,
  writeCatalogListCache,
} from '@/lib/catalog-list-cache'
import {
  persistCatalogPagePrefs,
  readCatalogPagePrefs,
} from '@/lib/catalog-page-prefs'
import { academyCard } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'
import {
  CatalogCategoriesSkeleton,
  CatalogProductsTableSkeleton,
} from '@/pages/catalog/CatalogPageSkeleton'

type SortKey = 'price' | 'stock' | 'updated'
type CategorySortKey = 'title' | 'updated'

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function stockBadge(product: Product) {
  if (!product.inStock) {
    return <Badge variant="outline" className="text-destructive">Rupture</Badge>
  }
  if (product.stockQty != null) {
    return <Badge variant="secondary">{product.stockQty} en stock</Badge>
  }
  return <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">En stock</Badge>
}

const initialPrefs = readCatalogPagePrefs()

export function CatalogPage() {
  const [tab, setTab] = useState<'products' | 'collections'>(initialPrefs.tab ?? 'products')
  const [products, setProducts] = useState<Product[]>([])
  const [collections, setCollections] = useState<Collection[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [listError, setListError] = useState<string | null>(null)
  const [productsCursor, setProductsCursor] = useState<string | null>(null)
  const [productsHasMore, setProductsHasMore] = useState(false)
  const [productsTotal, setProductsTotal] = useState(0)
  const [collectionsCursor, setCollectionsCursor] = useState<string | null>(null)
  const [collectionsHasMore, setCollectionsHasMore] = useState(false)
  const [search, setSearch] = useState(initialPrefs.search ?? '')
  const [debouncedSearch, setDebouncedSearch] = useState(initialPrefs.search ?? '')
  const [statusFilter, setStatusFilter] = useState<'all' | Product['status']>(
    initialPrefs.statusFilter ?? 'all',
  )
  const [collectionFilter, setCollectionFilter] = useState<string>(
    initialPrefs.collectionFilter ?? 'all',
  )
  const [sortKey, setSortKey] = useState<SortKey>(initialPrefs.sortKey ?? 'updated')
  const [sheetOpen, setSheetOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [colModalOpen, setColModalOpen] = useState(false)
  const [editingCollection, setEditingCollection] = useState<Collection | null>(null)
  const [colTitle, setColTitle] = useState('')
  const [colParentId, setColParentId] = useState('')
  const [colProductIds, setColProductIds] = useState<string[]>([])
  const [colProductSearch, setColProductSearch] = useState('')
  const [colKind, setColKind] = useState<CollectionKind>('main')
  const [colParentLocked, setColParentLocked] = useState(false)
  const [categorySearch, setCategorySearch] = useState(initialPrefs.categorySearch ?? '')
  const [categorySort, setCategorySort] = useState<CategorySortKey>(
    initialPrefs.categorySort ?? 'title',
  )
  const [categoryDisplayMode, setCategoryDisplayMode] = useState<'collapsed' | 'expanded'>(
    initialPrefs.categoryDisplayMode ?? 'collapsed',
  )
  const [expandedById, setExpandedById] = useState<Record<string, boolean>>({})
  const [websites, setWebsites] = useState<Website[]>([])
  const [websiteId, setWebsiteId] = useState(initialPrefs.websiteId ?? '')
  const listSnapshotRef = useRef({ products: 0, collections: 0 })
  const categoryDisplayHydratedRef = useRef(false)

  useEffect(() => {
    listSnapshotRef.current = { products: products.length, collections: collections.length }
  }, [products.length, collections.length])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 400)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    persistCatalogPagePrefs({
      tab,
      websiteId,
      search,
      statusFilter,
      collectionFilter,
      sortKey,
      categorySearch,
      categorySort,
      categoryDisplayMode,
    })
  }, [
    tab,
    websiteId,
    search,
    statusFilter,
    collectionFilter,
    sortKey,
    categorySearch,
    categorySort,
    categoryDisplayMode,
  ])

  useEffect(() => {
    void listWebsites()
      .then((rows) => {
        setWebsites(rows)
        setWebsiteId((prev) => {
          if (prev && rows.some((w) => w.id === prev)) return prev
          const preferred = initialPrefs.websiteId
          if (preferred && rows.some((w) => w.id === preferred)) return preferred
          return rows[0]?.id ?? ''
        })
      })
      .catch(() => setWebsites([]))
  }, [])

  const writeCache = useCallback(
    (
      snapshot: {
        products: Product[]
        collections: Collection[]
        productsCursor: string | null
        productsHasMore: boolean
        productsTotal: number
        collectionsCursor: string | null
        collectionsHasMore: boolean
      },
    ) => {
      if (!websiteId) return
      writeCatalogListCache({ websiteId, ...snapshot })
    },
    [websiteId],
  )

  useEffect(() => {
    if (!websiteId) {
      setLoading(false)
      return
    }
    const cached = readCatalogListCache(websiteId)
    if (cached) {
      setProducts(cached.products)
      setCollections(cached.collections)
      setProductsCursor(cached.productsCursor)
      setProductsHasMore(cached.productsHasMore)
      setProductsTotal(cached.productsTotal)
      setCollectionsCursor(cached.collectionsCursor)
      setCollectionsHasMore(cached.collectionsHasMore)
      setLoading(false)
    } else {
      setProducts([])
      setCollections([])
      setProductsCursor(null)
      setProductsHasMore(false)
      setProductsTotal(0)
      setCollectionsCursor(null)
      setCollectionsHasMore(false)
      setLoading(true)
    }
  }, [websiteId])

  const reload = useCallback(async () => {
    if (!websiteId) {
      setLoading(false)
      return
    }
    const hasData =
      listSnapshotRef.current.products > 0 || listSnapshotRef.current.collections > 0
    if (hasData) setRefreshing(true)
    else setLoading(true)
    setListError(null)
    try {
      const [p, c] = await Promise.all([
        listProductsPage({
          websiteId,
          limit: 50,
          q: debouncedSearch.trim() || undefined,
          status: statusFilter,
          collectionId: collectionFilter !== 'all' ? collectionFilter : undefined,
        }),
        listCollectionsPage({ limit: 50 }),
      ])
      setProducts(p.data)
      setProductsCursor(p.nextCursor)
      setProductsHasMore(p.hasMore)
      setProductsTotal(p.total)
      setCollections(c.data)
      setCollectionsCursor(c.nextCursor)
      setCollectionsHasMore(c.hasMore)
      writeCache({
        products: p.data,
        collections: c.data,
        productsCursor: p.nextCursor,
        productsHasMore: p.hasMore,
        productsTotal: p.total,
        collectionsCursor: c.nextCursor,
        collectionsHasMore: c.hasMore,
      })
    } catch (e) {
      setListError(e instanceof Error ? e.message : 'Chargement impossible.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [websiteId, debouncedSearch, statusFilter, collectionFilter, writeCache])

  const loadMoreProducts = useCallback(async () => {
    if (!productsHasMore || !productsCursor || loadingMore) return
    setLoadingMore(true)
    try {
      const page = await listProductsPage({
        websiteId,
        cursor: productsCursor,
        limit: 50,
        q: debouncedSearch.trim() || undefined,
        status: statusFilter,
        collectionId: collectionFilter !== 'all' ? collectionFilter : undefined,
      })
      setProducts((prev) => {
        const next = [...prev, ...page.data]
        writeCache({
          products: next,
          collections,
          productsCursor: page.nextCursor,
          productsHasMore: page.hasMore,
          productsTotal,
          collectionsCursor,
          collectionsHasMore,
        })
        return next
      })
      setProductsCursor(page.nextCursor)
      setProductsHasMore(page.hasMore)
    } catch (e) {
      setListError(e instanceof Error ? e.message : 'Chargement impossible.')
    } finally {
      setLoadingMore(false)
    }
  }, [
    productsCursor,
    productsHasMore,
    loadingMore,
    debouncedSearch,
    statusFilter,
    collectionFilter,
    websiteId,
    collections,
    productsTotal,
    collectionsCursor,
    collectionsHasMore,
    writeCache,
  ])

  const loadMoreCollections = useCallback(async () => {
    if (!collectionsHasMore || !collectionsCursor || loadingMore) return
    setLoadingMore(true)
    try {
      const page = await listCollectionsPage({ cursor: collectionsCursor, limit: 50 })
      setCollections((prev) => {
        const next = [...prev, ...page.data]
        writeCache({
          products,
          collections: next,
          productsCursor,
          productsHasMore,
          productsTotal,
          collectionsCursor: page.nextCursor,
          collectionsHasMore: page.hasMore,
        })
        return next
      })
      setCollectionsCursor(page.nextCursor)
      setCollectionsHasMore(page.hasMore)
    } catch (e) {
      setListError(e instanceof Error ? e.message : 'Chargement impossible.')
    } finally {
      setLoadingMore(false)
    }
  }, [
    collectionsCursor,
    collectionsHasMore,
    loadingMore,
    products,
    productsCursor,
    productsHasMore,
    productsTotal,
    writeCache,
  ])

  useEffect(() => {
    void reload()
  }, [reload])

  const collectionById = useMemo(
    () => new Map(collections.map((c) => [c.id, c])),
    [collections],
  )

  const topLevelCollections = useMemo(
    () => collections.filter((c) => !c.parentId),
    [collections],
  )

  const categoryTreeRoots = useMemo(() => {
    const filtered = filterCollectionTree(buildCollectionTree(collections), categorySearch)
    return sortCollectionTree(filtered, categorySort)
  }, [collections, categorySearch, categorySort])

  const applyCategoryDisplayMode = useCallback(
    (mode: 'collapsed' | 'expanded') => {
      const next: Record<string, boolean> = {}
      const walk = (nodes: CollectionTreeNode[]) => {
        for (const node of nodes) {
          if (node.children.length > 0) next[node.col.id] = mode === 'expanded'
          walk(node.children)
        }
      }
      walk(buildCollectionTree(collections))
      setExpandedById(next)
      setCategoryDisplayMode(mode)
    },
    [collections],
  )

  const isCategoryExpanded = useCallback(
    (id: string) => expandedById[id] === true,
    [expandedById],
  )

  const toggleCategoryExpanded = useCallback((id: string) => {
    setExpandedById((prev) => ({
      ...prev,
      [id]: !prev[id],
    }))
  }, [])

  useEffect(() => {
    if (categoryDisplayHydratedRef.current || collections.length === 0) return
    categoryDisplayHydratedRef.current = true
    if (initialPrefs.categoryDisplayMode === 'expanded') {
      applyCategoryDisplayMode('expanded')
    }
  }, [collections.length, applyCategoryDisplayMode])

  useEffect(() => {
    const q = categorySearch.trim()
    if (!q) return
    const roots = filterCollectionTree(buildCollectionTree(collections), categorySearch)
    setExpandedById((prev) => {
      const next = { ...prev }
      let changed = false
      const open = (nodes: CollectionTreeNode[]) => {
        for (const node of nodes) {
          if (next[node.col.id] !== true) {
            next[node.col.id] = true
            changed = true
          }
          open(node.children)
        }
      }
      for (const root of roots) {
        if (next[root.col.id] !== true) {
          next[root.col.id] = true
          changed = true
        }
        open(root.children)
      }
      return changed ? next : prev
    })
  }, [categorySearch, collections])

  const collectionPickerRows = useMemo(
    () => flattenCollectionTree(buildCollectionTree(collections)),
    [collections],
  )

  const filteredColProducts = useMemo(() => {
    const q = colProductSearch.trim().toLowerCase()
    if (!q) return products
    return products.filter((p) => p.title.toLowerCase().includes(q))
  }, [products, colProductSearch])

  const filteredProducts = useMemo(() => {
    let rows = [...products]
    const q = search.trim().toLowerCase()
    if (q) rows = rows.filter((p) => p.title.toLowerCase().includes(q))
    if (statusFilter !== 'all') rows = rows.filter((p) => p.status === statusFilter)
    if (collectionFilter !== 'all') {
      rows = rows.filter((p) => p.collectionIds.includes(collectionFilter))
    }
    rows.sort((a, b) => {
      if (sortKey === 'price') return b.price - a.price
      if (sortKey === 'stock') return (b.stockQty ?? 0) - (a.stockQty ?? 0)
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    })
    return rows
  }, [products, search, statusFilter, collectionFilter, sortKey])

  const openCreate = () => {
    setEditingProduct(null)
    setSheetOpen(true)
  }

  const openEdit = (product: Product) => {
    setEditingProduct(product)
    setSheetOpen(true)
  }

  const handleProductSubmit = async (values: ProductFormValues) => {
    if (!websiteId) throw new Error('Sélectionnez un site vitrine.')
    const base = {
      websiteId,
      title: values.title,
      price: values.price,
      compareAtPrice: values.compareAtPrice,
      images: values.images,
      collectionIds: values.collectionIds,
      status: values.status,
    }
    if (editingProduct) {
      await updateProduct(editingProduct.id, base)
    } else {
      const isNativeCreate = values.creationMode === 'native'
      await createProduct({
        ...base,
        origin: isNativeCreate ? 'native' : 'linked',
        inStock: isNativeCreate
          ? (values.inStock ?? (values.stockQty ?? 0) > 0)
          : (values.inStock ?? true),
        ...(isNativeCreate && values.stockQty != null
          ? {
              stockQty: values.stockQty,
              createInventory: {
                designation: values.designation,
                sku: values.sku,
                openingQty: values.stockQty,
                ...(values.openingStockByWarehouse?.length
                  ? { openingStockByWarehouse: values.openingStockByWarehouse }
                  : values.warehouseId
                    ? { warehouseId: values.warehouseId }
                    : {}),
              },
            }
          : { inventoryItemId: values.inventoryItemId }),
      })
    }
    await reload()
  }

  const handleDuplicate = async (id: string) => {
    await duplicateProduct(id)
    await reload()
  }

  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const handleDelete = (product: Product) => {
    setDeleteTarget(product)
  }

  const closeDeleteDialog = () => {
    if (!deleteBusy) setDeleteTarget(null)
  }

  const confirmDeleteProduct = async (deleteInventory: boolean) => {
    if (!deleteTarget) return
    const removed = deleteTarget
    const productsSnapshot = products
    const totalSnapshot = productsTotal
    setProducts((prev) => prev.filter((p) => p.id !== removed.id))
    setProductsTotal((t) => Math.max(0, t - 1))
    setDeleteTarget(null)
    setDeleteBusy(true)
    try {
      await deleteProduct(removed.id, { deleteInventory })
      writeCache({
        products: productsSnapshot.filter((p) => p.id !== removed.id),
        collections,
        productsCursor,
        productsHasMore,
        productsTotal: Math.max(0, totalSnapshot - 1),
        collectionsCursor,
        collectionsHasMore,
      })
    } catch (e) {
      setProducts(productsSnapshot)
      setProductsTotal(totalSnapshot)
      setListError(e instanceof Error ? e.message : 'Suppression impossible.')
    } finally {
      setDeleteBusy(false)
    }
  }

  const openCollectionModal = (col?: Collection, opts?: { parentId?: string }) => {
    setEditingCollection(col ?? null)
    setColTitle(col?.title ?? '')
    if (col) {
      setColKind(inferCollectionKind(collections, col))
      setColParentId(col.parentId ?? '')
    } else if (opts?.parentId) {
      setColKind(inferKindFromParent(collections, opts.parentId))
      setColParentId(opts.parentId)
    } else {
      setColKind('main')
      setColParentId('')
    }
    setColProductIds(col?.productIds ?? [])
    setColProductSearch('')
    setColParentLocked(Boolean(col?.parentId || opts?.parentId))
    setColModalOpen(true)
  }

  const saveCollection = async () => {
    if (!colTitle.trim()) return
    const parentId = colKind === 'main' ? null : colParentId.trim() || null
    if (colKind !== 'main' && !parentId) return
    if (editingCollection) {
      await updateCollection(editingCollection.id, {
        title: colTitle.trim(),
        parentId,
        productIds: colProductIds,
      })
    } else {
      await createCollection({
        title: colTitle.trim(),
        parentId: parentId || undefined,
        productIds: colProductIds,
      })
    }
    setColModalOpen(false)
    await reload()
  }

  const handleDeleteCollection = async (col: Collection) => {
    const childCount =
      col.childCount ?? collections.filter((c) => c.parentId === col.id).length
    const message =
      childCount > 0
        ? `Supprimer « ${col.title} » ? Les ${childCount} sous-catégorie(s) deviendront des catégories de premier niveau.`
        : `Supprimer la catégorie « ${col.title} » ?`
    if (!window.confirm(message)) return
    const collectionsSnapshot = collections
    const nextCollections = collections.filter((c) => c.id !== col.id)
    setCollections(nextCollections)
    try {
      await deleteCollection(col.id)
      writeCache({
        products,
        collections: nextCollections,
        productsCursor,
        productsHasMore,
        productsTotal,
        collectionsCursor,
        collectionsHasMore,
      })
    } catch (e) {
      setCollections(collectionsSnapshot)
      setListError(e instanceof Error ? e.message : 'Suppression impossible.')
    }
  }

  const toggleColProduct = (productId: string) => {
    setColProductIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId],
    )
  }

  const colParentOptions = useMemo(
    () => parentOptionsForKind(collections, colKind, editingCollection?.id),
    [collections, colKind, editingCollection?.id],
  )

  const renderCategoryChildren = (nodes: CollectionTreeNode[], depth: number) => (
    <ul className={depth === 1 ? 'divide-y' : 'space-y-0 divide-y'}>
      {nodes.map((node) => {
        const col = node.col
        const productCount = col.productCount ?? col.productIds.length
        const canAddChild = depth < 2
        const addChildLabel = depth === 1 ? kindLabel('subsub') : kindLabel('sub')
        const hasNestedChildren = node.children.length > 0
        const expanded = isCategoryExpanded(col.id)

        return (
          <li key={col.id}>
            <div
              className={cn(
                'flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between',
                depth === 1 ? 'px-4' : 'px-4 sm:pl-10',
              )}
            >
              <button
                type="button"
                className={cn(
                  'flex min-w-0 flex-1 items-center gap-1.5 text-left',
                  hasNestedChildren && 'cursor-pointer rounded-md hover:bg-muted/40',
                )}
                onClick={() => hasNestedChildren && toggleCategoryExpanded(col.id)}
                disabled={!hasNestedChildren}
                aria-expanded={hasNestedChildren ? expanded : undefined}
              >
                {hasNestedChildren ? (
                  expanded ? (
                    <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  ) : (
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  )
                ) : (
                  <span className="size-4 shrink-0" aria-hidden />
                )}
                <CornerDownRight
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{col.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {kindLabel(depth === 1 ? 'sub' : 'subsub')} · {productCount} produit
                    {productCount !== 1 ? 's' : ''}
                    {hasNestedChildren
                      ? ` · ${node.children.length} gamme${node.children.length !== 1 ? 's' : ''}`
                      : ''}
                    {' · '}
                    {formatDate(col.updatedAt)}
                  </p>
                </div>
              </button>
              <div className="flex items-center gap-1 self-end sm:self-auto">
                {canAddChild ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1"
                    onClick={() => openCollectionModal(undefined, { parentId: col.id })}
                  >
                    <Plus className="size-3" aria-hidden />
                    {addChildLabel}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => openCollectionModal(col)}
                >
                  Modifier
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  onClick={() => void handleDeleteCollection(col)}
                >
                  Supprimer
                </Button>
              </div>
            </div>
            {hasNestedChildren && expanded ? (
              <div className="border-t bg-muted/10">
                {renderCategoryChildren(node.children, depth + 1)}
              </div>
            ) : null}
          </li>
        )
      })}
    </ul>
  )

  return (
    <div className="w-full space-y-4">
      <article className={cn(academyCard, 'overflow-hidden')}>
        <header className="border-b border-[#E5E7EB]/80 px-5 py-4 dark:border-border/60">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h1 className="text-lg font-semibold">Catalogue produits</h1>
              <p className="text-sm text-muted-foreground">
                {tab === 'products'
                  ? 'Gérez les fiches produits liées à l\u2019inventaire ERP.'
                  : `Organisez la vitrine : ${kindHierarchyHint()}.`}
              </p>
            </div>
            {refreshing ? (
              <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                Actualisation…
              </span>
            ) : null}
          </div>
        </header>

        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <TabsList>
              <TabsTrigger value="products" className="gap-1.5">
                <Package className="size-3.5" aria-hidden />
                Produits
              </TabsTrigger>
              <TabsTrigger value="collections" className="gap-1.5">
                <FolderOpen className="size-3.5" aria-hidden />
                Catégories
              </TabsTrigger>
            </TabsList>
            {tab === 'products' ? (
              <Button
                type="button"
                className="gap-2 self-end bg-[var(--brand-orange)] text-white hover:bg-[var(--brand-orange)]/90 sm:self-auto"
                onClick={openCreate}
              >
                <Plus className="size-4" aria-hidden />
                Nouveau produit
              </Button>
            ) : (
              <Button
                type="button"
                className="gap-2 self-end bg-[var(--brand-orange)] text-white hover:bg-[var(--brand-orange)]/90 sm:self-auto"
                onClick={() => openCollectionModal()}
              >
                <Plus className="size-4" aria-hidden />
                Nouvelle catégorie
              </Button>
            )}
          </div>

          <TabsContent value="products" className="mt-4 space-y-4">
            {listError ? (
              <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {listError}
              </p>
            ) : null}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              {websites.length > 0 ? (
                <select
                  className="h-9 min-w-[10rem] rounded-md border bg-background px-2 text-sm"
                  value={websiteId}
                  onChange={(e) => setWebsiteId(e.target.value)}
                  aria-label="Site vitrine"
                >
                  {websites.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  Créez un site vitrine pour gérer le catalogue.
                </p>
              )}
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="Rechercher par titre…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={collectionFilter}
                onChange={(e) => setCollectionFilter(e.target.value)}
              >
                <option value="all">Toutes les catégories</option>
                {collectionPickerRows.map(({ col, depth }) => (
                  <option key={col.id} value={col.id}>
                    {`${depth > 0 ? '↳ ' : ''}${'  '.repeat(depth)}${col.title}`}
                  </option>
                ))}
              </select>
              <select
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              >
                <option value="all">Tous les statuts</option>
                <option value="active">Actif</option>
                <option value="draft">Brouillon</option>
              </select>
              <select
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={sortKey}
                onChange={(e) => setSortKey(e.target.value as SortKey)}
              >
                <option value="updated">Tri : modifié</option>
                <option value="price">Tri : prix</option>
                <option value="stock">Tri : stock</option>
              </select>
            </div>

            {loading && products.length === 0 ? (
              <CatalogProductsTableSkeleton />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-14" />
                      <TableHead>Titre</TableHead>
                      <TableHead>Prix</TableHead>
                      <TableHead>Stock</TableHead>
                      <TableHead>Catégories</TableHead>
                      <TableHead>Statut</TableHead>
                      <TableHead>Modifié le</TableHead>
                      <TableHead className="w-12" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredProducts.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={8} className="py-12 text-center text-muted-foreground">
                          Aucun produit.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredProducts.map((product) => (
                        <TableRow key={product.id}>
                          <TableCell>
                            {product.images[0] ? (
                              <StorefrontProductImage
                                src={product.images[0]}
                                alt=""
                                className="size-10 rounded object-cover"
                              />
                            ) : (
                              <div className="flex size-10 items-center justify-center rounded bg-muted">
                                <Package className="size-4 text-muted-foreground" />
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="font-medium">
                            <span className="block">{product.title}</span>
                            {product.externalStockNotAutoSynced ? (
                              <span className="mt-1 block text-[10px] font-normal text-amber-700 dark:text-amber-300">
                                Stock pool partagé — l&apos;affichage{' '}
                                {(product.externalChannelLabels ?? []).join(', ') || 'canal externe'}{' '}
                                n&apos;est pas synchronisé automatiquement.
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell>{formatPrice(product.price)}</TableCell>
                          <TableCell>{stockBadge(product)}</TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {product.collectionIds.map((cid) => (
                                <Badge key={cid} variant="outline" className="text-[10px]">
                                  {collectionById.get(cid)?.title ?? cid}
                                </Badge>
                              ))}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={product.status === 'active' ? 'default' : 'secondary'}
                            >
                              {product.status === 'active' ? 'Actif' : 'Brouillon'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {formatDate(product.updatedAt)}
                          </TableCell>
                          <TableCell>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="size-8">
                                  <MoreHorizontal className="size-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => openEdit(product)}>
                                  <Pencil className="size-4" />
                                  Modifier
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => void handleDuplicate(product.id)}>
                                  <Copy className="size-4" />
                                  Dupliquer
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className="text-destructive"
                                  onClick={() => handleDelete(product)}
                                >
                                  <Trash2 className="size-4" />
                                  Supprimer
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            )}
            {!loading && productsHasMore ? (
              <div className="flex justify-center">
                <Button
                  type="button"
                  variant="outline"
                  disabled={loadingMore}
                  onClick={() => void loadMoreProducts()}
                >
                  {loadingMore ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : null}
                  Charger plus ({products.length}/{productsTotal})
                </Button>
              </div>
            ) : null}
          </TabsContent>

          <TabsContent value="collections" className="mt-4 space-y-4">
            {listError ? (
              <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {listError}
              </p>
            ) : null}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              {websites.length > 0 ? (
                <select
                  className="h-9 min-w-[10rem] rounded-md border bg-background px-2 text-sm"
                  value={websiteId}
                  onChange={(e) => setWebsiteId(e.target.value)}
                  aria-label="Site vitrine"
                >
                  {websites.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  Créez un site vitrine pour gérer le catalogue.
                </p>
              )}
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-9"
                  placeholder="Rechercher une catégorie…"
                  value={categorySearch}
                  onChange={(e) => setCategorySearch(e.target.value)}
                />
              </div>
              <select
                className="h-9 min-w-[10rem] rounded-md border bg-background px-2 text-sm"
                value={categoryDisplayMode}
                onChange={(e) =>
                  applyCategoryDisplayMode(e.target.value as 'collapsed' | 'expanded')
                }
                aria-label="Affichage de l'arborescence"
              >
                <option value="collapsed">Affichage : replié</option>
                <option value="expanded">Affichage : déplié</option>
              </select>
              <select
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={categorySort}
                onChange={(e) => setCategorySort(e.target.value as CategorySortKey)}
                aria-label="Trier les catégories"
              >
                <option value="title">Tri : nom</option>
                <option value="updated">Tri : modifié</option>
              </select>
            </div>

            {loading && collections.length === 0 ? (
              <CatalogCategoriesSkeleton />
            ) : collections.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-16 text-center">
                <FolderOpen className="size-10 text-muted-foreground/40" aria-hidden />
                <p className="mt-3 font-medium">Aucune catégorie</p>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  Exemple : Téléphones (catégorie) → iPhones (sous-catégorie) → iPhone 15 Pro
                  (gamme).
                </p>
                <Button
                  type="button"
                  className="mt-4 gap-2 bg-[var(--brand-orange)] text-white hover:bg-[var(--brand-orange)]/90"
                  onClick={() => openCollectionModal()}
                >
                  <Plus className="size-4" aria-hidden />
                  Créer une catégorie
                </Button>
              </div>
            ) : categoryTreeRoots.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">
                Aucune catégorie ne correspond à votre recherche.
              </p>
            ) : (
              <div className="space-y-3">
                {categoryTreeRoots.map((rootNode) => {
                  const parent = rootNode.col
                  const productCount = parent.productCount ?? parent.productIds.length
                  const childCount = parent.childCount ?? rootNode.children.length
                  const hasChildren = rootNode.children.length > 0
                  const expanded = isCategoryExpanded(parent.id)

                  return (
                    <section
                      key={parent.id}
                      className="overflow-hidden rounded-lg border bg-background"
                    >
                      <div
                        className={cn(
                          'flex flex-col gap-3 bg-muted/20 px-4 py-3 sm:flex-row sm:items-center sm:justify-between',
                          hasChildren && expanded ? 'border-b' : '',
                        )}
                      >
                        <button
                          type="button"
                          className={cn(
                            'flex min-w-0 flex-1 items-start gap-2 text-left',
                            hasChildren && 'cursor-pointer rounded-md hover:bg-muted/40',
                          )}
                          onClick={() => hasChildren && toggleCategoryExpanded(parent.id)}
                          disabled={!hasChildren}
                          aria-expanded={hasChildren ? expanded : undefined}
                          aria-label={
                            hasChildren
                              ? expanded
                                ? 'Replier la catégorie'
                                : 'Déplier la catégorie'
                              : undefined
                          }
                        >
                          {hasChildren ? (
                            expanded ? (
                              <ChevronDown
                                className="mt-2 size-4 shrink-0 text-muted-foreground"
                                aria-hidden
                              />
                            ) : (
                              <ChevronRight
                                className="mt-2 size-4 shrink-0 text-muted-foreground"
                                aria-hidden
                              />
                            )
                          ) : (
                            <span className="mt-2 size-4 shrink-0" aria-hidden />
                          )}
                          <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-[var(--brand-orange)]/10 text-[var(--brand-orange)]">
                            <FolderOpen className="size-4" aria-hidden />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-medium">{parent.title}</p>
                            <p className="text-xs text-muted-foreground">
                              {kindLabel('main')} · {productCount} produit
                              {productCount !== 1 ? 's' : ''}
                              {childCount > 0
                                ? ` · ${childCount} sous-catégorie${childCount !== 1 ? 's' : ''}`
                                : ''}
                              {' · '}
                              {formatDate(parent.updatedAt)}
                            </p>
                          </div>
                        </button>
                        <div className="flex shrink-0 items-center gap-1 self-end sm:self-auto">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="gap-1.5"
                            onClick={() => openCollectionModal(undefined, { parentId: parent.id })}
                          >
                            <Plus className="size-3.5" aria-hidden />
                            Sous-catégorie
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="size-8">
                                <MoreHorizontal className="size-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => openCollectionModal(parent)}>
                                <Pencil className="size-4" />
                                Modifier
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive"
                                onClick={() => void handleDeleteCollection(parent)}
                              >
                                <Trash2 className="size-4" />
                                Supprimer
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>

                      {hasChildren && expanded ? (
                        renderCategoryChildren(rootNode.children, 1)
                      ) : !hasChildren ? (
                        <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-muted-foreground">
                          <span>Aucune sous-catégorie pour l&apos;instant.</span>
                          <Button
                            type="button"
                            variant="link"
                            className="h-auto p-0 text-[var(--brand-orange)]"
                            onClick={() => openCollectionModal(undefined, { parentId: parent.id })}
                          >
                            + Ajouter
                          </Button>
                        </div>
                      ) : null}
                    </section>
                  )
                })}
              </div>
            )}
            {!loading && collectionsHasMore ? (
              <div className="flex justify-center pt-4">
                <Button
                  type="button"
                  variant="outline"
                  disabled={loadingMore}
                  onClick={() => void loadMoreCollections()}
                >
                  {loadingMore ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : null}
                  Charger plus
                </Button>
              </div>
            ) : null}
          </TabsContent>
        </Tabs>
      </article>

      <ProductFormSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        collections={collections}
        websiteId={websiteId}
        initial={editingProduct}
        onSubmit={handleProductSubmit}
      />

      <SimpleModal
        open={deleteTarget != null}
        title="Supprimer ce produit ?"
        onClose={closeDeleteDialog}
      >
        {deleteTarget ? (
          <div className="space-y-4">
            {deleteTarget.origin === 'native' ? (
              <>
                <p className="text-sm text-muted-foreground">
                  « {deleteTarget.title} » a été créé avec son propre article inventaire. Que
                  souhaitez-vous supprimer ?
                </p>
                <div className="flex flex-col gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={deleteBusy}
                    onClick={() => void confirmDeleteProduct(false)}
                  >
                    Supprimer la fiche seulement
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={deleteBusy}
                    onClick={() => void confirmDeleteProduct(true)}
                  >
                    Supprimer la fiche et l&apos;article d&apos;inventaire (stock inclus)
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  Seule la fiche vitrine « {deleteTarget.title} » sera supprimée. L&apos;article
                  d&apos;inventaire lié reste dans le module Stock.
                </p>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={closeDeleteDialog}>
                    Annuler
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={deleteBusy}
                    onClick={() => void confirmDeleteProduct(false)}
                  >
                    Supprimer la fiche
                  </Button>
                </div>
              </>
            )}
          </div>
        ) : null}
      </SimpleModal>

      <SimpleModal
        open={colModalOpen}
        title={
          editingCollection
            ? `Modifier — ${kindLabel(inferCollectionKind(collections, editingCollection))}`
            : colKind !== 'main' && colParentId
              ? `Nouvelle ${kindLabel(colKind).toLowerCase()} dans « ${collectionBreadcrumb(collections, colParentId)} »`
              : `Nouvelle ${kindLabel('main').toLowerCase()}`
        }
        onClose={() => setColModalOpen(false)}
      >
        <div className="space-y-4">
          {!editingCollection ? (
            <div className="space-y-2">
              <span className="text-sm font-medium">Type</span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setColKind('main')
                    setColParentId('')
                  }}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                    colKind === 'main'
                      ? 'border-[var(--brand-orange)] bg-[var(--brand-orange)]/10 text-[var(--brand-orange)]'
                      : 'border-border text-muted-foreground hover:bg-muted',
                  )}
                >
                  {kindLabel('main')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setColKind('sub')
                    setColParentId('')
                  }}
                  disabled={topLevelCollections.length === 0}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50',
                    colKind === 'sub'
                      ? 'border-[var(--brand-orange)] bg-[var(--brand-orange)]/10 text-[var(--brand-orange)]'
                      : 'border-border text-muted-foreground hover:bg-muted',
                  )}
                >
                  {kindLabel('sub')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setColKind('subsub')
                    setColParentId('')
                  }}
                  disabled={parentOptionsForKind(collections, 'subsub').length === 0}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50',
                    colKind === 'subsub'
                      ? 'border-[var(--brand-orange)] bg-[var(--brand-orange)]/10 text-[var(--brand-orange)]'
                      : 'border-border text-muted-foreground hover:bg-muted',
                  )}
                >
                  {kindLabel('subsub')}
                </button>
              </div>
            </div>
          ) : null}

          {colKind !== 'main' ? (
            <label className="block space-y-1.5 text-sm">
              <span className="font-medium">
                {colKind === 'sub'
                  ? 'Rattachée à la catégorie'
                  : 'Rattachée à la sous-catégorie'}
              </span>
              {colParentLocked ? (
                <p className="rounded-md border bg-muted/30 px-3 py-2 text-sm">
                  {collectionBreadcrumb(collections, colParentId)}
                </p>
              ) : (
                <select
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                  value={colParentId}
                  onChange={(e) => setColParentId(e.target.value)}
                >
                  <option value="">
                    {colKind === 'sub' ? 'Choisir une catégorie…' : 'Choisir une sous-catégorie…'}
                  </option>
                  {colParentOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {colKind === 'subsub'
                        ? collectionBreadcrumb(collections, c.id)
                        : c.title}
                    </option>
                  ))}
                </select>
              )}
            </label>
          ) : null}

          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">Nom</span>
            <Input
              value={colTitle}
              onChange={(e) => setColTitle(e.target.value)}
              placeholder={
                colKind === 'main'
                  ? 'Ex. Téléphones'
                  : colKind === 'sub'
                    ? 'Ex. iPhones'
                    : 'Ex. iPhone 15 Pro Max'
              }
              autoFocus
            />
          </label>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium">
                Produits dans cette catégorie
                {colProductIds.length > 0 ? (
                  <span className="ml-1 font-normal text-muted-foreground">
                    ({colProductIds.length})
                  </span>
                ) : null}
              </span>
            </div>
            {products.length > 6 ? (
              <Input
                placeholder="Filtrer les produits…"
                value={colProductSearch}
                onChange={(e) => setColProductSearch(e.target.value)}
              />
            ) : null}
            <div className="max-h-44 space-y-1 overflow-y-auto rounded-md border p-2">
              {filteredColProducts.length === 0 ? (
                <p className="px-1 py-2 text-xs text-muted-foreground">
                  {products.length === 0
                    ? 'Aucun produit dans le catalogue.'
                    : 'Aucun produit ne correspond au filtre.'}
                </p>
              ) : (
                filteredColProducts.map((p) => (
                  <label
                    key={p.id}
                    className="flex cursor-pointer items-center gap-2 rounded px-1 py-1.5 text-sm hover:bg-muted/50"
                  >
                    <input
                      type="checkbox"
                      checked={colProductIds.includes(p.id)}
                      onChange={() => toggleColProduct(p.id)}
                      className="size-4 rounded border"
                    />
                    {p.title}
                  </label>
                ))
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Vous pouvez aussi assigner des catégories depuis la fiche produit.
            </p>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setColModalOpen(false)}>
              Annuler
            </Button>
            <Button
              type="button"
              className="bg-[var(--brand-orange)] text-white hover:bg-[var(--brand-orange)]/90"
              disabled={!colTitle.trim() || (colKind !== 'main' && !colParentId)}
              onClick={() => void saveCollection()}
            >
              Enregistrer
            </Button>
          </div>
        </div>
      </SimpleModal>
    </div>
  )
}
