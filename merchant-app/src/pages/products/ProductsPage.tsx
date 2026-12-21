import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import { formatMoney } from '@afterlead/shared'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  EyeOff,
  Filter,
  GitCompareArrows,
  Link2,
  MoreHorizontal,
  Package,
  Plus,
  RefreshCw,
  Search,
  Store,
  Upload,
  X,
} from 'lucide-react'

import {
  AnimatedTabs,
  Button,
  formatBadgeCount,
  MOTION_SPRING,
  SkeletonBar,
  SkeletonTable,
  skeletonBarWidth,
  StatusBadge,
  SurfaceCard,
  toast,
  FilterSelect,
  FilterSelectItem,
  IndexTable as CatalogCompareTable,
  useMotionEnabled,
  type DataTableColumn as UiDataColumn,
} from '@afterlead/ui'

import { canManageApps } from '@/auth/access'
import { BrandChipsList } from '@/components/BrandChipsList'
import { CatalogBodySkeleton } from '@/components/skeletons/page-skeletons'
import { notifyCatalogSynced } from '@/lib/catalog-events'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { useStoreScope } from '@/lib/use-store-scope'
import { useAuth } from '@/auth/auth-context'
import {
  DataTable,
  DataTableCell,
  DataTableRow,
  dt,
  dtFont,
  type DataColumn,
} from '@/components/data-table'
import { VIRTUAL_ROWS_MIN, VirtualTableRows } from '@/components/data-table/virtual-rows'
import { FloatingBar } from '@/components/layout/FloatingBar'
import { ResponsiveHeaderActions } from '@/components/layout/responsive-header-actions'
import { STICKY_SCROLL_ATTR, StickyTableShell, useStickyTableChrome } from '@/components/layout/StickyTableShell'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useInventorySettingsQuery, useOrderSourcesQuery } from '@/lib/config-queries'
import { Switch } from '@/components/ui/switch'
import {
  archiveProduct,
  compareCatalog,
  exportProductsCatalog,
  fetchCategories,
  fetchProductsPage,
  patchProduct,
  syncCatalog,
  type CatalogCompareResult,
  type CategoryRow,
  type ProductListItem,
  type ProductVariantRow,
} from '@/lib/inventory-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { isDefaultVariantTitle } from '@/lib/variant-display'
import { cn } from '@/lib/utils'
import { CreateProductDialog } from '@/pages/products/CreateProductDialog'
import { ImportProductsDialog } from '@/pages/products/ImportProductsDialog'
import { ProductDetailSheet } from '@/pages/products/ProductDetailPage'
import {
  btnGhostIcon,
  btnSecondary,
  CatalogHeaderActions,
  CatalogHeaderCount,
  filterSelect,
} from '@/pages/products/products-ui'

type ViewTab = 'all' | 'active' | 'draft' | 'archived' | 'out' | 'unlinked'
type StockFilter = 'all' | 'low' | 'nosku'

const PRODUCT_ROW_PX = 52

function normalizeProductStatus(status: string): 'ACTIVE' | 'DRAFT' | 'ARCHIVED' {
  const u = status.toUpperCase()
  if (u === 'DRAFT') return 'DRAFT'
  if (u === 'ARCHIVED') return 'ARCHIVED'
  return 'ACTIVE'
}

function statusTone(status: string) {
  const n = normalizeProductStatus(status)
  if (n === 'ACTIVE') return 'success' as const
  if (n === 'DRAFT') return 'info' as const
  return 'neutral' as const
}

function productStatusProgress(status: string) {
  const n = normalizeProductStatus(status)
  if (n === 'ACTIVE') return 'complete' as const
  if (n === 'DRAFT') return 'incomplete' as const
  return 'complete' as const
}

function statusLabel(status: string, t: (key: MessageKey, vars?: Record<string, string | number>) => string) {
  const n = normalizeProductStatus(status)
  if (n === 'ACTIVE') return t('productsUi.status.active')
  if (n === 'DRAFT') return t('productsUi.status.draft')
  return t('productsUi.status.archived')
}

function ProductThumb({ url, label }: { url: string | null; label: string }) {
  const src = url?.trim() || null
  const [phase, setPhase] = useState<'pulse' | 'ready' | 'empty'>(() => (src ? 'pulse' : 'empty'))
  useEffect(() => {
    setPhase(src ? 'pulse' : 'empty')
    if (!src) return
    // Broken or hanging URLs must not pulse forever — fall back to the product icon.
    const t = window.setTimeout(() => {
      setPhase((p) => (p === 'pulse' ? 'empty' : p))
    }, 2500)
    return () => window.clearTimeout(t)
  }, [src])
  return (
    <span className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-neutral-100 dark:bg-white/10">
      {phase === 'pulse' ? (
        <span className="absolute inset-0 animate-pulse bg-neutral-200 dark:bg-white/10" />
      ) : null}
      {src && phase !== 'empty' ? (
        <img
          src={src}
          alt=""
          onLoad={() => setPhase('ready')}
          onError={() => setPhase('empty')}
          className={cn(
            'size-full object-cover transition-opacity duration-200',
            phase === 'ready' ? 'opacity-100' : 'opacity-0',
          )}
        />
      ) : (
        <Package className="size-4 opacity-40" aria-hidden />
      )}
      <span className="sr-only">{label}</span>
    </span>
  )
}

function ChannelLogo({ provider, name }: { provider: string; name: string }) {
  const logoKey = provider === 'google_sheets' ? 'google-sheets' : provider.replace(/_/g, '-')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            'inline-flex size-4 shrink-0 items-center justify-center overflow-hidden rounded-[4px]',
            appLogoBg(logoKey),
          )}
        >
          <img src={appLogoSrc(logoKey)} alt="" className="size-full object-contain" />
        </span>
      </TooltipTrigger>
      <TooltipContent>{name}</TooltipContent>
    </Tooltip>
  )
}

function formatPriceRange(
  p: ProductListItem,
  t?: (key: MessageKey, vars?: Record<string, string | number>) => string,
) {
  const { priceMin, priceMax } = p
  if (priceMin == null) return '—'
  if (priceMax == null || priceMin === priceMax) return formatMoney(priceMin)
  if (t) return t('productsUi.stock.fromPrice', { price: formatMoney(priceMin) })
  return `${formatMoney(priceMin)} – ${formatMoney(priceMax)}`
}

function kitStockLabel(
  avail: number | null | undefined,
  limiting: ProductListItem['kitLimiting'] | ProductVariantRow['kitLimiting'],
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
) {
  const count = avail ?? 0
  const label = t('packs.kitsPossible', { count })
  if (!limiting) return { label, tip: null as string | null }
  return {
    label,
    tip: t('packs.kitsPossibleTip', {
      name: limiting.title,
      available: limiting.available,
      qty: limiting.qty,
    }),
  }
}

function priceMarginTipText(
  p: ProductListItem,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
) {
  const variants = (p.variants ?? []).filter((v) => !v.isQuantityOffer && v.costPrice != null && v.price > 0)
  if (!variants.length) return null
  const ref = variants[0]!
  const margin = Math.round(((ref.price - (ref.costPrice ?? 0)) / ref.price) * 100)
  return t('productsUi.price.marginTip', { cost: formatMoney(ref.costPrice ?? 0), margin })
}

export function ProductsPage() {
  const { t } = useI18n()
  const motionEnabled = useMotionEnabled()
  const navigate = useNavigate()
  const { id: routeProductId } = useParams<{ id?: string }>()
  const [searchParams] = useSearchParams()
  const detailId =
    routeProductId &&
    routeProductId !== 'unmapped' &&
    routeProductId !== 'inventory' &&
    routeProductId !== 'movements' &&
    routeProductId !== 'stock-sync' &&
    routeProductId !== 'categories' &&
    routeProductId !== 'locations' &&
    routeProductId !== 'catalog-sync'
      ? routeProductId
      : null
  const { token, user } = useAuth()
  const canManage = canManageApps(user)

  function openProduct(id: string) {
    navigate(`/app/products/${id}`)
  }

  function closeProduct() {
    navigate('/app/products')
  }

  const queryClient = useQueryClient()
  const queryScope = useQueryScope()

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [qDraft, setQDraft] = useState('')
  const [q, setQ] = useState('')
  const [viewTab, setViewTab] = useState<ViewTab>('active')
  const [stockFilter, setStockFilter] = useState<StockFilter>('all')
  const [connectionId, setConnectionId] = useState('')
  const [boutiqueFilter, setBoutiqueFilter] = useState('')
  const { boutiques } = useStoreScope()
  const [categories, setCategories] = useState<CategoryRow[]>([])
  const [categoryFilter, setCategoryFilter] = useState('')
  const [priceMinDraft, setPriceMinDraft] = useState('')
  const [priceMaxDraft, setPriceMaxDraft] = useState('')
  const [priceMin, setPriceMin] = useState('')
  const [priceMax, setPriceMax] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)

  const [fetchError, setFetchError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const [syncOpen, setSyncOpen] = useState(false)
  const [syncId, setSyncId] = useState('')
  const [importStock, setImportStock] = useState(false)
  const [syncResult, setSyncResult] = useState<{
    products: number
    variants: number
    stockImported: number
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [compareOpen, setCompareOpen] = useState(false)
  const [compareBusy, setCompareBusy] = useState(false)
  const [compare, setCompare] = useState<CatalogCompareResult | null>(null)
  type CompareRow = CatalogCompareResult['rows'][number]
  const compareIssueColumns = useMemo((): Array<UiDataColumn<CompareRow>> => {
    return [
      {
        id: 'product',
        header: t('productsUi.col.product'),
        cell: (r) => (
          <span className="inline-flex max-w-full items-center gap-1.5">
            {r.mismatch || !r.inventoryTracked ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span
                    role="img"
                    tabIndex={0}
                    aria-label={t(r.mismatch ? 'productsUi.compare.mismatches' : 'productsUi.compare.untracked')}
                    className="inline-flex shrink-0"
                  >
                    {r.mismatch ? (
                      <AlertTriangle className="size-3 text-amber-600 dark:text-amber-400" />
                    ) : (
                      <EyeOff className="size-3 text-neutral-400" />
                    )}
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  {t(r.mismatch ? 'productsUi.compare.mismatches' : 'productsUi.compare.untracked')}
                </TooltipContent>
              </Tooltip>
            ) : null}
            <span className="truncate">{r.productTitle}</span>
          </span>
        ),
      },
      {
        id: 'variant',
        header: t('productsUi.compare.col.variant'),
        cell: (r) =>
          r.variantTitle && !isDefaultVariantTitle(String(r.variantTitle)) ? r.variantTitle : '—',
      },
      {
        id: 'shop',
        header: t('productsUi.compare.col.shop'),
        align: 'end',
        cell: (r) =>
          r.inventoryTracked ? (
            (r.shopifyAvailable ?? '—')
          ) : (
            <span className="inline-flex items-center rounded-md bg-neutral-100 px-1.5 py-0.5 text-body-xs text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
              {t('productsUi.untracked')}
            </span>
          ),
      },
      {
        id: 'afterlead',
        header: 'After Lead',
        align: 'end',
        primary: true,
        cell: (r) => r.afterLeadOnHand ?? '—',
      },
      {
        id: 'delta',
        header: 'Δ',
        align: 'end',
        cell: (r) =>
          !r.inventoryTracked ? (
            (r.note ?? '—')
          ) : r.delta == null ? (
            '—'
          ) : r.delta > 0 ? (
            `+${r.delta}`
          ) : (
            r.delta
          ),
      },
    ]
  }, [t])
  const invSettingsQ = useInventorySettingsQuery(token, queryScope)
  const orderSourcesQ = useOrderSourcesQuery(token, queryScope)
  const invSettings = invSettingsQ.data ?? null
  const connections = useMemo(() => {
    const res = orderSourcesQ.data
    if (!res) return [] as Array<{ id: string; name: string; provider: string }>
    return (res.connections ?? [])
      .filter((c) => c.provider === 'shopify' || c.provider === 'woocommerce')
      .map((c) => ({ id: c.id, name: c.name, provider: c.provider }))
  }, [orderSourcesQ.data])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkBusy, setBulkBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      setQ(qDraft.trim())
      setPage(1)
    }, 280)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [qDraft])

  const listQueryFilters = useMemo(() => {
    const status: 'ACTIVE' | 'ARCHIVED' | 'ALL' | 'DRAFT' =
      viewTab === 'archived'
        ? 'ARCHIVED'
        : viewTab === 'draft'
          ? 'DRAFT'
          : viewTab === 'active'
            ? 'ACTIVE'
            : 'ALL'
    return {
      q: q || undefined,
      lowStock: stockFilter === 'low',
      missingSku: stockFilter === 'nosku' || undefined,
      outOfStock: viewTab === 'out',
      unmapped: viewTab === 'unlinked' || undefined,
      connectionId: connectionId || undefined,
      boutiqueId: boutiqueFilter || undefined,
      status,
      categoryId: categoryFilter || undefined,
      page,
      pageSize,
    }
  }, [viewTab, stockFilter, q, connectionId, boutiqueFilter, categoryFilter, page, pageSize])

  const productsQ = useQuery({
    queryKey: queryScope
      ? queryKeys.stock.list(queryScope, { area: 'products-catalog-page', ...listQueryFilters })
      : ['products-catalog', 'disabled'],
    enabled: Boolean(token && queryScope),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    queryFn: async () => {
      if (!token) throw new Error('auth')
      try {
        return await fetchProductsPage(token, listQueryFilters)
      } catch (err) {
        const msg = err instanceof Error ? err.message : t('productsUi.error')
        setFetchError(msg)
        throw err
      }
    },
  })

  const stats = productsQ.data?.stats ?? null
  const pageCount = productsQ.data?.pageCount ?? 1
  const rawItems = productsQ.data?.items ?? []
  const items = useMemo(() => {
    let list = rawItems
    const min = priceMin.trim() ? Number(priceMin) : null
    const max = priceMax.trim() ? Number(priceMax) : null
    if (min != null && !Number.isNaN(min)) {
      list = list.filter((p) => (p.priceMax ?? p.priceMin ?? 0) >= min)
    }
    if (max != null && !Number.isNaN(max)) {
      list = list.filter((p) => (p.priceMin ?? p.priceMax ?? 0) <= max)
    }
    return list
  }, [rawItems, priceMin, priceMax])
  const total = priceMin || priceMax ? items.length : (productsQ.data?.total ?? 0)
  // Scope can lag one frame behind auth — keep the skeleton until the query is enabled
  // and resolved so we never paint empty chrome then swap back to a skeleton.
  const loading = Boolean(token) && (!queryScope || (productsQ.isPending && !productsQ.data))
  const reloading = productsQ.isFetching && Boolean(productsQ.data)

  const visibleIds = useMemo(() => items.map((p) => p.id), [items])
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id))
  const someVisibleSelected = visibleIds.some((id) => selected.has(id))

  useEffect(() => {
    if (stats && queryScope) {
      queryClient.setQueryData(queryKeys.stock.unmappedCount(queryScope), { unmapped: stats.unmapped ?? 0 })
    }
  }, [stats, queryScope, queryClient])

  useEffect(() => {
    setSelected(new Set())
  }, [viewTab, q, stockFilter, connectionId, boutiqueFilter, categoryFilter, priceMin, priceMax, page, pageSize])

  const reload = useCallback(() => {
    void productsQ.refetch()
  }, [productsQ])

  useEffect(() => {
    if (!token) return
    void fetchCategories(token)
      .then((rows) => setCategories(rows.filter((c) => !c.archivedAt)))
      .catch(() => undefined)
  }, [token])

  useEffect(() => {
    if (!syncId && connections[0]) setSyncId(connections[0].id)
  }, [connections, syncId])

  const showCategoryColumn = useMemo(() => items.some((p) => Boolean(p.category)), [items])

  const columns: DataColumn[] = useMemo(() => {
    const cols: DataColumn[] = [
      {
        id: 'select',
        width: '40px',
        header: (
          <input
            type="checkbox"
            checked={allVisibleSelected}
            ref={(el) => {
              if (el) el.indeterminate = someVisibleSelected && !allVisibleSelected
            }}
            onChange={() => {
              setSelected((current) => {
                const next = new Set(current)
                if (allVisibleSelected) for (const id of visibleIds) next.delete(id)
                else for (const id of visibleIds) next.add(id)
                return next
              })
            }}
            aria-label={t('productsUi.selectAll')}
            className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
            onClick={(e) => e.stopPropagation()}
          />
        ),
      },
      { id: 'thumb', header: '', width: '48px' },
      { id: 'product', header: t('productsUi.col.product'), width: '28%' },
      { id: 'status', header: t('productsUi.col.status'), width: '100px' },
      { id: 'inventory', header: t('productsUi.col.inventory'), width: '18%' },
      { id: 'price', header: t('productsUi.col.price'), width: '120px' },
    ]
    if (showCategoryColumn) cols.push({ id: 'category', header: t('products.catalog.col.category'), width: '12%' })
    cols.push({ id: 'brands', header: t('productsUi.col.brands'), width: '16%' })
    cols.push({ id: 'channels', header: t('productsUi.col.channels'), width: '72px' })
    cols.push({ id: 'actions', header: '', width: '48px' })
    return cols
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showCategoryColumn, allVisibleSelected, someVisibleSelected, visibleIds, t])

  function toggleSelected(id: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function runBulk(
    label: string,
    patch: (id: string) => Promise<unknown>,
  ) {
    if (!token || selected.size === 0 || bulkBusy) return
    const ids = [...selected]
    setBulkBusy(true)
    let ok = 0
    let fail = 0
    for (const id of ids) {
      try {
        await patch(id)
        ok += 1
      } catch {
        fail += 1
      }
    }
    setBulkBusy(false)
    setSelected(new Set())
    if (fail === 0) toast.success(t('productsUi.bulkDone', { label, count: ok }))
    else toast.warning(t('productsUi.bulkPartial', { label, ok, failed: fail }))
    void reload()
  }

  function toggleExpand(id: string, e?: React.MouseEvent) {
    e?.stopPropagation()
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function applyKpiFilter(kind: 'products' | StockFilter | 'unmapped' | 'out') {
    setPage(1)
    if (kind === 'products') {
      setViewTab('active')
      setStockFilter('all')
      return
    }
    if (kind === 'unmapped') {
      setViewTab('unlinked')
      setStockFilter('all')
      return
    }
    if (kind === 'low') {
      setViewTab('all')
      setStockFilter('low')
      return
    }
    setViewTab('out')
    setStockFilter('all')
  }

  const stockSourceLabel = invSettings
    ? invSettings.stockSourceMode === 'CHANNEL'
      ? (invSettings.masterConnection?.name ?? t('productsUi.sourceShopFallback'))
      : t('productsUi.source.afterLead')
    : null

  const viewTabCounts = useMemo(
    () => ({
      all: stats?.activeProducts ?? undefined,
      active: stats?.activeProducts ?? undefined,
      draft: stats?.draftProducts,
      archived: stats?.archivedProducts,
      out: stats?.outOfStock ?? undefined,
      unlinked: stats?.unmapped ?? undefined,
    }),
    [stats],
  )

  const filterChips = useMemo(() => {
    const chips: Array<{ id: string; label: string; clear: () => void }> = []
    if (connectionId) {
      const conn = connections.find((c) => c.id === connectionId)
      chips.push({
        id: 'channel',
        label: conn?.name ?? t('productsUi.filter.channel'),
        clear: () => {
          setConnectionId('')
          setPage(1)
        },
      })
    }
    if (boutiqueFilter) {
      const b = boutiques.find((x) => x.id === boutiqueFilter)
      chips.push({
        id: 'brand',
        label: b?.name ?? t('productsUi.filter.brand'),
        clear: () => {
          setBoutiqueFilter('')
          setPage(1)
        },
      })
    }
    if (categoryFilter) {
      const cat = categories.find((c) => c.id === categoryFilter)
      chips.push({
        id: 'category',
        label: cat?.name ?? t('productsUi.filter.category'),
        clear: () => {
          setCategoryFilter('')
          setPage(1)
        },
      })
    }
    if (stockFilter === 'low') {
      chips.push({
        id: 'stock',
        label: t('productsUi.kpi.lowStock'),
        clear: () => {
          setStockFilter('all')
          setPage(1)
        },
      })
    }
    if (stockFilter === 'nosku') {
      chips.push({
        id: 'nosku',
        label: t('productsUi.stock.noSku'),
        clear: () => {
          setStockFilter('all')
          setPage(1)
        },
      })
    }
    if (priceMin.trim()) {
      chips.push({
        id: 'priceMin',
        label: `${t('productsUi.filter.priceMin')}: ${priceMin}`,
        clear: () => {
          setPriceMin('')
          setPriceMinDraft('')
          setPage(1)
        },
      })
    }
    if (priceMax.trim()) {
      chips.push({
        id: 'priceMax',
        label: `${t('productsUi.filter.priceMax')}: ${priceMax}`,
        clear: () => {
          setPriceMax('')
          setPriceMaxDraft('')
          setPage(1)
        },
      })
    }
    return chips
  }, [connectionId, boutiqueFilter, categoryFilter, stockFilter, priceMin, priceMax, connections, boutiques, categories, t])

  const getScrollElement = useCallback(
    () => document.querySelector<HTMLElement>(`[${STICKY_SCROLL_ATTR}]`),
    [],
  )

  function exportSelection() {
    const rows = items.filter((p) => selected.has(p.id))
    if (!rows.length) return
    const header = 'title,sku,status,available,price'
    const lines = rows.map((p) => {
      const sku = p.skus[0] ?? ''
      const price = formatPriceRange(p, t)
      const esc = (s: string) => `"${s.replace(/"/g, '""')}"`
      return [esc(p.title), esc(sku), p.status, String(p.available ?? ''), esc(price)].join(',')
    })
    const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = t('productsUi.csvFileName')
    a.click()
    URL.revokeObjectURL(url)
  }

  function openSyncDialog() {
    setSyncResult(null)
    setImportStock(false)
    setSyncId((id) => id || connections[0]?.id || '')
    setSyncOpen(true)
  }

  function runSync() {
    if (!token || !connections.length) return
    setBusy(true)
    setSyncResult(null)
    setError(null)
    const connectionId = syncId || connections[0]!.id
    syncCatalog(token, connectionId, importStock)
      .then((r) => {
        setSyncResult({
          products: r.products,
          variants: r.variants,
          stockImported: r.stockImported,
        })
        notifyCatalogSynced()
        void reload()
      })
      .catch((err: Error) => setError(err.message || t('productsUi.syncFailed')))
      .finally(() => setBusy(false))
  }

  const selectedSyncConn =
    connections.find((c) => c.id === (syncId || connections[0]?.id)) ?? null

  const displayError = error ?? fetchError ?? (productsQ.error instanceof Error ? productsQ.error.message : null)

  const filteredEmpty =
    !loading &&
    items.length === 0 &&
    (q || viewTab !== 'active' || stockFilter !== 'all' || connectionId || boutiqueFilter || categoryFilter || priceMin || priceMax)
  const trulyEmpty = !loading && items.length === 0 && !filteredEmpty && !displayError
  const chrome = useStickyTableChrome()

  const exportCatalog = () => {
    if (!token) return
    void exportProductsCatalog(token)
      .then(({ csv }) => {
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = t('productsUi.csvFileName')
        a.click()
        URL.revokeObjectURL(url)
      })
      .catch((err: Error) => setError(err.message))
  }

  const headerActionsDesktop = (
    <div className="flex shrink-0 items-center gap-1.5">
      {canManage ? (
        <>
          <button type="button" className={btnSecondary} onClick={() => setImportOpen(true)}>
            <Upload className="size-3.5" />
            {t('products.catalog.import')}
          </button>
          <button type="button" className={btnSecondary} onClick={exportCatalog}>
            <Download className="size-3.5" />
            {t('products.catalog.export')}
          </button>
        </>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger className={btnSecondary} aria-label={t('productsUi.menu')}>
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onSelect={() => navigate('/app/products/inventory')}>
            {t('productsUi.manageStock')}
          </DropdownMenuItem>
          {canManage && connections.length ? (
            <DropdownMenuItem onSelect={() => openSyncDialog()}>
              <RefreshCw className="size-3.5" />
              {t('productsUi.syncCatalog')}
            </DropdownMenuItem>
          ) : null}
          {canManage && connections.length ? (
            <DropdownMenuItem
              onSelect={() => {
                setCompareOpen(true)
                setCompare(null)
                if (!token) return
                setCompareBusy(true)
                void compareCatalog(token, syncId || connections[0]!.id)
                  .then(setCompare)
                  .catch((err: Error) => setError(err.message))
                  .finally(() => setCompareBusy(false))
              }}
            >
              {t('productsUi.compareWithShop')}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => navigate('/app/products/catalog-sync')}>
            <Link2 className="size-3.5" />
            {t('productsUi.catalogSync')}
            {(() => {
              const badge = formatBadgeCount(stats?.unmapped)
              if (!badge) return null
              const exact = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(
                stats!.unmapped,
              )
              return (
                <span
                  title={exact}
                  aria-label={exact}
                  className={cn(
                    'ms-auto rounded-full bg-amber-100 px-1.5 text-body-xs text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
                    dt.nums,
                  )}
                >
                  {badge}
                </span>
              )
            })()}
          </DropdownMenuItem>
          {stockSourceLabel ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled className="text-body-sm text-neutral-500">
                {t('productsUi.source.tooltip', { source: stockSourceLabel })}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => navigate('/app/settings/inventaire/source')}>
                {t('productsUi.source')} {stockSourceLabel}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {canManage ? (
        <Button type="button" variant="primary" onClick={() => setCreateOpen(true)}>
          <Plus />
          {t('products.catalog.create')}
        </Button>
      ) : null}
    </div>
  )

  const headerActions = (
    <ResponsiveHeaderActions
      primary={
        canManage ? (
          <Button type="button" variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="size-3.5" />
            {t('products.catalog.create')}
          </Button>
        ) : null
      }
      overflow={[
        ...(canManage
          ? [
              {
                id: 'import',
                label: t('products.catalog.import'),
                icon: <Upload className="size-3.5" />,
                onSelect: () => setImportOpen(true),
              },
              {
                id: 'export',
                label: t('products.catalog.export'),
                icon: <Download className="size-3.5" />,
                onSelect: exportCatalog,
              },
            ]
          : []),
        {
          id: 'stock',
          label: t('productsUi.manageStock'),
          onSelect: () => navigate('/app/products/inventory'),
        },
      ]}
      desktop={headerActionsDesktop}
    />
  )

  function renderTableRows(): ReactNode {
    const rowElements: ReactElement[] = items.map((p) => {
      const open = expanded.has(p.id)
      const canExpand = p.variantsCount > 1
      const realVariants = (p.variants ?? []).filter((v) => !v.isQuantityOffer)
      const avail = p.available
      const isOut = avail != null && avail <= 0
      const isLow = Boolean(p.lowStock && !isOut && avail != null)
      const marginTip = priceMarginTipText(p, t)

      return (
        <Fragment key={p.id}>
          <DataTableRow className="group h-[52px]" selected={selected.has(p.id)} onOpen={() => openProduct(p.id)}>
            <DataTableCell>
              <input
                type="checkbox"
                checked={selected.has(p.id)}
                onClick={(e) => e.stopPropagation()}
                onChange={() => toggleSelected(p.id)}
                aria-label={t('productsUi.select', { name: p.title })}
                className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
              />
            </DataTableCell>
            <DataTableCell>
              <ProductThumb url={p.imageUrl} label={p.title} />
            </DataTableCell>
            <DataTableCell>
              <div className="flex min-w-0 items-center gap-1">
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-1">
                    {canExpand ? (
                      <button
                        type="button"
                        aria-label={open ? t('productsUi.collapse') : t('productsUi.expand')}
                        className={cn(btnGhostIcon, 'size-7 shrink-0')}
                        onClick={(e) => toggleExpand(p.id, e)}
                      >
                        {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                      </button>
                    ) : (
                      <span className="inline-flex size-7 shrink-0" aria-hidden />
                    )}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="min-w-0 truncate text-body-md font-medium leading-tight">{p.title}</span>
                      </TooltipTrigger>
                      <TooltipContent>{p.title}</TooltipContent>
                    </Tooltip>
                    {p.isKit ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="ms-1 inline-flex shrink-0">
                            <StatusBadge tone="neutral">
                              {(p.kitComponentCount ?? 0) > 0
                                ? t('packs.badgeCount', { count: p.kitComponentCount ?? 0 })
                                : t('packs.badgeUnconfigured')}
                            </StatusBadge>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>
                          {(p.kitComponents ?? [])
                            .map((c) => `${c.qty}× ${c.title || c.variantId}`)
                            .join(' · ') || t('packs.badgeUnconfigured')}
                        </TooltipContent>
                      </Tooltip>
                    ) : null}
                    {p.missingSku ? (
                      <StatusBadge tone="caution" className="ms-1 shrink-0">
                        {t('productsUi.stock.noSku')}
                      </StatusBadge>
                    ) : null}
                    {p.negativeStock || (avail != null && avail < 0) ? (
                      <StatusBadge tone="critical" className="ms-1 shrink-0">
                        {t('productsUi.stock.negative')}
                      </StatusBadge>
                    ) : null}
                  </span>
                  {p.variantsCount > 1 ? (
                    <span className={cn('block truncate ps-8 text-body-sm', dt.secondary)}>
                      {t('productsUi.variantCountLine', { count: p.variantsCount })}
                    </span>
                  ) : null}
                </span>
              </div>
            </DataTableCell>
            <DataTableCell>
              <StatusBadge
                tone={statusTone(p.status)}
                progress={productStatusProgress(p.status)}
                muted={normalizeProductStatus(p.status) === 'ARCHIVED'}
              >
                {statusLabel(p.status, t)}
              </StatusBadge>
            </DataTableCell>
            <DataTableCell>
              <motion.div layout={false} className="flex flex-col gap-0.5">
                {p.isKit ? (
                  (() => {
                    const kit = kitStockLabel(avail, p.kitLimiting, t)
                    const body = (
                      <span
                        className={cn(
                          'text-body-sm',
                          isOut && 'font-medium text-red-600 dark:text-red-400',
                          isLow && 'font-medium text-amber-700 dark:text-amber-300',
                          !isOut && !isLow && dt.primary,
                        )}
                      >
                        {kit.label}
                        {isOut ? ` · ${t('productsUi.kpi.outOfStock')}` : isLow ? ` · ${t('productsUi.stock.low')}` : ''}
                      </span>
                    )
                    return kit.tip ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="cursor-help">{body}</span>
                        </TooltipTrigger>
                        <TooltipContent>{kit.tip}</TooltipContent>
                      </Tooltip>
                    ) : (
                      body
                    )
                  })()
                ) : (
                  <span
                    className={cn(
                      'text-body-sm',
                      isOut && 'font-medium text-red-600 dark:text-red-400',
                      isLow && 'font-medium text-amber-700 dark:text-amber-300',
                      !isOut && !isLow && dt.primary,
                    )}
                  >
                    {avail == null ? t('productsUi.untracked') : t('productsUi.stock.inStock', { count: avail })}
                    {isOut ? ` · ${t('productsUi.kpi.outOfStock')}` : isLow ? ` · ${t('productsUi.stock.low')}` : ''}
                  </span>
                )}
                {!p.isKit && p.variantsCount > 1 ? (
                  <span className={cn('text-body-xs', dt.tertiary)}>{t('productsUi.stock.forVariants', { count: p.variantsCount })}</span>
                ) : null}
              </motion.div>
            </DataTableCell>
            <DataTableCell>
              {marginTip ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className={cn('block max-w-[9.5rem] cursor-default truncate tabular-nums text-body-sm', dt.nums, dt.primary)}>
                      {formatPriceRange(p, t)}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    <span className="block">
                      {p.priceMin != null && p.priceMax != null && p.priceMin !== p.priceMax
                        ? `${formatMoney(p.priceMin)} – ${formatMoney(p.priceMax)}`
                        : formatPriceRange(p)}
                    </span>
                    <span className="mt-0.5 block text-body-xs opacity-80">{marginTip}</span>
                  </TooltipContent>
                </Tooltip>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className={cn('block max-w-[9.5rem] cursor-default truncate tabular-nums text-body-sm', dt.nums, dt.primary)}>
                      {formatPriceRange(p, t)}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    {p.priceMin != null && p.priceMax != null && p.priceMin !== p.priceMax
                      ? `${formatMoney(p.priceMin)} – ${formatMoney(p.priceMax)}`
                      : formatPriceRange(p)}
                  </TooltipContent>
                </Tooltip>
              )}
            </DataTableCell>
            {showCategoryColumn ? (
              <DataTableCell>
                {p.category ? (
                  <span className="text-body-sm">{p.category.name}</span>
                ) : (
                  <span className={dt.tertiary}>{t('products.catalog.noCategory')}</span>
                )}
              </DataTableCell>
            ) : null}
            <DataTableCell>
              <BrandChipsList brands={p.brands} />
            </DataTableCell>
            <DataTableCell>
              <div className="flex items-center gap-1">
                {p.channels.length
                  ? p.channels.map((c) => <ChannelLogo key={c.id} provider={c.provider} name={c.name} />)
                  : null}
              </div>
            </DataTableCell>
            <DataTableCell className="overflow-visible">
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label={t('productsUi.actions')}
                  className={cn(btnGhostIcon, ['opacity-0', 'group-hover:opacity-100', 'data-[state=open]:opacity-100'])}
                  onClick={(e) => e.stopPropagation()}
                >
                  <MoreHorizontal className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                  <DropdownMenuItem onSelect={() => openProduct(p.id)}>{t('productsUi.view')}</DropdownMenuItem>
                  {canManage ? (
                    <>
                      <DropdownMenuItem onSelect={() => navigate('/app/products/inventory')}>
                        {t('productsUi.manageStock')}
                      </DropdownMenuItem>
                      {normalizeProductStatus(p.status) !== 'ARCHIVED' ? (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onSelect={() => {
                              if (!token) return
                              void archiveProduct(token, p.id).then(() => reload())
                            }}
                          >
                            {t('productsUi.archive')}
                          </DropdownMenuItem>
                        </>
                      ) : null}
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </DataTableCell>
          </DataTableRow>
          {canExpand && open
            ? realVariants.map((v) => {
                const kit = v.isBundle ? kitStockLabel(v.available, v.kitLimiting, t) : null
                return (
                  <DataTableRow key={v.id} className="h-11 bg-neutral-50/80 dark:bg-white/[0.02]">
                    <DataTableCell>{null}</DataTableCell>
                    <DataTableCell>{null}</DataTableCell>
                    <DataTableCell>
                      <div className="flex min-w-0 items-center gap-3 ps-8">
                        <span className={cn('truncate text-body-sm font-medium', dt.primary)}>
                          {v.title && !isDefaultVariantTitle(String(v.title)) ? v.title : t('productsUi.variantFallback')}
                        </span>
                        <span className={cn('shrink-0 font-mono text-body-xs', dt.nums, dt.secondary)}>{v.sku || '—'}</span>
                      </div>
                    </DataTableCell>
                    <DataTableCell>
                      {kit ? (
                        kit.tip ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className={cn('cursor-help text-body-sm tabular-nums', dt.nums, dt.primary)}>
                                {kit.label}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>{kit.tip}</TooltipContent>
                          </Tooltip>
                        ) : (
                          <span className={cn('text-body-sm tabular-nums', dt.nums, dt.primary)}>{kit.label}</span>
                        )
                      ) : (
                        <span className={cn('text-body-sm tabular-nums', dt.nums, dt.primary)}>
                          {v.inventoryTracked === false || v.available == null
                            ? t('productsUi.untracked')
                            : t('productsUi.stock.inStock', { count: v.available })}
                          {v.available != null && v.available < 0 ? (
                            <StatusBadge tone="critical" className="ms-1">
                              {t('productsUi.stock.negative')}
                            </StatusBadge>
                          ) : null}
                        </span>
                      )}
                    </DataTableCell>
                    <DataTableCell>
                      <span className={cn('tabular-nums text-body-sm', dt.nums)}>{v.price == null ? '—' : formatMoney(v.price)}</span>
                    </DataTableCell>
                    {showCategoryColumn ? <DataTableCell>{null}</DataTableCell> : null}
                    <DataTableCell>{null}</DataTableCell>
                    <DataTableCell>{null}</DataTableCell>
                    <DataTableCell>{null}</DataTableCell>
                  </DataTableRow>
                )
              })
            : null}
        </Fragment>
      )
    })

    if (items.length > VIRTUAL_ROWS_MIN && expanded.size === 0) {
      return (
        <VirtualTableRows
          rows={rowElements}
          colSpan={columns.length}
          getScrollElement={getScrollElement}
          estimateSize={PRODUCT_ROW_PX}
        />
      )
    }
    return rowElements
  }

  if (loading) {
    return (
      <div className={cn('relative min-h-0 flex-1 antialiased', dt.primary)} style={dtFont} aria-busy="true">
        <CatalogBodySkeleton />
      </div>
    )
  }

  return (
    <>
      <CatalogHeaderCount>
        <span className={cn('text-body-sm', dt.secondary, dt.nums)}>{t('productsUi.count', { count: total })}</span>
      </CatalogHeaderCount>
      <CatalogHeaderActions>{headerActions}</CatalogHeaderActions>

      <StickyTableShell
        className={cn('relative min-h-0 flex-1 bg-surface-1 antialiased', dt.primary)}
        contentClassName="gap-3"
        style={dtFont}
        padded={false}
      >
        <SurfaceCard
          data-skeleton-block="kpi"
          className="shrink-0 overflow-hidden p-0 shadow-card"
        >
          <div className="grid grid-cols-2 divide-x divide-surface-border-subtle overflow-x-auto lg:grid-cols-4 max-md:flex max-md:snap-x max-md:snap-mandatory max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden">
            {(
              [
                {
                  key: 'products' as const,
                  label: t('productsUi.kpi.products'),
                  value: stats?.activeProducts ?? 0,
                  onClick: () => applyKpiFilter('products'),
                },
                {
                  key: 'low' as const,
                  label: t('productsUi.kpi.lowStock'),
                  value: stats?.lowStock ?? 0,
                  onClick: () => applyKpiFilter('low'),
                },
                {
                  key: 'out' as const,
                  label: t('productsUi.kpi.outOfStock'),
                  value: stats?.outOfStock ?? 0,
                  onClick: () => applyKpiFilter('out'),
                },
                {
                  key: 'unlinked' as const,
                  label: t('productsUi.kpi.unlinked'),
                  value: stats?.unmapped ?? 0,
                  onClick: () => applyKpiFilter('unmapped'),
                },
              ] as const
            ).map((k, i) => {
              const muted = !loading && typeof k.value === 'number' && k.value === 0
              return (
                <button
                  key={k.key}
                  type="button"
                  onClick={loading ? undefined : k.onClick}
                  disabled={loading}
                  className={cn(
                    'min-w-[8.5rem] shrink-0 snap-start space-y-2 px-4 py-3 text-start transition-colors hover:bg-surface-hover max-md:flex-[0_0_auto] md:min-w-0 md:flex-1',
                    muted && 'opacity-50',
                  )}
                >
                  {loading ? (
                    <>
                      <SkeletonBar width={skeletonBarWidth(i)} className="max-w-[120px]" />
                      <SkeletonBar value width={40} />
                    </>
                  ) : (
                    <>
                      <div className={cn('text-body-xs', dt.secondary)}>{k.label}</div>
                      <div className={cn('mt-0.5 text-heading-lg tabular-nums', dt.primary, dt.nums)}>{k.value}</div>
                    </>
                  )}
                </button>
              )
            })}
          </div>
        </SurfaceCard>

        <SurfaceCard
          className={cn(
            'relative flex min-h-0 flex-1 flex-col overflow-visible p-0 shadow-card',
            selected.size > 0 && 'pb-20',
          )}
        >
          {reloading ? (
            <div
              className="pointer-events-none absolute inset-x-0 top-0 z-20 h-0.5 animate-pulse bg-info-strong"
              aria-hidden
            />
          ) : null}

          {displayError ? (
            <div className="flex items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-3 py-2 text-body-md text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
              <span>{displayError}</span>
              <button type="button" className={btnSecondary} onClick={() => void reload()}>
                {t('productsUi.retry')}
              </button>
            </div>
          ) : null}

          {loading ? (
            <>
              <div className="flex h-11 shrink-0 items-center gap-2 border-b border-surface-border-subtle px-3">
                <div className="h-8 min-w-[12rem] flex-1 rounded-lg border border-input" />
                <div className="h-8 w-32 rounded-lg border border-input" />
                <div className="h-8 w-28 rounded-lg border border-input" />
              </div>
              <SkeletonTable
                rows={8}
                columnWidths={['48px', '28%', '100px', '18%', '120px', '12%', '16%', '72px', '48px']}
                cellKinds={['icon', 'long', 'short', 'medium', 'money', 'short', 'short', 'icon', 'icon']}
                doubleLineColumns={[1]}
                className="min-h-0 flex-1 rounded-none border-0 shadow-none"
              />
            </>
          ) : trulyEmpty ? (
            <div className={cn('flex min-h-0 flex-1 flex-col items-center justify-center gap-3 py-16', dt.secondary)}>
              <Package className="size-8 opacity-40" />
              <p className="text-body-md text-neutral-800 dark:text-neutral-200">{t('products.empty')}</p>
              <p className="max-w-sm text-center text-details">{t('productsUi.emptyHint')}</p>
              {canManage && connections.length ? (
                <Button type="button" variant="primary" onClick={() => openSyncDialog()}>
                  <RefreshCw />
                  {t('productsUi.emptyAction')}
                </Button>
              ) : null}
            </div>
          ) : filteredEmpty ? (
            <div className={cn('flex min-h-0 flex-1 flex-col items-center justify-center gap-2 py-16', dt.secondary)}>
              <p className="text-body-md text-neutral-800 dark:text-neutral-200">{t('productsUi.emptyFiltered')}</p>
              <button
                type="button"
                className={btnSecondary}
                onClick={() => {
                  setQDraft('')
                  setQ('')
                  setViewTab('active')
                  setStockFilter('all')
                  setConnectionId('')
                  setBoutiqueFilter('')
                  setCategoryFilter('')
                  setPriceMin('')
                  setPriceMax('')
                  setPriceMinDraft('')
                  setPriceMaxDraft('')
                  setPage(1)
                }}
              >
                {t('productsUi.resetFilters')}
              </button>
            </div>
          ) : (
            <>
              <motion.div
                className={cn('min-w-0 flex-1', reloading && 'opacity-60 transition-opacity')}
                layout={false}
              >
                <DataTable
                  bare
                  stickyTop={chrome.stickyTop}
                  stickyChromeRef={chrome.stickyChromeRef}
                  stickyChromeStuck={chrome.stickyChromeStuck}
                  stickyAddon={
                    <div
                      data-skeleton-block="table"
                      className="flex flex-col gap-0 border-b border-surface-border-subtle bg-card"
                    >
                      <div className="flex flex-col gap-2 px-3 py-2">
                        <AnimatedTabs
                          variant="pill"
                          ariaLabel={t('productsUi.viewTab.all')}
                          items={(
                            [
                              ['all', 'productsUi.viewTab.all'],
                              ['active', 'productsUi.viewTab.active'],
                              ['draft', 'productsUi.viewTab.draft'],
                              ['archived', 'productsUi.viewTab.archived'],
                              ['out', 'productsUi.viewTab.out'],
                              ['unlinked', 'productsUi.viewTab.unlinked'],
                            ] as const
                          ).map(([id, key]) => ({
                            id,
                            label: t(key as MessageKey),
                            count: viewTabCounts[id as ViewTab],
                          }))}
                          value={viewTab}
                          onChange={(id) => {
                            setViewTab(id as ViewTab)
                            setPage(1)
                          }}
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="flex h-8 w-[16.25rem] min-w-[180px] items-center gap-1.5 rounded-lg px-2.5 text-muted-foreground shadow-[inset_0_0_0_1px_var(--surface-border)]">
                            <Search className="size-3.5 shrink-0" />
                            <input
                              type="search"
                              name="app-search"
                              autoComplete="off"
                              value={qDraft}
                              onChange={(e) => setQDraft(e.target.value)}
                              placeholder={t('productsUi.searchPh')}
                              className="w-full min-w-0 bg-transparent text-body-md outline-none placeholder:text-muted-foreground"
                            />
                          </label>
                          <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
                            <PopoverTrigger asChild>
                              <Button type="button" variant="secondary" size="sm" aria-expanded={filtersOpen}>
                                <Filter className="size-3.5" />
                                {t('productsUi.filters')}
                                {filterChips.length ? (
                                  <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-fill px-1.5 text-body-xs font-semibold tabular-nums">
                                    {filterChips.length}
                                  </span>
                                ) : null}
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent align="start" className="flex w-72 flex-col gap-2 p-3">
                              {boutiques.length > 0 ? (
                                <FilterSelect
                                  aria-label={t('productsUi.filter.brand')}
                                  className="w-full"
                                  value={boutiqueFilter}
                                  onValueChange={(next) => {
                                    setBoutiqueFilter(next)
                                    setPage(1)
                                  }}
                                >
                                  <FilterSelectItem value="">{t('productsUi.filter.allBrands')}</FilterSelectItem>
                                  {boutiques.map((b) => (
                                    <FilterSelectItem key={b.id} value={b.id}>
                                      {b.name}
                                    </FilterSelectItem>
                                  ))}
                                </FilterSelect>
                              ) : null}
                              {connections.length > 0 ? (
                                <FilterSelect
                                  aria-label={t('productsUi.filter.channel')}
                                  className="w-full"
                                  value={connectionId}
                                  onValueChange={(next) => {
                                    setConnectionId(next)
                                    setPage(1)
                                  }}
                                >
                                  <FilterSelectItem value="">{t('productsUi.filter.allShops')}</FilterSelectItem>
                                  {connections.map((c) => (
                                    <FilterSelectItem key={c.id} value={c.id}>
                                      {c.name}
                                    </FilterSelectItem>
                                  ))}
                                </FilterSelect>
                              ) : null}
                              <FilterSelect
                                aria-label={t('productsUi.filter.category')}
                                className="w-full"
                                value={categoryFilter}
                                onValueChange={(next) => {
                                  setCategoryFilter(next)
                                  setPage(1)
                                }}
                              >
                                <FilterSelectItem value="">{t('products.catalog.filter.allCategories')}</FilterSelectItem>
                                {categories.map((c) => (
                                  <FilterSelectItem key={c.id} value={c.id}>
                                    {c.name}
                                  </FilterSelectItem>
                                ))}
                              </FilterSelect>
                              <FilterSelect
                                aria-label={t('productsUi.filter.stock')}
                                className="w-full"
                                value={stockFilter}
                                onValueChange={(next) => {
                                  setStockFilter(next as StockFilter)
                                  setPage(1)
                                }}
                              >
                                <FilterSelectItem value="all">{t('productsUi.filter.all')}</FilterSelectItem>
                                <FilterSelectItem value="low">{t('productsUi.filter.low')}</FilterSelectItem>
                                <FilterSelectItem value="nosku">{t('productsUi.stock.noSku')}</FilterSelectItem>
                              </FilterSelect>
                              <div className="grid grid-cols-2 gap-2">
                                <input
                                  type="number"
                                  min={0}
                                  value={priceMinDraft}
                                  onChange={(e) => setPriceMinDraft(e.target.value)}
                                  placeholder={t('productsUi.filter.priceMin')}
                                  aria-label={t('productsUi.filter.priceMin')}
                                  className="h-9 rounded-lg border border-surface-border bg-white px-2 text-body-sm outline-none dark:border-white/10 dark:bg-transparent"
                                />
                                <input
                                  type="number"
                                  min={0}
                                  value={priceMaxDraft}
                                  onChange={(e) => setPriceMaxDraft(e.target.value)}
                                  placeholder={t('productsUi.filter.priceMax')}
                                  aria-label={t('productsUi.filter.priceMax')}
                                  className="h-9 rounded-lg border border-surface-border bg-white px-2 text-body-sm outline-none dark:border-white/10 dark:bg-transparent"
                                />
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => {
                                  setPriceMin(priceMinDraft.trim())
                                  setPriceMax(priceMaxDraft.trim())
                                  setPage(1)
                                  setFiltersOpen(false)
                                }}
                              >
                                {t('productsUi.applyFilters')}
                              </Button>
                            </PopoverContent>
                          </Popover>
                          {filterChips.map((chip) => (
                            <button
                              key={chip.id}
                              type="button"
                              onClick={chip.clear}
                              className="inline-flex h-7 max-w-[200px] items-center gap-1 truncate rounded-full bg-fill px-2 text-body-sm hover:bg-fill-hover"
                            >
                              <span className="truncate">{chip.label}</span>
                              <X className="size-3 shrink-0" />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  }
                  columns={columns}
                  label={t('productsUi.kpi.products')}
                  density="list"
                >
                  {renderTableRows()}
                </DataTable>
              </motion.div>

              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-surface-border-subtle px-3 py-2">
                <span className={cn('text-body-sm', dt.secondary, dt.nums)}>
                  {t('productsUi.range', {
                    from: total ? (page - 1) * pageSize + 1 : 0,
                    to: Math.min(page * pageSize, total),
                    total,
                  })}
                </span>
                <div className="flex items-center gap-2">
                  <FilterSelect
                    aria-label={t('productsUi.perPage')}
                    className={filterSelect}
                    value={pageSize}
                    onValueChange={(next) => {
                      setPageSize(Number(next))
                      setPage(1)
                    }}
                  >
                    {[25, 50, 100].map((n) => (
                      <FilterSelectItem key={n} value={n}>
                        {t('productsUi.perPageOption', { count: n })}
                      </FilterSelectItem>
                    ))}
                  </FilterSelect>
                  <button type="button" className={btnSecondary} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    {t('productsUi.prev')}
                  </button>
                  <span className={cn('text-button', dt.nums, dt.secondary)}>
                    {page} / {pageCount}
                  </span>
                  <button
                    type="button"
                    className={btnSecondary}
                    disabled={page >= pageCount}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    {t('productsUi.next')}
                  </button>
                </div>
              </div>
            </>
          )}

          <FloatingBar>
            <AnimatePresence>
              {selected.size > 0 ? (
                <motion.div
                  key="products-bulk"
                  role="toolbar"
                  aria-label={t('productsUi.selectedCount', { count: selected.size })}
                  initial={motionEnabled ? { opacity: 0, y: 24 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  exit={motionEnabled ? { opacity: 0, y: 24 } : { opacity: 0 }}
                  transition={motionEnabled ? MOTION_SPRING.snappy : { duration: 0 }}
                  className="pointer-events-auto flex w-fit max-w-[calc(100%-24px)] flex-wrap items-center gap-2 rounded-xl border border-surface-border bg-surface-3 p-1.5 shadow-pop"
                >
                  <span className={cn('inline-flex h-8 items-center gap-2 rounded-lg bg-info-soft ps-1.5 pe-2.5 text-body-md text-info-strong', dt.nums)}>
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-info-strong px-1 text-body-xs text-on-inverse">
                      {selected.size}
                    </span>
                    {t('productsUi.selectedCount', { count: selected.size })}
                  </span>
                  {canManage ? (
                    <>
                      <button
                        type="button"
                        disabled={bulkBusy}
                        className={btnSecondary}
                        onClick={() =>
                          void runBulk(t('productsUi.bulk.archiving'), (id) =>
                            patchProduct(token!, id, { status: 'ARCHIVED' }),
                          )
                        }
                      >
                        {t('productsUi.archive')}
                      </button>
                      <button
                        type="button"
                        disabled={bulkBusy}
                        className={btnSecondary}
                        onClick={() =>
                          void runBulk(t('productsUi.bulk.activation'), (id) => patchProduct(token!, id, { status: 'ACTIVE' }))
                        }
                      >
                        {t('productsUi.bulk.activate')}
                      </button>
                      <Link to="/app/products/inventory" className={btnSecondary}>
                        {t('productsUi.bulk.adjustStock')}
                      </Link>
                      <button type="button" disabled={bulkBusy} className={btnSecondary} onClick={() => exportSelection()}>
                        {t('productsUi.bulk.exportSelection')}
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    className={btnGhostIcon}
                    aria-label={t('common.cancel')}
                    onClick={() => setSelected(new Set())}
                  >
                    <X className="size-4" />
                  </button>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </FloatingBar>
        </SurfaceCard>
      </StickyTableShell>

      <Modal open={compareOpen} onOpenChange={setCompareOpen}>
        <ModalContent size="lg">
          <ModalHeader
            icon={<GitCompareArrows className="size-4" strokeWidth={2} />}
            title={t('productsUi.compareWithShop')}
            description={t('productsUi.compare.desc')}
            onClose={() => setCompareOpen(false)}
          />
          <ModalBody>
            {compareBusy ? (
              <SkeletonTable rows={5} columns={4} />
            ) : compare ? (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-body-sm text-neutral-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-200">
                    <Store className="size-3.5 shrink-0 text-neutral-400" />
                    <span className="truncate">{compare.shop}</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      {
                        key: 'compared',
                        label: t('productsUi.compare.compared'),
                        value: compare.compared,
                        tone: 'neutral' as const,
                      },
                      {
                        key: 'mismatches',
                        label: t('productsUi.compare.mismatches'),
                        value: compare.mismatches,
                        tone: compare.mismatches ? ('warn' as const) : ('ok' as const),
                      },
                      {
                        key: 'untracked',
                        label: t('productsUi.compare.untracked'),
                        value: compare.untracked,
                        tone: compare.untracked ? ('muted' as const) : ('ok' as const),
                      },
                      {
                        key: 'missing',
                        label: t('productsUi.compare.missing'),
                        value: compare.missingInAfterLead,
                        tone: compare.missingInAfterLead ? ('warn' as const) : ('ok' as const),
                      },
                    ] as const
                  ).map((kpi) => (
                    <div
                      key={kpi.key}
                      className={cn(
                        'rounded-xl border px-3 py-2.5',
                        kpi.tone === 'warn' &&
                          'border-amber-200 bg-amber-50/80 dark:border-amber-900/40 dark:bg-amber-950/25',
                        kpi.tone === 'ok' &&
                          'border-emerald-200/80 bg-emerald-50/50 dark:border-emerald-900/35 dark:bg-emerald-950/20',
                        kpi.tone === 'muted' &&
                          'border-neutral-200 bg-neutral-50 dark:border-white/10 dark:bg-white/[0.03]',
                        kpi.tone === 'neutral' &&
                          'border-neutral-200 bg-white dark:border-white/10 dark:bg-white/[0.03]',
                      )}
                    >
                      <p className={cn('text-kpi-label', dt.secondary)}>{kpi.label}</p>
                      <p
                        className={cn(
                          'mt-0.5 text-display-sm tabular-nums tracking-tight',
                          dt.nums,
                          kpi.tone === 'warn' && 'text-amber-800 dark:text-amber-200',
                          kpi.tone === 'ok' && 'text-emerald-800 dark:text-emerald-200',
                          (kpi.tone === 'neutral' || kpi.tone === 'muted') && dt.primary,
                        )}
                      >
                        {kpi.value}
                      </p>
                    </div>
                  ))}
                </div>

                {(() => {
                  const issueRows = compare.rows
                    .filter((r) => r.mismatch || !r.inventoryTracked)
                    .slice(0, 100)
                  if (!issueRows.length) {
                    return (
                      <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <div className="min-w-0 text-body-md">
                          <p className="font-medium text-emerald-900 dark:text-emerald-100">
                            {t('productsUi.compare.noGaps')}
                          </p>
                          <p className="mt-0.5 text-emerald-800/90 dark:text-emerald-200/90">
                            {t('productsUi.compare.noGapsDesc')}
                          </p>
                        </div>
                      </div>
                    )
                  }
                  return (
                    <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-white/10">
                      <div className="flex items-center justify-between gap-2 border-b border-neutral-100 bg-neutral-50/80 px-3.5 py-2 dark:border-white/[0.06] dark:bg-white/[0.03]">
                        <p className={cn('text-body-sm', dt.secondary)}>
                          {t('productsUi.compare.rowsToReview', { count: issueRows.length })}
                          {compare.rows.filter((r) => r.mismatch || !r.inventoryTracked).length > 100
                            ? t('productsUi.compare.max100')
                            : ''}
                        </p>
                      </div>
                      <div className="max-h-[42vh] overflow-auto">
                        <CatalogCompareTable
                          className="rounded-none border-0 shadow-none"
                          rows={issueRows}
                          columns={compareIssueColumns}
                          rowKey={(r) => r.externalVariantId}
                          pageSize={Math.max(issueRows.length, 1)}
                          rowClassName={(r) =>
                            cn(
                              r.mismatch && 'bg-amber-50/50 dark:bg-amber-950/15',
                              !r.inventoryTracked && !r.mismatch && 'bg-neutral-50/80 dark:bg-white/[0.02]',
                            )
                          }
                        />
                      </div>
                    </div>
                  )
                })()}
              </div>
            ) : (
              <p className={cn('py-10 text-center text-body-md', dt.secondary)}>{t('productsUi.compare.noResult')}</p>
            )}
          </ModalBody>
          <ModalFooter
            cancelLabel={t('productsUi.close')}
            onCancel={() => setCompareOpen(false)}
          />
        </ModalContent>
      </Modal>

      <Modal
        open={syncOpen}
        onOpenChange={(open) => {
          setSyncOpen(open)
          if (!open) {
            setSyncResult(null)
            setBusy(false)
          }
        }}
      >
        <ModalContent size="md">
          <ModalHeader
            icon={<RefreshCw className="size-4" strokeWidth={2} />}
            title={t('productsUi.sync.title')}
            onClose={() => setSyncOpen(false)}
          />
          <ModalBody>
            <p className="text-body-md text-neutral-500">{t('productsUi.sync.desc')}</p>
            {syncResult ? (
              <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div className="min-w-0 text-body-md">
                  <p className="font-medium text-emerald-900 dark:text-emerald-100">
                    {t('productsUi.sync.done')}
                  </p>
                  <p className="mt-1 text-emerald-800/90 dark:text-emerald-200/90">
                    <span className="tabular-nums">
                      {t('productsUi.sync.resultProducts', { count: syncResult.products })} ·{' '}
                      {t('productsUi.sync.resultVariants', { count: syncResult.variants })}
                      {importStock
                        ? ` · ${t('productsUi.sync.resultStock', { count: syncResult.stockImported })}`
                        : null}
                    </span>
                  </p>
                </div>
              </div>
            ) : null}

            <div className="space-y-2">
              <p className="mb-1.5 text-body-md text-neutral-900 dark:text-neutral-100">{t('productsUi.sync.shop')}</p>
              {connections.length <= 1 && selectedSyncConn ? (
                <div className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-neutral-50/80 px-3.5 py-3 dark:border-white/10 dark:bg-white/[0.03]">
                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-neutral-700 shadow-sm ring-1 ring-neutral-200/80 dark:text-neutral-200 dark:ring-white/10">
                    <Store className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-body-md text-neutral-900 dark:text-neutral-100">
                      {selectedSyncConn.name}
                    </p>
                    <p className="text-body-xs capitalize text-neutral-500">{selectedSyncConn.provider}</p>
                  </div>
                </div>
              ) : (
                <ul className="space-y-1.5">
                  {connections.map((c) => {
                    const active = (syncId || connections[0]?.id) === c.id
                    return (
                      <li key={c.id}>
                        <button
                          type="button"
                          disabled={busy || Boolean(syncResult)}
                          onClick={() => setSyncId(c.id)}
                          className={cn(
                            'flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors',
                            active
                              ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900'
                              : 'border-neutral-200 bg-white hover:bg-neutral-50 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]',
                          )}
                        >
                          <Store className={cn('size-4 shrink-0', active ? 'opacity-90' : 'text-neutral-500')} />
                          <span className="min-w-0 flex-1 truncate text-body-md">{c.name}</span>
                          {active ? <CheckCircle2 className="size-4 shrink-0 opacity-90" /> : null}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>

            <div
              className={cn(
                'flex items-start justify-between gap-3 rounded-xl border px-3.5 py-3',
                importStock
                  ? 'border-neutral-300 bg-white dark:border-white/20 dark:bg-white/[0.04]'
                  : 'border-neutral-200 bg-neutral-50/60 dark:border-white/10 dark:bg-white/[0.02]',
                (busy || syncResult) && 'opacity-60',
              )}
            >
              <div className="min-w-0 pr-2">
                <p className="text-body-md text-neutral-900 dark:text-neutral-100">
                  {t('productsUi.sync.importStock')}
                </p>
                <p className="mt-0.5 text-body-sm text-neutral-500">
                  {t('productsUi.sync.importStockDesc')}
                </p>
              </div>
              <Switch
                checked={importStock}
                disabled={busy || Boolean(syncResult)}
                onCheckedChange={setImportStock}
                aria-label={t('productsUi.sync.importStock')}
              />
            </div>
          </ModalBody>
          {syncResult ? (
            <ModalFooter
              confirmLabel={t('productsUi.close')}
              onConfirm={() => setSyncOpen(false)}
            />
          ) : (
            <ModalFooter
              cancelLabel={t('common.cancel')}
              onCancel={() => setSyncOpen(false)}
              confirmLabel={t('productsUi.sync.run')}
              confirmDisabled={busy || !connections.length}
              confirmLoading={busy}
              onConfirm={runSync}
            />
          )}
        </ModalContent>
      </Modal>

      <ImportProductsDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        token={token}
        onDone={() => void reload()}
        onError={setError}
      />
      <CreateProductDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        token={token}
        onCreated={() => {
          toast.success(t('products.create.created'))
          void reload()
        }}
        onError={setError}
      />

      <ProductDetailSheet
        productId={detailId}
        initialTab={searchParams.get('tab') === 'offres' ? 'offres' : undefined}
        open={detailId != null}
        onOpenChange={(open) => {
          if (!open) closeProduct()
        }}
        onUpdated={() => void reload()}
      />
    </>
  )
}
