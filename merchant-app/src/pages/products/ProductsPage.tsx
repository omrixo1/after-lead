import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { formatMoney } from '@afterlead/shared'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  EyeOff,
  GitCompareArrows,
  Link2,
  MoreHorizontal,
  Package,
  Plus,
  RefreshCw,
  Search,
  Store,
  Upload,
} from 'lucide-react'

import { SkeletonTable, RefreshIcon, toast, FilterSelect, FilterSelectItem } from '@afterlead/ui'

import { canManageApps } from '@/auth/access'
import { notifyCatalogSynced } from '@/lib/catalog-events'
import { offerMultiplesLabel } from '@/pages/products/offer-multiples'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { useAuth } from '@/auth/auth-context'
import {
  DataTable,
  DataTableCell,
  DataTableRow,
  dt,
  dtFont,
  type DataColumn,
} from '@/components/data-table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { fetchOrderSources } from '@/lib/orders-api'
import { Switch } from '@/components/ui/switch'
import {
  archiveProduct,
  assignCategory,
  compareCatalog,
  exportProductsCatalog,
  fetchCategories,
  fetchInventorySettings,
  fetchProductStats,
  fetchProducts,
  patchProduct,
  setReorderPoint,
  syncCatalog,
  type CatalogCompareResult,
  type CategoryRow,
  type InventorySettings,
  type ProductListItem,
  type ProductStats,
} from '@/lib/inventory-api'
import { useI18n } from '@/lib/i18n'
import { SharedScopeHint } from '@/components/layout/StoreSwitcher'
import { useStoreScope } from '@/lib/use-store-scope'
import { isDefaultVariantTitle } from '@/lib/variant-display'
import { cn } from '@/lib/utils'
import { bagUnitsOf, expeditionUnitsOf } from '@/lib/stock-figures'
import { PhysicalQty } from '@/components/stock/PhysicalQty'
import { CreateProductDialog } from '@/pages/products/CreateProductDialog'
import { ImportProductsDialog } from '@/pages/products/ImportProductsDialog'
import { ProductDetailSheet } from '@/pages/products/ProductDetailPage'
import {
  btnGhostIcon,
  btnPrimary,
  btnSecondary,
  filterSelect,
  searchField,
} from '@/pages/products/products-ui'

type StockFilter = 'all' | 'in' | 'low' | 'out'
type ProductStatusFilter = 'ACTIVE' | 'ARCHIVED'

function stockTone(available: number | null | undefined, lowStock: boolean): 'green' | 'orange' | 'red' {
  if (available == null) return 'orange'
  if (available <= 0) return 'red'
  if (lowStock) return 'orange'
  return 'green'
}

function StockDot({ tone }: { tone: 'green' | 'orange' | 'red' }) {
  return (
    <span
      className={cn(
        'inline-block size-1.5 shrink-0 rounded-full',
        tone === 'green' && 'bg-emerald-500',
        tone === 'orange' && 'bg-amber-500',
        tone === 'red' && 'bg-red-500',
      )}
    />
  )
}

function ChannelLogo({ provider, name }: { provider: string; name: string }) {
  const label = provider === 'shopify' ? 'S' : provider.slice(0, 1).toUpperCase()
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            'inline-flex size-5 items-center justify-center rounded-md text-[10px] font-semibold',
            provider === 'shopify'
              ? 'bg-[#96bf48]/20 text-[#5e8e3e] dark:bg-[#96bf48]/25 dark:text-[#b5d96a]'
              : 'bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
          )}
        >
          {label}
        </span>
      </TooltipTrigger>
      <TooltipContent>{name}</TooltipContent>
    </Tooltip>
  )
}

export function ProductsPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { id: routeProductId } = useParams<{ id?: string }>()
  const brandFilter = useStoreScope()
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

  const [items, setItems] = useState<ProductListItem[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [pageCount, setPageCount] = useState(1)
  const [stats, setStats] = useState<ProductStats | null>(null)
  const queryClient = useQueryClient()
  const queryScope = useQueryScope()

  const [qDraft, setQDraft] = useState('')
  const [q, setQ] = useState('')
  const [stockFilter, setStockFilter] = useState<StockFilter>('all')
  const [statusFilter, setStatusFilter] = useState<ProductStatusFilter>('ACTIVE')
  const [connectionId, setConnectionId] = useState('')
  const [unmappedOnly, setUnmappedOnly] = useState(false)
  const [categories, setCategories] = useState<CategoryRow[]>([])
  const [categoryFilter, setCategoryFilter] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [assignCatId, setAssignCatId] = useState('')

  const [loading, setLoading] = useState(true)
  const [reloading, setReloading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const [connections, setConnections] = useState<Array<{ id: string; name: string; provider: string }>>([])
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
  const [invSettings, setInvSettings] = useState<InventorySettings | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkBusy, setBulkBusy] = useState(false)

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const showChannels = connections.length > 0
  const visibleIds = useMemo(() => items.map((p) => p.id), [items])
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id))
  const someVisibleSelected = visibleIds.some((id) => selected.has(id))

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

  async function reload(opts?: { soft?: boolean }) {
    if (!token) return
    if (opts?.soft) setReloading(true)
    else setLoading(true)
    setError(null)
    try {
      const [res, st] = await Promise.all([
        fetchProducts(token, {
          q: q || undefined,
          lowStock: stockFilter === 'low',
          outOfStock: stockFilter === 'out',
          unmapped: unmappedOnly || undefined,
          connectionId: connectionId || undefined,
          boutiqueId: brandFilter.boutiqueId || undefined,
          status: statusFilter,
          categoryId: categoryFilter || undefined,
          page,
          pageSize,
        }),
        fetchProductStats(token).catch(() => null),
      ])
      let list = res.items
      if (stockFilter === 'in') {
        list = list.filter((i) => (i.available ?? 0) > 0 && !i.lowStock)
      }
      setItems(list)
      setTotal(stockFilter === 'in' ? list.length : res.total)
      setPageCount(res.pageCount)
      if (st) {
        setStats(st)
        // The sidebar « à lier » badge reads the same number: keep it fresh without its own request.
        if (queryScope) {
          queryClient.setQueryData(queryKeys.stock.unmappedCount(queryScope), { unmapped: st.unmapped ?? 0 })
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('productsUi.error'))
    } finally {
      setLoading(false)
      setReloading(false)
    }
  }

  useEffect(() => {
    setSelected(new Set())
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, q, stockFilter, statusFilter, connectionId, unmappedOnly, categoryFilter, page, pageSize, brandFilter.boutiqueId])

  useEffect(() => {
    if (!token) return
    void fetchOrderSources(token)
      .then((res) => {
        const syncable = res.connections
          .filter((c) => c.provider === 'shopify' || c.provider === 'woocommerce')
          .map((c) => ({ id: c.id, name: c.name, provider: c.provider }))
        setConnections(syncable)
        if (!syncId && syncable[0]) setSyncId(syncable[0].id)
      })
      .catch(() => undefined)
    void fetchInventorySettings(token)
      .then(setInvSettings)
      .catch(() => undefined)
    void fetchCategories(token)
      .then((rows) => setCategories(rows.filter((c) => !c.archivedAt)))
      .catch(() => undefined)
  }, [token, syncId])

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
      { id: 'product', header: t('productsUi.col.product'), width: '30%' },
      { id: 'category', header: t('products.catalog.col.category'), width: '14%' },
      { id: 'inventory', header: t('productsUi.col.inventory'), width: '24%' },
    ]
    if (showChannels) cols.push({ id: 'channels', header: t('productsUi.col.channels'), width: '10%' })
    cols.push(
      { id: 'status', header: t('productsUi.col.status'), width: '96px' },
      { id: 'actions', header: '', width: '48px' },
    )
    return cols
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showChannels, allVisibleSelected, someVisibleSelected, visibleIds, t])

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
    void reload({ soft: true })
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

  function applyKpiFilter(kind: StockFilter | 'unmapped') {
    setPage(1)
    if (kind === 'unmapped') {
      setUnmappedOnly(true)
      setStockFilter('all')
      return
    }
    setUnmappedOnly(false)
    setStockFilter(kind)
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
        void reload({ soft: true })
      })
      .catch((err: Error) => setError(err.message || t('productsUi.syncFailed')))
      .finally(() => setBusy(false))
  }

  const selectedSyncConn =
    connections.find((c) => c.id === (syncId || connections[0]?.id)) ?? null

  const chip = (active: boolean) =>
    cn(
      'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-colors',
      active
        ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900'
        : 'border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-300 dark:hover:bg-white/[0.08]',
    )

  const filteredEmpty = !loading && items.length === 0 && (q || stockFilter !== 'all' || unmappedOnly || connectionId || categoryFilter)
  const trulyEmpty = !loading && items.length === 0 && !filteredEmpty && !error

  return (
    <section
      className={cn(
        'relative flex h-full min-h-0 flex-col overflow-hidden bg-surface-1 px-4 py-3 antialiased',
        dt.primary,
      )}
      style={dtFont}
    >
      {/* Toolbar L1 — une seule ligne compacte */}
      <div className="mb-2 flex h-8 shrink-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            aria-label={t('productsUi.refresh')}
            disabled={loading || reloading}
            onClick={() => void reload({ soft: true })}
            className={btnGhostIcon}
          >
            <RefreshIcon spinning={loading || reloading} />
          </button>
          <h1 className={cn('shrink-0 text-[14px] font-semibold leading-none', dt.primary)}>
            {t('productsUi.title')}
          </h1>
          <SharedScopeHint className="shrink-0" />
          <span className={cn('shrink-0 text-[12px] leading-none', dt.secondary, dt.nums)}>
            {t('productsUi.count', { count: total })}
          </span>
          {invSettings ? (
            <Link
              to="/app/settings/inventaire/source"
              className="min-w-0 truncate text-[11px] font-medium leading-none text-neutral-500 underline-offset-2 hover:text-neutral-800 hover:underline dark:text-neutral-400 dark:hover:text-neutral-200"
            >
              {t('productsUi.source')}{' '}
              {invSettings.stockSourceMode === 'CHANNEL'
                ? `${invSettings.masterConnection?.name ?? t('productsUi.sourceShopFallback')}`
                : 'After Lead'}
            </Link>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {canManage ? (
            <>
              <button type="button" className={btnSecondary} onClick={() => setImportOpen(true)}>
                <Upload className="size-3.5" />
                {t('products.catalog.import')}
              </button>
              <button
                type="button"
                className={btnSecondary}
                onClick={() => {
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
                }}
              >
                <Download className="size-3.5" />
                {t('products.catalog.export')}
              </button>
              <button type="button" className={btnPrimary} onClick={() => setCreateOpen(true)}>
                <Plus className="size-3.5" />
                {t('products.catalog.create')}
              </button>
            </>
          ) : null}
          <Link to="/app/products/inventory" className={btnSecondary}>
            {t('productsUi.manageStock')}
          </Link>
          {canManage ? (
            <DropdownMenu>
              <DropdownMenuTrigger className={btnSecondary}>
                {t('productsUi.actions')}
                <ChevronDown className="size-3.5 opacity-60" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {connections.length ? (
                  <DropdownMenuItem onSelect={() => openSyncDialog()}>
                    <RefreshCw className="size-3.5" />
                    {t('productsUi.syncCatalog')}
                  </DropdownMenuItem>
                ) : null}
                {connections.length ? (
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
                  {(stats?.unmapped ?? 0) > 0 ? (
                    <span className={cn('ms-auto rounded-full bg-amber-100 px-1.5 text-[11px] font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200', dt.nums)}>
                      {stats!.unmapped}
                    </span>
                  ) : null}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>

      {/* KPI catalogue : Produits · Stock bas · Rupture · Catégories */}
      <div className="mb-3 grid shrink-0 grid-cols-2 gap-2 lg:grid-cols-4">
        {(
          [
            {
              key: 'active' as const,
              label: t('productsUi.kpi.products'),
              value: stats?.activeProducts ?? '—',
              onClick: () => {
                setStatusFilter('ACTIVE')
                setStockFilter('all')
                setUnmappedOnly(false)
                setPage(1)
              },
            },
            {
              key: 'low' as const,
              label: t('productsUi.kpi.lowStock'),
              value: stats?.lowStock ?? '—',
              onClick: () => applyKpiFilter('low'),
            },
            {
              key: 'out' as const,
              label: t('productsUi.kpi.outOfStock'),
              value: stats?.outOfStock ?? '—',
              onClick: () => applyKpiFilter('out'),
            },
            {
              key: 'categories' as const,
              label: t('products.catalog.kpi.categories'),
              value: stats?.categoriesCount ?? categories.length ?? '—',
              onClick: () => navigate('/app/products/categories'),
            },
          ] as const
        ).map((k) => (
          <button
            key={k.key}
            type="button"
            onClick={k.onClick}
            className={cn(
              'rounded-xl border px-3 py-2.5 text-start transition-colors',
              dt.headerLine,
              dt.surface,
              'hover:bg-neutral-50 dark:hover:bg-white/[0.04]',
            )}
          >
            <div className={cn('text-[11px] font-medium', dt.secondary)}>{k.label}</div>
            <div className={cn('mt-0.5 text-[16px] font-semibold tabular-nums', dt.primary, dt.nums)}>{k.value}</div>
          </button>
        ))}
      </div>

      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:shadow-none',
          dt.headerLine,
          dt.surface,
        )}
      >
        {/* Search + filter chips */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-neutral-200 px-3 py-2.5 dark:border-white/[0.08]">
          <label className={cn(searchField, 'h-8 max-w-[260px] min-w-[180px] shrink-0')}>
            <Search className="size-3.5 shrink-0 text-neutral-400" />
            <input
              value={qDraft}
              onChange={(e) => setQDraft(e.target.value)}
              placeholder={t('productsUi.searchPh')}
              className="w-full bg-transparent text-[13px] outline-none placeholder:text-neutral-400"
            />
          </label>
          <span className="mx-0.5 hidden h-5 w-px bg-neutral-200 sm:inline-block dark:bg-white/10" aria-hidden />

          {connections.length > 0 ? (
            <>
              <span className={cn('ms-2 me-1 text-[11px] font-medium uppercase tracking-wide', dt.tertiary)}>
                {t('productsUi.filter.channel')}
              </span>
              <FilterSelect
                aria-label={t('productsUi.filter.shop')}
                className={cn(filterSelect, 'h-7 max-w-[160px] rounded-full py-0 text-[12px]')}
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
            </>
          ) : null}

          <span className={cn('ms-2 me-1 text-[11px] font-medium uppercase tracking-wide', dt.tertiary)}>
            {t('productsUi.filter.status')}
          </span>
          <button type="button" className={chip(statusFilter === 'ACTIVE')} onClick={() => { setStatusFilter('ACTIVE'); setPage(1) }}>
            {t('productsUi.status.active')}
          </button>
          <button type="button" className={chip(statusFilter === 'ARCHIVED')} onClick={() => { setStatusFilter('ARCHIVED'); setPage(1) }}>
            {t('productsUi.status.archived')}
          </button>

          {categories.length > 0 ? (
            <>
              <span className={cn('ms-2 me-1 text-[11px] font-medium uppercase tracking-wide', dt.tertiary)}>
                {t('products.catalog.filter.category')}
              </span>
              <FilterSelect
                aria-label={t('products.catalog.filter.category')}
                className={cn(filterSelect, 'h-7 max-w-[170px] rounded-full py-0 text-[12px]')}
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
            </>
          ) : null}

          <span className={cn('ms-2 me-1 text-[11px] font-medium uppercase tracking-wide', dt.tertiary)}>
            {t('productsUi.filter.stock')}
          </span>
          <button type="button" className={chip(stockFilter === 'all')} onClick={() => { setStockFilter('all'); setPage(1) }}>
            {t('productsUi.filter.all')}
          </button>
          <button type="button" className={chip(stockFilter === 'in')} onClick={() => { setStockFilter('in'); setPage(1) }}>
            {t('productsUi.filter.inStock')}
          </button>
          <button type="button" className={chip(stockFilter === 'low')} onClick={() => { setStockFilter('low'); setPage(1) }}>
            {t('productsUi.filter.low')}
          </button>
          <button type="button" className={chip(stockFilter === 'out')} onClick={() => { setStockFilter('out'); setPage(1) }}>
            {t('productsUi.kpi.outOfStock')}
          </button>

          <button
            type="button"
            className={cn(chip(unmappedOnly), 'ms-1')}
            onClick={() => {
              setUnmappedOnly((v) => !v)
              setPage(1)
            }}
          >
            {t('productsUi.filter.unlinked')}
            {(stats?.unmapped ?? 0) > 0 ? (
              <span className={cn('rounded-full bg-black/10 px-1 text-[10px] dark:bg-white/20', dt.nums)}>{stats!.unmapped}</span>
            ) : null}
          </button>
        </div>

        {error ? (
          <div className="flex items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
            <span>{error}</span>
            <button type="button" className={btnSecondary} onClick={() => void reload()}>
              {t('productsUi.retry')}
            </button>
          </div>
        ) : null}

        {loading ? (
          <div className="min-h-0 flex-1 overflow-auto">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="flex h-14 items-center gap-3 border-b border-neutral-100 px-3 dark:border-white/[0.06]"
              >
                <div className="size-10 animate-pulse rounded-lg bg-neutral-200 dark:bg-white/10" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <div className="h-3.5 w-2/5 animate-pulse rounded bg-neutral-200 dark:bg-white/10" />
                  <div className="h-3 w-1/5 animate-pulse rounded bg-neutral-100 dark:bg-white/[0.06]" />
                </div>
                <div className="h-3.5 w-16 animate-pulse rounded bg-neutral-100 dark:bg-white/[0.06]" />
              </div>
            ))}
          </div>
        ) : trulyEmpty ? (
          <div className={cn('flex min-h-0 flex-1 flex-col items-center justify-center gap-3 py-16', dt.secondary)}>
            <Package className="size-8 opacity-40" />
            <p className="text-[14px] font-medium text-neutral-800 dark:text-neutral-200">{t('products.empty')}</p>
            <p className="max-w-sm text-center text-[12px]">{t('productsUi.emptyHint')}</p>
            {canManage && connections.length ? (
              <button type="button" className={btnPrimary} onClick={() => openSyncDialog()}>
                <RefreshCw className="size-3.5" />
                {t('productsUi.emptyAction')}
              </button>
            ) : null}
          </div>
        ) : filteredEmpty ? (
          <div className={cn('flex min-h-0 flex-1 flex-col items-center justify-center gap-2 py-16', dt.secondary)}>
            <p className="text-[14px] font-medium text-neutral-800 dark:text-neutral-200">{t('productsUi.emptyFiltered')}</p>
            <button
              type="button"
              className={btnSecondary}
              onClick={() => {
                setQDraft('')
                setQ('')
                setStockFilter('all')
                setUnmappedOnly(false)
                setConnectionId('')
                setCategoryFilter('')
                setPage(1)
              }}
            >
              {t('productsUi.resetFilters')}
            </button>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-auto">
            <DataTable bare columns={columns} label={t('productsUi.kpi.products')} density="comfortable">
              {items.map((p) => {
                const open = expanded.has(p.id)
                const canExpand = p.variantsCount > 1
                // Quantity offers are not variants: they only show as the "Offres ×N" badge.
                const realVariants = (p.variants ?? []).filter((v) => !v.isQuantityOffer)
                const firstReal = realVariants[0]
                const tone = stockTone(p.available, p.lowStock)
                const subtitle =
                  p.variantsCount > 1
                    ? t('productsUi.variantsCount', { count: p.variantsCount })
                    : firstReal?.title && !isDefaultVariantTitle(String(firstReal.title))
                      ? firstReal.title
                      : null

                return (
                  <Fragment key={p.id}>
                    <DataTableRow
                      className="group h-14"
                      selected={selected.has(p.id)}
                      onOpen={() => openProduct(p.id)}
                    >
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
                        <div className="flex min-w-0 items-center gap-2.5">
                          {p.imageUrl ? (
                            <img src={p.imageUrl} alt="" className="size-10 shrink-0 rounded-[10px] object-cover" />
                          ) : (
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-neutral-100 dark:bg-white/10">
                              <Package className="size-4 opacity-50" />
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="flex min-w-0 items-center gap-1">
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className={cn('min-w-0 flex-1 truncate text-[14px] font-medium leading-5', dt.primary)}>
                                    {p.title}
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent>{p.title}</TooltipContent>
                              </Tooltip>
                              {/* Slot 28px fixe à droite du titre → flèches alignées entre lignes */}
                              <span className="inline-flex size-7 shrink-0 items-center justify-center">
                                {canExpand ? (
                                  <button
                                    type="button"
                                    aria-label={open ? t('productsUi.collapse') : t('productsUi.expand')}
                                    className={cn(btnGhostIcon, 'size-7')}
                                    onClick={(e) => toggleExpand(p.id, e)}
                                  >
                                    {open ? (
                                      <ChevronDown className="size-3.5" />
                                    ) : (
                                      <ChevronRight className="size-3.5" />
                                    )}
                                  </button>
                                ) : null}
                              </span>
                            </span>
                            {subtitle ? (
                              <span className="block truncate pe-8 text-[12px] text-neutral-500 dark:text-neutral-400">
                                {subtitle}
                              </span>
                            ) : null}
                          </span>
                        </div>
                      </DataTableCell>
                      <DataTableCell>
                        {p.category ? (
                          <span className={cn('text-[13px]', dt.primary)}>{p.category.name}</span>
                        ) : (
                          <span className={dt.tertiary}>{t('products.catalog.noCategory')}</span>
                        )}
                      </DataTableCell>
                      <DataTableCell>
                        <span className="inline-flex items-center gap-1.5">
                          <StockDot tone={tone} />
                          <span className={cn('text-[13px]', dt.primary)}>
                            {t('productsUi.inStockCount', { count: p.available == null ? '—' : p.available })}
                            <span className={cn('text-neutral-500 dark:text-neutral-400', dt.nums)}>
                              {' '}· {t('productsUi.variantsCount', { count: p.variantsCount })}
                            </span>
                          </span>
                          {p.available == null ? (
                            <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                              {t('productsUi.untracked')}
                            </span>
                          ) : p.outOfStock || p.available <= 0 ? (
                            <span className="rounded-md bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-700 dark:bg-red-950/50 dark:text-red-300">
                              {t('productsUi.kpi.outOfStock')}
                            </span>
                          ) : null}
                          {p.offerCount ? (
                            <span
                              className="rounded-md bg-sky-100 px-1.5 py-0.5 text-[10px] font-medium text-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
                              title={t('qcand.badgeTip')}
                            >
                              {t('qcand.badge', { list: offerMultiplesLabel(p.offerQuantities ?? []) })}
                            </span>
                          ) : null}
                        </span>
                      </DataTableCell>
                      {showChannels ? (
                        <DataTableCell>
                          <div className="flex items-center gap-1">
                            {p.channels.length
                              ? p.channels.map((c) => <ChannelLogo key={c.id} provider={c.provider} name={c.name} />)
                              : <span className={dt.tertiary}>—</span>}
                          </div>
                        </DataTableCell>
                      ) : null}
                      <DataTableCell>
                        <span
                          className={cn(
                            'inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium',
                            p.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                              : 'bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
                          )}
                        >
                          {p.status === 'ACTIVE' ? t('productsUi.status.active') : t('productsUi.status.archived')}
                        </span>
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
                                <DropdownMenuItem onSelect={() => openProduct(p.id)}>
                                  {t('productsUi.history')}
                                </DropdownMenuItem>
                                {p.status !== 'ARCHIVED' ? (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      onSelect={() => {
                                        if (!token) return
                                        void archiveProduct(token, p.id).then(() => reload({ soft: true }))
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

                    {open && canExpand
                      ? realVariants.map((v) => {
                          const vt = stockTone(v.available, v.lowStock)
                          return (
                            <DataTableRow key={v.id} className="h-12 bg-neutral-50/80 dark:bg-white/[0.02]">
                              <DataTableCell>{null}</DataTableCell>
                              <DataTableCell>
                                <div className="flex min-w-0 items-center gap-2 ps-[3.25rem]">
                                  <span className={cn('truncate text-[13px]', dt.primary)}>{v.title || t('productsUi.variantFallback')}</span>
                                  <span className={cn('shrink-0 font-mono text-[11px]', dt.nums, dt.secondary)}>
                                    {v.sku || '—'}
                                  </span>
                                  <span className={cn('shrink-0 text-[12px] tabular-nums', dt.nums, dt.secondary)}>
                                    {v.price == null ? '—' : formatMoney(v.price)}
                                  </span>
                                </div>
                              </DataTableCell>
                              <DataTableCell>{null}</DataTableCell>
                              <DataTableCell>
                                {v.inventoryTracked === false ? (
                                  <span className={cn('text-[12px]', dt.tertiary)}>{t('productsUi.untracked')}</span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5">
                                    <StockDot tone={vt} />
                                    <span className={cn('text-[13px] tabular-nums', dt.nums)}>
                                      <span className="text-neutral-500">{t('productsUi.availableLabel')}</span>{' '}
                                      <span className="font-medium">{v.available}</span>
                                    </span>
                                    <span className={cn('text-[12px] text-neutral-500', dt.nums)}>
                                      <PhysicalQty
                                        value={v.onHand}
                                        inBags={bagUnitsOf(v.byWarehouse)}
                                        inExpedition={expeditionUnitsOf(v.byWarehouse)}
                                      >
                                        {t('productsUi.onHand', { count: v.onHand ?? '—' })}
                                      </PhysicalQty>
                                      {invSettings?.stockSourceMode !== 'CHANNEL' && v.reserved
                                        ? t('productsUi.reservedShort', { count: v.reserved })
                                        : ''}
                                    </span>
                                    {canManage && invSettings?.stockSourceMode !== 'CHANNEL' ? (
                                      <input
                                        type="number"
                                        min={0}
                                        title={t('productsUi.reorderPoint')}
                                        aria-label={t('productsUi.reorderPointFor', { name: v.title })}
                                        defaultValue={v.reorderPoint}
                                        className="h-7 w-14 rounded border border-neutral-200 bg-white px-1.5 text-[11px] tabular-nums outline-none dark:border-white/10 dark:bg-white/[0.04]"
                                        onClick={(e) => e.stopPropagation()}
                                        onBlur={(e) => {
                                          if (!token) return
                                          const n = Math.max(0, Math.floor(Number(e.target.value) || 0))
                                          if (n === v.reorderPoint) return
                                          void setReorderPoint(token, v.id, n).then(() => reload({ soft: true }))
                                        }}
                                      />
                                    ) : (
                                      <span className={cn('text-[11px]', dt.tertiary)}>
                                        {t('productsUi.reorderShort', { count: v.reorderPoint })}
                                      </span>
                                    )}
                                  </span>
                                )}
                              </DataTableCell>
                              {showChannels ? <DataTableCell>{null}</DataTableCell> : null}
                              <DataTableCell>{null}</DataTableCell>
                              <DataTableCell>{null}</DataTableCell>
                            </DataTableRow>
                          )
                        })
                      : null}
                  </Fragment>
                )
              })}
            </DataTable>
            </div>

            {selected.size > 0 ? (
              <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-neutral-200 bg-neutral-50/90 px-3 py-2 dark:border-white/[0.08] dark:bg-white/[0.03]">
                <span className={cn('me-1 text-[13px] font-medium', dt.primary, dt.nums)}>
                  {t('productsUi.selectedCount', { count: selected.size })}
                </span>
                {canManage ? (
                  <>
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
                    <button
                      type="button"
                      disabled={bulkBusy}
                      className={btnSecondary}
                      onClick={() =>
                        void runBulk(t('productsUi.bulk.archiving'), (id) => patchProduct(token!, id, { status: 'ARCHIVED' }))
                      }
                    >
                      {t('productsUi.archive')}
                    </button>
                    <span className="mx-1 hidden h-5 w-px bg-neutral-300 sm:inline-block dark:bg-white/15" aria-hidden />
                    <span className={cn('text-[12px] font-medium', dt.secondary)}>
                      {t('products.catalog.bulk.assignCategory')}
                    </span>
                    <FilterSelect
                      aria-label={t('products.catalog.bulk.assignCategory')}
                      className={cn(filterSelect, 'h-7 max-w-[170px] rounded-full py-0 text-[12px]')}
                      value={assignCatId}
                      onValueChange={(next) => setAssignCatId(next)}
                    >
                      <FilterSelectItem value="">{t('products.create.noCategory')}</FilterSelectItem>
                      {categories.map((c) => (
                        <FilterSelectItem key={c.id} value={c.id}>
                          {c.name}
                        </FilterSelectItem>
                      ))}
                    </FilterSelect>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      className={btnSecondary}
                      onClick={() => {
                        if (!token) return
                        const ids = [...selected]
                        setBulkBusy(true)
                        void assignCategory(token, ids, assignCatId || null)
                          .then(() => {
                            toast.success(t('products.catalog.assigned', { count: ids.length }))
                            setSelected(new Set())
                            void reload({ soft: true })
                          })
                          .catch((err: Error) => setError(err.message))
                          .finally(() => setBulkBusy(false))
                      }}
                    >
                      {t('products.catalog.bulk.assign')}
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  disabled={bulkBusy}
                  className="ms-auto text-[12px] text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
                  onClick={() => setSelected(new Set())}
                >
                  {t('common.cancel')}
                </button>
              </div>
            ) : null}

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-neutral-200 px-3 py-2 dark:border-white/[0.08]">
              <span className={cn('text-[12px]', dt.secondary, dt.nums)}>
                {t('productsUi.range', {
                  from: (page - 1) * pageSize + 1,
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
                <span className={cn('text-[12px]', dt.nums, dt.secondary)}>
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
      </div>

      <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
        <DialogContent className="flex max-h-[88vh] max-w-3xl flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
          <DialogHeader className="shrink-0 border-b border-neutral-100 px-5 py-4 dark:border-white/[0.06]">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--brand-orange)_12%,white)] text-[var(--brand-orange)] dark:bg-[color-mix(in_srgb,var(--brand-orange)_18%,#1a1a1a)]">
                <GitCompareArrows className="size-4" strokeWidth={2.25} />
              </span>
              <div className="min-w-0 space-y-1">
                <DialogTitle className="text-[16px]">{t('productsUi.compareWithShop')}</DialogTitle>
                <DialogDescription className="text-[12px] leading-relaxed">
                  {t('productsUi.compare.desc')}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {compareBusy ? (
              <SkeletonTable rows={5} columns={4} />
            ) : compare ? (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-[12px] font-medium text-neutral-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-200">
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
                      <p className={cn('text-[11px] font-medium', dt.secondary)}>{kpi.label}</p>
                      <p
                        className={cn(
                          'mt-0.5 text-[22px] font-semibold tabular-nums tracking-tight',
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
                        <div className="min-w-0 text-[13px]">
                          <p className="font-semibold text-emerald-900 dark:text-emerald-100">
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
                        <p className={cn('text-[12px] font-medium', dt.secondary)}>
                          {t('productsUi.compare.rowsToReview', { count: issueRows.length })}
                          {compare.rows.filter((r) => r.mismatch || !r.inventoryTracked).length > 100
                            ? t('productsUi.compare.max100')
                            : ''}
                        </p>
                      </div>
                      <div className="max-h-[42vh] overflow-auto">
                        <table className="w-full text-left text-[12.5px]">
                          <thead className="sticky top-0 z-[1] bg-[#fafafa] dark:bg-[#242424]">
                            <tr className="text-[11px] uppercase tracking-[0.04em] text-neutral-500">
                              <th className="px-3.5 py-2.5 font-semibold">{t('productsUi.col.product')}</th>
                              <th className="px-3 py-2.5 font-semibold">{t('productsUi.compare.col.variant')}</th>
                              <th className="px-3 py-2.5 text-end font-semibold">{t('productsUi.compare.col.shop')}</th>
                              <th className="px-3 py-2.5 text-end font-semibold">After Lead</th>
                              <th className="px-3.5 py-2.5 text-end font-semibold">Δ</th>
                            </tr>
                          </thead>
                          <tbody>
                            {issueRows.map((r) => (
                              <tr
                                key={r.externalVariantId}
                                className={cn(
                                  'border-t border-neutral-100 dark:border-white/[0.06]',
                                  r.mismatch && 'bg-amber-50/50 dark:bg-amber-950/15',
                                  !r.inventoryTracked && !r.mismatch && 'bg-neutral-50/80 dark:bg-white/[0.02]',
                                )}
                              >
                                <td className="max-w-[200px] truncate px-3.5 py-2.5 font-medium text-neutral-900 dark:text-neutral-100">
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
                                </td>
                                <td className={cn('max-w-[140px] truncate px-3 py-2.5', dt.secondary)}>
                                  {r.variantTitle && !isDefaultVariantTitle(String(r.variantTitle))
                                    ? r.variantTitle
                                    : '—'}
                                </td>
                                <td className={cn('px-3 py-2.5 text-end tabular-nums', dt.nums)}>
                                  {r.inventoryTracked ? (
                                    (r.shopifyAvailable ?? '—')
                                  ) : (
                                    <span className="inline-flex items-center rounded-md bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                                      {t('productsUi.untracked')}
                                    </span>
                                  )}
                                </td>
                                <td className={cn('px-3 py-2.5 text-end tabular-nums', dt.nums, dt.primary)}>
                                  {r.afterLeadOnHand ?? '—'}
                                </td>
                                <td
                                  className={cn(
                                    'px-3.5 py-2.5 text-end tabular-nums font-semibold',
                                    dt.nums,
                                    r.delta != null && r.delta !== 0
                                      ? 'text-amber-700 dark:text-amber-300'
                                      : dt.secondary,
                                  )}
                                >
                                  {!r.inventoryTracked
                                    ? (r.note ?? '—')
                                    : r.delta == null
                                      ? '—'
                                      : r.delta > 0
                                        ? `+${r.delta}`
                                        : r.delta}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )
                })()}
              </div>
            ) : (
              <p className={cn('py-10 text-center text-[13px]', dt.secondary)}>{t('productsUi.compare.noResult')}</p>
            )}
          </div>

          <DialogFooter className="shrink-0 border-t border-neutral-100 px-5 py-3 dark:border-white/[0.06] sm:justify-end">
            <button type="button" className={btnSecondary} onClick={() => setCompareOpen(false)}>
              {t('productsUi.close')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={syncOpen}
        onOpenChange={(open) => {
          setSyncOpen(open)
          if (!open) {
            setSyncResult(null)
            setBusy(false)
          }
        }}
      >
        <DialogContent className="max-w-md gap-0 p-0 sm:max-w-lg">
          <DialogHeader className="border-b border-neutral-100 px-5 py-4 dark:border-white/[0.06]">
            <DialogTitle className="text-[16px]">{t('productsUi.sync.title')}</DialogTitle>
            <DialogDescription className="text-[12px] leading-relaxed">
              {t('productsUi.sync.desc')}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 px-5 py-4">
            {syncResult ? (
              <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div className="min-w-0 text-[13px]">
                  <p className="font-semibold text-emerald-900 dark:text-emerald-100">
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
              <p className="text-[12px] font-medium text-neutral-500">{t('productsUi.sync.shop')}</p>
              {connections.length <= 1 && selectedSyncConn ? (
                <div className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-neutral-50/80 px-3.5 py-3 dark:border-white/10 dark:bg-white/[0.03]">
                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-neutral-700 shadow-sm ring-1 ring-neutral-200/80 dark:text-neutral-200 dark:ring-white/10">
                    <Store className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">
                      {selectedSyncConn.name}
                    </p>
                    <p className="text-[11px] capitalize text-neutral-500">{selectedSyncConn.provider}</p>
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
                          <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{c.name}</span>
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
                <p className="text-[13px] font-medium text-neutral-900 dark:text-neutral-100">
                  {t('productsUi.sync.importStock')}
                </p>
                <p className="mt-0.5 text-[12px] leading-relaxed text-neutral-500">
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
          </div>

          <DialogFooter className="border-t border-neutral-100 px-5 py-3 dark:border-white/[0.06]">
            {syncResult ? (
              <Button type="button" onClick={() => setSyncOpen(false)}>
                {t('productsUi.sync.finished')}
              </Button>
            ) : (
              <>
                <Button type="button" variant="secondary" disabled={busy} onClick={() => setSyncOpen(false)}>
                  {t('common.cancel')}
                </Button>
                <Button type="button" loading={busy} disabled={!connections.length} onClick={runSync}>
                  <RefreshCw className="size-3.5" />
                  {busy ? t('productsUi.sync.running') : t('productsUi.sync.run')}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ImportProductsDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        token={token}
        onDone={() => void reload({ soft: true })}
        onError={setError}
      />
      <CreateProductDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        token={token}
        onCreated={() => {
          toast.success(t('products.create.created'))
          void reload({ soft: true })
        }}
        onError={setError}
      />

      <ProductDetailSheet
        productId={detailId}
        open={detailId != null}
        onOpenChange={(open) => {
          if (!open) closeProduct()
        }}
        onUpdated={() => void reload({ soft: true })}
      />
    </section>
  )
}
