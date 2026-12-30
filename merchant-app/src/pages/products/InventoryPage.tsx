import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ChevronDown,
  ClipboardCheck,
  Download,
  History,
  MoreHorizontal,
  PackagePlus,
  Search,
  SlidersHorizontal,
  Upload,
} from 'lucide-react'

import {
  Button,
  IconButton,
  SkeletonBar,
  SkeletonTable,
  skeletonBarWidth,
  toast,
  FilterSelect,
  FilterSelectItem,
  StatusBadge,
} from '@afterlead/ui'
import { hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { BrandChipsList } from '@/components/BrandChipsList'
import { dt, dtFont } from '@/components/data-table'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldHelp,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  useInventorySettingsQuery,
  useOrderSourcesQuery,
  useWarehousesQuery,
} from '@/lib/config-queries'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import {
  BUCKET_MOVE_REASONS,
  type BucketMoveAction,
} from '@/pages/products/stock-adjust-reasons'
import { moveBucketStock, type StockBucket } from '@/lib/stock-rules-api'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import {
  fetchQcItems,
  fetchStockInventoryStats,
  fetchStockVariants,
  setReorderPoint,
  type InventorySettings,
  type QcItem,
  type QcItemsResponse,
  type StockInventoryStats,
  type StockKitRow,
  type StockVariantRow,
  type WarehouseRow,
} from '@/lib/inventory-api'
import { fulfillmentProviderName, isProviderManaged } from '@/lib/wms-warehouse'
import { operationalWarehouses } from '@/lib/wms-warehouse'
import { displayProductTitle, isDefaultVariantTitle, variantSubtitle } from '@/lib/variant-display'
import { cn } from '@/lib/utils'
import { FREE_RECEPTION_PATH, type FreeReceptionState } from '@/lib/free-reception'
import { ProductDetailSheet } from '@/pages/products/ProductDetailPage'
import { StockActionsDialogs } from '@/pages/products/StockActionsDialogs'
import { StockCountDialog, type StockCountTarget } from '@/pages/products/StockCountDialog'
import { WarehouseStockChevron } from '@/pages/products/WarehouseStockChevron'
import { PhysicalQty } from '@/components/stock/PhysicalQty'
import { PrepackStockPill } from '@/pages/wms/handouts/PrepackStockPill'
import {
  btnGhostIcon,
  btnSecondary,
  filterSelect,
  searchField,
} from '@/pages/products/products-ui'
import { currentAppDateLocale, formatAppDateTime } from '@/lib/date-format'
import {
  StickyChromeFrame,
  StickyTableShell,
  useStickyTableChrome,
} from '@/components/layout/StickyTableShell'
import { IndexTable as DataTable, DataTableIdentity, type DataTableColumn } from '@afterlead/ui'

type StockFilter = 'all' | 'in' | 'low' | 'out' | 'qc'
type SortKey = 'available' | 'name' | 'lastMovement'

/** `counts` : même liste, entrée « Comptages & ajustements » (Entrepôt) — action principale = ajuster. */
const STOCK_LIST_STALE_MS = 30_000

const BUCKET_LABEL_KEYS: Record<BucketMoveAction, MessageKey> = {
  release: 'productsUi.inv.bucket.release',
  markDamaged: 'productsUi.inv.bucket.markDamaged',
  scrap: 'productsUi.inv.bucket.scrap',
}

export function InventoryPage({ mode = 'inventory' }: { mode?: 'inventory' | 'counts' | 'damaged' } = {}) {
  const { token } = useAuth()
  const queryScope = useQueryScope()
  const queryClient = useQueryClient()
  const invSettingsQ = useInventorySettingsQuery(token, queryScope)
  const sourcesQ = useOrderSourcesQuery(token, queryScope)
  const warehousesQ = useWarehousesQuery(token, queryScope)
  const { t } = useI18n()
  const canManage = hasUiPermission('inventory.adjust')
  const [items, setItems] = useState<StockVariantRow[]>([])
  const [kits, setKits] = useState<StockKitRow[]>([])
  const [kitsOpen, setKitsOpen] = useState(true)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [stats, setStats] = useState<StockInventoryStats | null>(null)
  const [invSettings, setInvSettings] = useState<InventorySettings | null>(null)
  const [connections, setConnections] = useState<Array<{ id: string; name: string }>>([])
  const [q, setQ] = useState('')
  const [qDraft, setQDraft] = useState('')
  const [stockFilter, setStockFilter] = useState<StockFilter>(mode === 'damaged' ? 'qc' : 'all')
  const [connectionId, setConnectionId] = useState('')
  const [pickedWarehouseId, setWarehouseId] = useState('')
  const wms = useWmsWarehouse()
  const warehouseId = mode === 'counts' ? (wms.warehouseId ?? '') : pickedWarehouseId
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([])
  const [sort, setSort] = useState<SortKey>('name')
  const [loading, setLoading] = useState(true)
  /** Once we have painted rows, refetches keep them (no skeleton flash). */
  const hasPaintedRowsRef = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [stockOpen, setStockOpen] = useState<'receive' | 'adjust' | 'csv' | 'transfer' | null>(null)
  const [bulkLines, setBulkLines] = useState<
    | Array<{
        variantId: string
        label?: string
        productTitle?: string
        variantTitle?: string
        sku?: string | null
        imageUrl?: string | null
        available?: number
        qty?: number
      }>
    | undefined
  >()
  const [includeNonPhysical, setIncludeNonPhysical] = useState(false)
  const navigate = useNavigate()
  const showSuccessToast = useCallback(
    (message: string) =>
      toast.success(message, {
        durationMs: 6000,
        action: { label: t('inventory.toast.viewMovements'), onClick: () => navigate('/app/products/inventory?tab=mouvements') },
      }),
    [navigate, t],
  )
  const [bucketAction, setBucketAction] = useState<{
    row: StockVariantRow
    from: StockBucket
    to: StockBucket
    labelKey: MessageKey
    reason: string
    maxQty: number
    warehouseId?: string
  } | null>(null)
  const [bucketQty, setBucketQty] = useState('1')
  const [bucketBusy, setBucketBusy] = useState(false)
  const [bucketError, setBucketError] = useState<string | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [qcData, setQcData] = useState<QcItemsResponse | null>(null)
  const [qcSelected, setQcSelected] = useState<Set<string>>(new Set())
  const [qcBusy, setQcBusy] = useState(false)
  const [countTarget, setCountTarget] = useState<StockCountTarget | null>(null)
  const canTransfer = operationalWarehouses(warehouses).filter((w) => !w.archivedAt && w.active).length >= 2

  const channelLocked = invSettings?.stockSourceMode === 'CHANNEL'
  const pageSize = 50

  const waitingWarehouse = mode === 'counts' && wms.loading
  const [pageWarehouseId, setPageWarehouseId] = useState(warehouseId)
  if (pageWarehouseId !== warehouseId) {
    setPageWarehouseId(warehouseId)
    setPage(1)
  }

  // Shared TanStack config queries — do not re-fetch settings / sources / warehouses here.
  useEffect(() => {
    if (invSettingsQ.data) setInvSettings(invSettingsQ.data)
  }, [invSettingsQ.data])
  useEffect(() => {
    if (!sourcesQ.data?.connections) return
    setConnections(
      sourcesQ.data.connections.map((c) => ({
        id: c.id,
        name: c.name || c.externalAccountId || c.id,
      })),
    )
  }, [sourcesQ.data])
  useEffect(() => {
    if (!warehousesQ.data) return
    setWarehouses((Array.isArray(warehousesQ.data) ? warehousesQ.data : []).filter((w) => !w.archivedAt))
  }, [warehousesQ.data])

  const variantFilters = useMemo(
    () => ({
      q: q || undefined,
      stock: stockFilter === 'qc' ? 'all' : stockFilter,
      connectionId: connectionId || undefined,
      warehouseId: warehouseId || undefined,
      sort,
      page,
      pageSize,
      includeNonPhysical,
    }),
    [q, stockFilter, connectionId, warehouseId, sort, page, pageSize, includeNonPhysical],
  )
  const statsFilters = useMemo(
    () => ({ warehouseId: warehouseId || null, includeNonPhysical }),
    [warehouseId, includeNonPhysical],
  )

  const reload = useCallback(async () => {
    if (!token || waitingWarehouse || !queryScope) return
    // Keep previous rows on filter/refetch — skeleton only before the first paint.
    if (!hasPaintedRowsRef.current) setLoading(true)
    setError(null)
    try {
      const [list, st] = await Promise.all([
        queryClient.fetchQuery({
          queryKey: queryKeys.stock.variants(queryScope, variantFilters),
          queryFn: () =>
            fetchStockVariants(token, {
              q: variantFilters.q,
              stock: variantFilters.stock,
              connectionId: variantFilters.connectionId,
              warehouseId: variantFilters.warehouseId,
              sort: variantFilters.sort,
              page: variantFilters.page,
              pageSize: variantFilters.pageSize,
              includeNonPhysical: variantFilters.includeNonPhysical,
            }),
          staleTime: STOCK_LIST_STALE_MS,
        }),
        queryClient.fetchQuery({
          queryKey: queryKeys.stock.stats(queryScope, statsFilters),
          queryFn: () =>
            fetchStockInventoryStats(token, warehouseId || undefined, includeNonPhysical),
          staleTime: STOCK_LIST_STALE_MS,
        }),
      ])
      setItems(list.items)
      setKits(list.kits ?? [])
      setTotal(list.total)
      setStats(st)
      hasPaintedRowsRef.current = true
    } catch (err) {
      setError(err instanceof Error ? err.message : t('productsUi.error'))
    } finally {
      setLoading(false)
    }
  }, [token, waitingWarehouse, queryScope, queryClient, variantFilters, statsFilters, warehouseId, includeNonPhysical, t])

  useEffect(() => {
    void reload()
  }, [reload])

  const loadQc = useCallback(async () => {
    if (!token) return
    const res = await fetchQcItems(token)
    setQcData(res)
  }, [token])

  useEffect(() => {
    if (stockFilter !== 'qc') return
    setQcData(null)
    void loadQc().catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
  }, [stockFilter, loadQc, t])

  const qcKey = (item: QcItem) => `${item.variantId}|${item.warehouseId}`
  const qcVisible = (qcData?.items ?? []).filter(
    (item) => !warehouseId || item.warehouseId === warehouseId,
  )

  function qcAgeLabel(ageHours: number): string {
    if (ageHours < 48) return t('inventory.qc.ageHours', { count: Math.max(1, Math.round(ageHours)) })
    return t('inventory.qc.ageDays', { count: Math.floor(ageHours / 24) })
  }

  async function runQcBulk(to: StockBucket, actionLabel: string) {
    if (!token || qcBusy) return
    const chosen = qcVisible.filter((item) => qcSelected.has(qcKey(item)))
    if (!chosen.length) return
    setQcBusy(true)
    setError(null)
    let done = 0
    try {
      for (const item of chosen) {
        await moveBucketStock(token, {
          variantId: item.variantId,
          warehouseId: item.warehouseId,
          fromBucket: 'QC',
          toBucket: to,
          qty: item.qty,
          reason: actionLabel,
        })
        done += 1
      }
      showSuccessToast(t('inventory.qc.movedToast', { count: done, action: actionLabel }))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setQcBusy(false)
      setQcSelected(new Set())
      void loadQc().catch(() => undefined)
      void reload()
    }
  }

  useEffect(() => {
    const t = window.setTimeout(() => {
      setPage(1)
      setQ(qDraft.trim())
    }, 250)
    return () => window.clearTimeout(t)
  }, [qDraft])

  function openBucketAction(
    row: StockVariantRow,
    from: StockBucket,
    to: StockBucket,
    action: BucketMoveAction,
  ) {
    const whRow = (row.byWarehouse ?? []).find((w) =>
      from === 'QC' ? (w.qualityControl ?? 0) > 0 : from === 'ENDOMMAGE' ? (w.damaged ?? 0) > 0 : true,
    )
    const maxQty =
      from === 'QC' ? (whRow?.qualityControl ?? row.qualityControl ?? 0) : (whRow?.damaged ?? row.damaged ?? 0)
    setBucketAction({
      row,
      from,
      to,
      labelKey: BUCKET_LABEL_KEYS[action],
      reason: BUCKET_MOVE_REASONS[action],
      maxQty,
      warehouseId: warehouseId || whRow?.warehouseId || invSettings?.defaultWarehouse?.id,
    })
    setBucketQty(String(Math.max(1, maxQty)))
    setBucketError(null)
  }

  async function confirmBucketAction() {
    if (!token || !bucketAction) return
    const qty = Math.floor(Number(bucketQty) || 0)
    if (qty <= 0 || qty > bucketAction.maxQty) {
      setBucketError(t('productsUi.inv.qtyRange', { max: bucketAction.maxQty }))
      return
    }
    setBucketBusy(true)
    setBucketError(null)
    try {
      const res = await moveBucketStock(token, {
        variantId: bucketAction.row.variantId,
        warehouseId: bucketAction.warehouseId,
        fromBucket: bucketAction.from,
        toBucket: bucketAction.to,
        qty,
        reason: bucketAction.reason,
      })
      setBucketAction(null)
      showSuccessToast(
        res.moved > 0
          ? t('productsUi.inv.bucketMoved', {
              count: res.moved,
              action: t(bucketAction.labelKey).toLowerCase(),
            })
          : t('productsUi.inv.nothingToMove'),
      )
      void reload()
    } catch (err) {
      setBucketError(err instanceof Error ? err.message : t('productsUi.error'))
    } finally {
      setBucketBusy(false)
    }
  }

  /** Warehouses the count can target: where the product has stock, else the workspace's own warehouses. */
  function countTargetOf(row: StockVariantRow): StockCountTarget | null {
    const own = operationalWarehouses(warehouses).filter((w) => w.active && !w.archivedAt)
    const held = (row.byWarehouse ?? []).filter((w) => w.warehouseId && own.some((o) => o.id === w.warehouseId))
    const list = held.length
      ? held.map((w) => ({ id: w.warehouseId, name: w.warehouseName }))
      : own.map((w) => ({ id: w.id, name: w.name }))
    if (!list.length) return null
    const preferred = warehouseId || invSettings?.defaultWarehouse?.id
    return {
      variantId: row.variantId,
      title: [row.productTitle, variantSubtitle(row.variantTitle)].filter(Boolean).join(' — '),
      warehouses: list,
      warehouseId: list.find((w) => w.id === preferred)?.id ?? list[0]!.id,
    }
  }

  async function applyReorder(row: StockVariantRow, next: number) {
    if (!token || channelLocked) return
    const prev = row.reorderPoint
    setItems((prevRows) =>
      prevRows.map((r) => (r.variantId === row.variantId ? { ...r, reorderPoint: next } : r)),
    )
    try {
      await setReorderPoint(token, row.variantId, next)
    } catch (err) {
      setItems((prevRows) =>
        prevRows.map((r) => (r.variantId === row.variantId ? { ...r, reorderPoint: prev } : r)),
      )
      setError(err instanceof Error ? err.message : t('productsUi.inv.reorderError'))
    }
  }

  function lineFromRow(r: StockVariantRow, qty = 1) {
    return {
      variantId: r.variantId,
      productTitle: r.productTitle,
      variantTitle: r.variantTitle,
      sku: r.sku,
      imageUrl: r.imageUrl,
      available: r.available ?? r.onHand,
      byWarehouse: r.byWarehouse?.map((w) => ({
        warehouseId: w.warehouseId,
        available: w.available,
      })),
      qty,
    }
  }

  function openFreeReception(lines?: ReturnType<typeof lineFromRow>[]) {
    const state: FreeReceptionState = { receiveLines: lines }
    navigate(FREE_RECEPTION_PATH, { state })
  }

  function openTransferForRow(r: StockVariantRow) {
    setBulkLines([lineFromRow(r, 1)])
    setStockOpen('transfer')
  }

  function openBulk(kind: 'receive' | 'adjust' | 'transfer') {
    const lines = items.filter((r) => selected.has(r.variantId)).map((r) => lineFromRow(r, 1))
    if (kind === 'receive') {
      openFreeReception(lines)
      return
    }
    setBulkLines(lines)
    setStockOpen(kind)
  }

  function exportCsv() {
    const canSeeCosts = hasUiPermission('analytics.view_costs')
    const header = [
      'product',
      'variant',
      'sku',
      ...(canSeeCosts ? ['costPrice'] : []),
      'available',
      'reserved',
      'onHand',
      'reorderPoint',
      'awaiting',
      'lastMovement',
    ]
    const lines = [
      header.join(','),
      ...items.map((r) =>
        [
          JSON.stringify(r.productTitle),
          JSON.stringify(r.variantTitle),
          JSON.stringify(r.sku ?? ''),
          ...(canSeeCosts ? [r.costPrice ?? ''] : []),
          r.available ?? '',
          r.reserved,
          r.onHand,
          r.reorderPoint,
          r.awaitingOrdersCount,
          r.lastMovementAt ?? '',
        ].join(','),
      ),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `inventaire-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const sourceLabel = useMemo(() => {
    if (!invSettings) return '…'
    if (invSettings.stockSourceMode === 'CHANNEL') {
      const name = invSettings.masterConnection?.name ?? t('productsUi.sourceShopFallback')
      const provider = invSettings.masterConnection?.provider
      const providerLabel =
        provider === 'woocommerce'
          ? 'WooCommerce'
          : provider === 'shopify'
            ? 'Shopify'
            : (provider ?? t('productsUi.sourceShopFallback'))
      return `${name} (${providerLabel})`
    }
    return 'After Lead'
  }, [invSettings, t])

  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const chrome = useStickyTableChrome()
  const tableToolbarBorder =
    'border-b border-neutral-200 bg-card dark:border-white/[0.08]'

  const selectionConfig =
    canManage && !channelLocked
      ? {
          selectedKeys: selected,
          onChange: (next: Set<string>) => setSelected(next),
        }
      : undefined

  const qcColumns = useMemo((): Array<DataTableColumn<QcItem>> => {
    return [
      {
        id: 'product',
        header: t('inventory.qc.col.product'),
        hasSubtitle: true,
        cell: (item) => (
          <DataTableIdentity name={item.productTitle} subtitle={item.variantTitle ?? undefined} />
        ),
      },
      { id: 'sku', header: t('inventory.qc.col.sku'), cell: (item) => item.sku ?? '—' },
      { id: 'warehouse', header: t('inventory.qc.col.warehouse'), cell: (item) => item.warehouseName },
      { id: 'qty', header: t('inventory.qc.col.qty'), align: 'end', cell: (item) => item.qty },
      {
        id: 'since',
        header: t('inventory.qc.col.since'),
        cell: (item) => (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className={item.overdue ? 'font-medium text-red-600 dark:text-red-400' : dt.secondary}>
                {qcAgeLabel(item.ageHours)}
              </span>
              {item.overdue ? (
                <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-body-xs text-red-800 dark:bg-red-500/15 dark:text-red-200">
                  {t('inventory.qc.overdue')}
                </span>
              ) : null}
            </span>
            <span className={cn('block text-body-xs', dt.tertiary)} title={formatAppDateTime(item.enteredAt)}>
              {new Date(item.enteredAt).toLocaleDateString(currentAppDateLocale())}
            </span>
          </>
        ),
      },
      {
        id: 'orders',
        header: t('inventory.qc.col.orders'),
        secondary: true,
        cell: (item) =>
          item.orders.length ? item.orders.map((o) => o.externalNumber ?? o.id).join(', ') : '—',
      },
    ]
  }, [t])

  const inventoryColumns = useMemo((): Array<DataTableColumn<StockVariantRow>> => {
    return [
      {
        id: 'product',
        header: t('productsUi.col.product'),
        hasSubtitle: true,
        cell: (r) => {
          const sub = variantSubtitle(r.variantTitle)
          const used = (r.usedInKits ?? [])
            .map((k) => {
              const name = isDefaultVariantTitle(k.variantTitle) ? k.productTitle : k.variantTitle
              return `${name} ×${k.qty}`
            })
            .join(' · ')
          const usedLine = used ? t('productsUi.inv.usedIn', { list: used }) : null
          return (
            <DataTableIdentity
              name={r.productTitle}
              subtitle={
                sub || usedLine ? (
                  <>
                    {sub ? <span className="block truncate">{sub}</span> : null}
                    {usedLine ? <span className="block truncate">{usedLine}</span> : null}
                  </>
                ) : undefined
              }
              imageUrl={r.imageUrl}
              avatar={
                !r.imageUrl ? (
                  <span className="inline-flex size-9 items-center justify-center rounded-lg bg-neutral-100 dark:bg-white/10">
                    <PackagePlus className="size-3.5 text-neutral-400" />
                  </span>
                ) : undefined
              }
            />
          )
        },
      },
      {
        id: 'sku',
        header: 'SKU',
        cell: (r) => <span className={cn(dt.nums, dt.secondary)}>{r.sku ?? '—'}</span>,
      },
      {
        id: 'brands',
        header: t('productsUi.col.brands'),
        cell: (r) => <BrandChipsList brands={r.brands} />,
      },
      {
        id: 'onHand',
        header: t('productsUi.inv.col.onHand'),
        align: 'end',
        cell: (r) => (
          <>
            <PhysicalQty value={r.onHand} inBags={r.inBags} inExpedition={r.inExpedition} />
            {(r.withPacker ?? 0) > 0 ? (
              <span className="block text-body-xs font-normal text-amber-600 dark:text-amber-400">
                {t('productsUi.inv.withPacker', { n: r.withPacker ?? 0 })}
              </span>
            ) : null}
          </>
        ),
      },
      {
        id: 'committed',
        header: t('productsUi.inv.col.committed'),
        align: 'end',
        cell: (r) => r.reserved,
      },
      {
        id: 'unavailable',
        header: t('products.inventory.col.unavailable'),
        align: 'end',
        cell: (r) => (
          <span
            title={t('products.inventory.unavailableDetail', {
              qc: r.qualityControl ?? 0,
              damaged: r.damaged ?? 0,
            })}
          >
            {(r.qualityControl ?? 0) + (r.damaged ?? 0) > 0 ? (
              <span className="font-medium text-amber-600 dark:text-amber-400">
                {(r.qualityControl ?? 0) + (r.damaged ?? 0)}
              </span>
            ) : (
              <span className={dt.secondary}>—</span>
            )}
          </span>
        ),
      },
      {
        id: 'available',
        header: t('productsUi.inv.col.available'),
        align: 'end',
        cell: (r) => {
          const parcelOnly = (invSettingsQ.data?.reservationMode ?? invSettings?.reservationMode) === 'PARCEL_ONLY'
          if (parcelOnly && r.inventoryTracked) {
            const bags = r.inBags ?? 0
            const loose = Math.max(0, r.onHand - bags - (r.inExpedition ?? 0))
            return (
              <div className="flex flex-col items-end gap-0.5 tabular-nums">
                <span className={cn(dt.nums, 'font-semibold')}>
                  {t('productsUi.inv.col.loose')} {loose}
                </span>
                <span className={cn(dt.secondary, 'text-body-xs')}>
                  {t('productsUi.inv.col.inReadyBags')} {bags}
                </span>
              </div>
            )
          }
          return r.inventoryTracked && !channelLocked && canManage && r.available != null ? (
            <div className="inline-flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
              <WarehouseStockChevron
                total={r.available}
                byWarehouse={r.byWarehouse}
                reorderPoint={r.reorderPoint}
                singleWarehouseId={warehouseId || null}
              />
              {r.negativeStock || r.available < 0 ? (
                <StatusBadge tone="critical">{t('productsUi.stock.negative')}</StatusBadge>
              ) : null}
              {countTargetOf(r) ? (
                <IconButton
                  variant="ghost"
                  size="icon-sm"
                  className="text-neutral-500"
                  label={t('productsUi.count.action')}
                  icon={<ClipboardCheck className="size-3.5" />}
                  onClick={() => setCountTarget(countTargetOf(r))}
                />
              ) : null}
            </div>
          ) : (
            <span className={cn('inline-flex items-center justify-end gap-1 tabular-nums font-semibold', dt.nums)}>
              {r.inventoryTracked ? (r.available ?? '—') : t('productsUi.untracked')}
              {r.available != null && r.available < 0 ? (
                <StatusBadge tone="critical">{t('productsUi.stock.negative')}</StatusBadge>
              ) : null}
            </span>
          )
        },
      },
      {
        id: 'reorder',
        header: t('productsUi.inv.col.reorder'),
        align: 'end',
        cell: (r) =>
          !channelLocked && canManage ? (
            <input
              type="number"
              min={0}
              className={cn(
                'ms-auto h-7 w-14 rounded-md border border-transparent bg-transparent px-1 text-end text-body-sm outline-none hover:border-neutral-200 focus:border-neutral-300 dark:hover:border-white/10',
                dt.nums,
              )}
              defaultValue={r.reorderPoint}
              key={`${r.variantId}-${r.reorderPoint}`}
              onClick={(e) => e.stopPropagation()}
              onBlur={(e) => {
                const next = Math.max(0, Math.floor(Number(e.target.value) || 0))
                if (next !== r.reorderPoint) void applyReorder(r, next)
              }}
            />
          ) : (
            <span className={cn('tabular-nums', dt.nums)}>{r.reorderPoint}</span>
          ),
      },
      {
        id: 'history',
        header: t('products.inventory.history'),
        className: 'w-10',
        cell: (r) => (
          <Button
            asChild
            size="icon-sm"
            variant="ghost"
            aria-label={t('products.inventory.history')}
            title={t('products.inventory.history')}
            onClick={(e) => e.stopPropagation()}
          >
            <Link to={`/app/products/inventory?tab=mouvements&variantId=${encodeURIComponent(r.variantId)}`}>
              <History className="size-4" />
            </Link>
          </Button>
        ),
      },
      {
        id: 'actions',
        header: '',
        className: 'w-10',
        cell: (r) => (
          <div onClick={(e) => e.stopPropagation()}>
            <DropdownMenu>
              <DropdownMenuTrigger className={cn(btnGhostIcon, 'size-8')} aria-label={t('productsUi.actions')}>
                <MoreHorizontal className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onSelect={() => setDetailId(r.productId)}>
                  {t('productsUi.inv.viewProduct')}
                </DropdownMenuItem>
                {canManage && !channelLocked ? (
                  <>
                    <DropdownMenuItem onSelect={() => openFreeReception([lineFromRow(r, 1)])}>
                      <PackagePlus className="size-3.5" />
                      {t('productsUi.inv.receiveRow')}
                    </DropdownMenuItem>
                    {canTransfer ? (
                      <DropdownMenuItem onSelect={() => openTransferForRow(r)}>
                        <SlidersHorizontal className="size-3.5" />
                        {t('productsUi.inv.transferRow')}
                      </DropdownMenuItem>
                    ) : null}
                    {(r.qualityControl ?? 0) > 0 ? (
                      <>
                        <DropdownMenuItem onSelect={() => openBucketAction(r, 'QC', 'DISPONIBLE', 'release')}>
                          {t('productsUi.inv.qcOk')}
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => openBucketAction(r, 'QC', 'ENDOMMAGE', 'markDamaged')}>
                          {t('productsUi.inv.qcKo')}
                        </DropdownMenuItem>
                      </>
                    ) : null}
                    {(r.damaged ?? 0) > 0 ? (
                      <DropdownMenuItem onSelect={() => openBucketAction(r, 'ENDOMMAGE', 'RETIRE', 'scrap')}>
                        {t('productsUi.inv.damagedScrap')}
                      </DropdownMenuItem>
                    ) : null}
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      },
    ]
  }, [
    canManage,
    canTransfer,
    channelLocked,
    t,
    warehouseId,
    invSettings?.reservationMode,
    invSettingsQ.data?.reservationMode,
  ])

  const headerLoading = loading && !hasPaintedRowsRef.current && stockFilter !== 'qc'

  return (
    <StickyTableShell
      className={cn('relative min-h-0 flex-1 bg-surface-1 antialiased', dt.primary)}
      contentClassName="gap-0"
      style={dtFont}
      padded={false}
    >
      <div
        data-skeleton-block="header"
        className="mb-3 flex shrink-0 flex-wrap items-start justify-between gap-3"
      >
        <div>
          <h1 className={cn('text-page-title', dt.primary)}>
            {mode === 'counts'
              ? t('nav.tab.comptage')
              : mode === 'damaged'
                ? t('nav.tab.endommage')
                : t('nav.products.inventory')}{' '}
          </h1>
          <p className={cn('mt-0.5 text-body-sm', dt.secondary)}>
            {headerLoading ? (
              <SkeletonBar width={280} className="max-w-full" />
            ) : (
              <>
                {t('productsUi.inv.stockSource')}{' '}
                <span className="rounded-md bg-neutral-200/80 px-1.5 py-0.5 text-body-xs text-neutral-800 dark:bg-white/10 dark:text-neutral-200">
                  {sourceLabel}
                </span>
                {mode === 'inventory' ? (
                  <>
                    {' '}
                    <PrepackStockPill warehouseId={warehouseId || null} linkable={canManage} />
                  </>
                ) : null}
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {mode === 'counts' ? (
            wms.warehouse ? (
              <span className={cn('text-body-sm', dt.secondary)}>
                {t('wms.wh.scope', { name: wms.warehouse.name })}
              </span>
            ) : headerLoading ? (
              <SkeletonBar width={120} className="!h-5" />
            ) : null
          ) : (
            <label className="flex items-center gap-2">
              <span className={cn('text-label-sm font-medium', dt.secondary)}>
                {t('products.inventory.location')}
              </span>
              <FilterSelect
                className={filterSelect}
                value={warehouseId}
                onValueChange={(next) => {
                  setWarehouseId(next)
                  setPage(1)
                }}
                aria-label={t('products.inventory.location')}
              >
                <FilterSelectItem value="">{t('products.inventory.allLocations')}</FilterSelectItem>
                {warehouses.map((w) => (
                  <FilterSelectItem key={w.id} value={w.id}>
                    {w.name}
                    {w.isDefault ? t('productsUi.stock.defaultSuffix') : ''}
                    {isProviderManaged(w) && w.fulfillmentProvider
                      ? ` · ${t('warehouses.managedBy', { provider: fulfillmentProviderName(w.fulfillmentProvider) })}`
                      : ''}
                  </FilterSelectItem>
                ))}
              </FilterSelect>
            </label>
          )}
          {canManage && !channelLocked && mode === 'counts' ? (
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                setBulkLines(undefined)
                setStockOpen('adjust')
              }}
            >
              <SlidersHorizontal />
              {t('products.inventory.countAdjust')}
            </Button>
          ) : null}
          {canManage && !channelLocked && mode === 'inventory' ? (
            <Button type="button" variant="primary" onClick={() => openFreeReception()}>
              <PackagePlus />
              {t('productsUi.inv.receiveStock')}
            </Button>
          ) : null}
          {canManage ? (
            <DropdownMenu>
              <DropdownMenuTrigger className={btnSecondary}>
                {t('productsUi.actions')}
                <ChevronDown className="size-3.5 opacity-60" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {!channelLocked ? (
                  <>
                    <DropdownMenuItem
                      onSelect={() => {
                        setBulkLines(undefined)
                        setStockOpen('adjust')
                      }}
                    >
                      <SlidersHorizontal className="size-3.5" />
                      {t('productsUi.inv.adjustment')}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        setBulkLines(undefined)
                        setStockOpen('csv')
                      }}
                    >
                      <Upload className="size-3.5" />
                      {t('productsUi.inv.importCsv')}
                    </DropdownMenuItem>
                    {canTransfer ? (
                      <DropdownMenuItem
                        onSelect={() => {
                          setBulkLines(undefined)
                          setStockOpen('transfer')
                        }}
                      >
                        <SlidersHorizontal className="size-3.5" />
                        {t('productsUi.inv.transfer')}
                      </DropdownMenuItem>
                    ) : null}
                  </>
                ) : null}
                <DropdownMenuItem onSelect={() => exportCsv()}>
                  <Download className="size-3.5" />
                  {t('productsUi.inv.exportCsv')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>

      {channelLocked ? (
        <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-body-md text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100">
          {t('productsUi.inv.channelLocked', { source: sourceLabel })}
        </div>
      ) : null}

      <div
        data-skeleton-block="kpi"
        className={cn(
          'mb-3 grid shrink-0 grid-cols-2 gap-2',
          channelLocked ? 'sm:grid-cols-3 lg:grid-cols-6' : 'sm:grid-cols-5',
          stockFilter === 'qc' && 'hidden',
        )}
      >
        {(
          [
            { label: t('products.inventory.kpi.products'), value: stats?.trackedProducts ?? '—', hint: null as string | null },
            { label: t('productsUi.filter.inStock'), value: stats?.inStock ?? '—', hint: null },
            { label: t('productsUi.kpi.lowStock'), value: stats?.lowStock ?? '—', hint: null },
            { label: t('productsUi.kpi.outOfStock'), value: stats?.outOfStock ?? '—', hint: null },
            ...(channelLocked
              ? [{ label: t('productsUi.untracked'), value: stats?.untracked ?? '—', hint: null as string | null }]
              : []),
            {
              label: t('productsUi.inv.kits'),
              value: stats
                ? t('productsUi.inv.kits.kpiValue', { count: stats.kits ?? kits.length, possible: stats.kitsPossible ?? 0 })
                : '—',
              hint: null,
            },
          ] as const
        ).map((k, i) => (
          <div
            key={k.label}
            className="rounded-xl border border-surface-border bg-surface-2 shadow-card px-3 py-2.5"
          >
            {loading && !hasPaintedRowsRef.current ? (
              <>
                <SkeletonBar width={skeletonBarWidth(i)} className="max-w-[120px]" />
                <SkeletonBar value width={48} className="mt-0.5" />
              </>
            ) : (
              <>
                <p className={cn('text-body-xs', dt.secondary)}>{k.label}</p>
                <p className={cn('mt-0.5 text-heading-lg tabular-nums', dt.primary, dt.nums)}>
                  {k.value}
                </p>
                {k.hint ? (
                  <p className="mt-0.5 text-body-xs text-amber-700 dark:text-amber-300">{k.hint}</p>
                ) : null}
              </>
            )}
          </div>
        ))}
      </div>

      {error ? <p className="mb-2 text-body-md text-red-600">{error}</p> : null}

      <div className="min-w-0 overflow-visible rounded-xl border border-surface-border bg-surface-2 shadow-card">
        {stockFilter === 'qc' ? (
          qcData == null ? (
            <SkeletonTable rows={6} columns={5} className="p-4" />
          ) : (
            <>
              <StickyChromeFrame
                chrome={chrome}
                toolbar={
                  <div
                    ref={chrome.toolbarRowRef}
                    data-skeleton-block="table"
                    className={cn('flex flex-wrap items-center gap-2 px-3 py-2.5', tableToolbarBorder)}
                  >
                    <span className={cn('text-body-sm', dt.secondary)}>
                      {t('inventory.qc.summary', { qty: qcData.totalQty, hours: qcData.thresholdHours })}
                    </span>
                    {qcSelected.size > 0 && canManage && !channelLocked ? (
                      <>
                        <span className="mx-1 h-4 w-px bg-neutral-200 dark:bg-neutral-700" />
                        <span className="text-body-sm">
                          {t('inventory.qc.selectedCount', { count: qcSelected.size })}
                        </span>
                        <button type="button" className={btnSecondary} disabled={qcBusy} onClick={() => void runQcBulk('DISPONIBLE', t('inventory.qc.resell'))}>
                          {t('inventory.qc.resell')}
                        </button>
                        <button type="button" className={btnSecondary} disabled={qcBusy} onClick={() => void runQcBulk('ENDOMMAGE', t('inventory.qc.damaged'))}>
                          {t('inventory.qc.damaged')}
                        </button>
                        <button type="button" className={btnSecondary} disabled={qcBusy} onClick={() => void runQcBulk('RETIRE', t('inventory.qc.scrap'))}>
                          {t('inventory.qc.scrap')}
                        </button>
                        <button type="button" className={btnGhostIcon} disabled={qcBusy} onClick={() => setQcSelected(new Set())}>
                          {t('common.cancel')}
                        </button>
                      </>
                    ) : null}
                  </div>
                }
              >
                <DataTable
                  className="rounded-none border-0 shadow-none"
                  rows={qcVisible}
                  columns={qcColumns}
                  rowKey={(item) => qcKey(item)}
                  pageSize={Math.max(qcVisible.length, 1)}
                  emptyTitle={t('inventory.qc.empty')}
                  selection={
                    canManage && !channelLocked
                      ? { selectedKeys: qcSelected, onChange: (next) => setQcSelected(next) }
                      : undefined
                  }
                  aria-label={t('inventory.qc.summary', {
                    qty: qcData?.totalQty ?? 0,
                    hours: qcData?.thresholdHours ?? 0,
                  })}
                />
              </StickyChromeFrame>
            </>
          )
        ) : loading && !hasPaintedRowsRef.current ? (
          <>
            <div className={cn('flex flex-wrap items-center gap-2 px-3 py-2.5', tableToolbarBorder)}>
              <div className="h-9 min-w-[200px] flex-1 rounded-lg border border-input" />
              <div className="h-8 w-32 rounded-lg border border-input" />
              <div className="h-8 w-28 rounded-lg border border-input" />
            </div>
            <div className="p-3">
              <SkeletonTable
                rows={8}
                columnWidths={['40px', '2fr', '1fr', '140px', '90px', '90px', '90px', '90px', '80px', '40px', '40px']}
                cellKinds={['icon', 'long', 'medium', 'money', 'money', 'money', 'money', 'short', 'icon', 'icon']}
                doubleLineColumns={[1]}
              />
            </div>
          </>
        ) : (
          <>
            <StickyChromeFrame
              chrome={chrome}
              toolbar={
                <div
                  ref={chrome.toolbarRowRef}
                  data-skeleton-block="table"
                  className={cn('px-3 py-2.5', tableToolbarBorder)}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[200px] flex-1">
                      <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-neutral-400" />
                      <input
                        type="search"
                        name="app-search"
                        autoComplete="off"
                        className={cn(searchField, 'ps-8')}
                        placeholder={t('productsUi.searchPh')}
                        value={qDraft}
                        onChange={(e) => setQDraft(e.target.value)}
                      />
                    </div>
                    {(
                      [
                        ['all', t('productsUi.filter.all')],
                        ['in', t('productsUi.filter.inStock')],
                        ['low', t('productsUi.kpi.lowStock')],
                        ['out', t('productsUi.kpi.outOfStock')],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className={cn(
                          'inline-flex h-8 items-center rounded-full border px-2.5 text-body-sm',
                          stockFilter === id
                            ? 'border-neutral-900 bg-neutral-900 text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900'
                            : 'border-neutral-200 bg-white text-neutral-600 dark:border-white/10 dark:bg-white/[0.04]',
                        )}
                        onClick={() => {
                          setStockFilter(id)
                          setPage(1)
                        }}
                      >
                        {label}
                      </button>
                    ))}
                    <FilterSelect
                      className={filterSelect}
                      value={connectionId}
                      onValueChange={(next) => {
                        setConnectionId(next)
                        setPage(1)
                      }}
                    >
                      <FilterSelectItem value="">{t('productsUi.inv.allChannels')}</FilterSelectItem>
                      {connections.map((c) => (
                        <FilterSelectItem key={c.id} value={c.id}>
                          {c.name}
                        </FilterSelectItem>
                      ))}
                    </FilterSelect>
                    <FilterSelect
                      className={filterSelect}
                      value={sort}
                      onValueChange={(next) => {
                        setSort(next as SortKey)
                        setPage(1)
                      }}
                    >
                      <FilterSelectItem value="name">{t('productsUi.inv.sort.name')}</FilterSelectItem>
                      <FilterSelectItem value="available">{t('productsUi.inv.sort.available')}</FilterSelectItem>
                      <FilterSelectItem value="lastMovement">{t('productsUi.inv.sort.lastMovement')}</FilterSelectItem>
                    </FilterSelect>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-label-sm text-neutral-600 dark:text-neutral-300">
                      <input
                        type="checkbox"
                        checked={includeNonPhysical}
                        onChange={(e) => {
                          setIncludeNonPhysical(e.target.checked)
                          setPage(1)
                        }}
                      />
                      {t('productsUi.inv.showNonPhysical')}
                    </label>
                  </div>
                  {selected.size > 0 && canManage && !channelLocked ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-neutral-200 bg-surface-2 px-3 py-2 text-body-sm dark:border-white/10">
                      <span className="font-medium">{t('productsUi.inv.selectedCount', { count: selected.size })}</span>
                      <button type="button" className={btnSecondary} onClick={() => openBulk('receive')}>
                        {t('productsUi.inv.receive')}
                      </button>
                      <button type="button" className={btnSecondary} onClick={() => openBulk('adjust')}>
                        {t('productsUi.inv.adjustment')}
                      </button>
                      {canTransfer ? (
                        <button type="button" className={btnSecondary} onClick={() => openBulk('transfer')}>
                          {t('productsUi.inv.transfer')}
                        </button>
                      ) : null}
                      <button type="button" className={btnGhostIcon} onClick={() => setSelected(new Set())}>
                        {t('common.cancel')}
                      </button>
                    </div>
                  ) : null}
                </div>
              }
            >
                <DataTable
                  className="rounded-none border-0 shadow-none"
                  rows={items}
                  columns={inventoryColumns}
                  rowKey={(r) => r.variantId}
                  pageSize={pageSize}
                  onRowClick={(r) => setDetailId(r.productId)}
                  selection={selectionConfig}
                  emptyTitle={t('productsUi.inv.noVariants')}
                  aria-label={t('nav.products.inventory')}
                />
              </StickyChromeFrame>
            </>
        )}
      </div>

      {stockFilter !== 'qc' ? (
      <div className="mt-2 flex h-8 shrink-0 items-center justify-between gap-2 text-body-sm">
        {loading && !hasPaintedRowsRef.current ? (
          <>
            <SkeletonBar width={120} />
            <div className="flex items-center gap-2">
              <span className="inline-block h-8 w-24 rounded-lg border border-input" />
              <SkeletonBar width={56} />
              <span className="inline-block h-8 w-24 rounded-lg border border-input" />
            </div>
          </>
        ) : (
          <>
            <span className={dt.secondary}>
              {t('productsUi.inv.variantsTotal', { count: total })}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={btnSecondary}
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                {t('productsUi.inv.previous')}
              </button>
              <span className={cn('tabular-nums', dt.nums)}>
                {page} / {pageCount}
              </span>
              <button
                type="button"
                className={btnSecondary}
                disabled={page >= pageCount}
                onClick={() => setPage((p) => p + 1)}
              >
                {t('productsUi.inv.next')}
              </button>
            </div>
          </>
        )}
      </div>
      ) : null}

      {stockFilter !== 'qc' && kits.length > 0 ? (
        <div className="mt-3 shrink-0 rounded-xl border border-surface-border bg-surface-2 shadow-card">
          <button
            type="button"
            className="flex w-full items-center gap-2 px-3 py-2.5 text-start"
            aria-expanded={kitsOpen}
            onClick={() => setKitsOpen((v) => !v)}
          >
            <ChevronDown className={cn('size-4 text-content-secondary transition-transform', !kitsOpen && '-rotate-90')} />
            <span className={cn('text-body-md font-medium', dt.primary)}>{t('productsUi.inv.kits')}</span>
            <span className={cn('text-body-sm', dt.secondary)}>
              {t('productsUi.inv.kits.kpiValue', {
                count: stats?.kits ?? kits.length,
                possible: stats?.kitsPossible ?? 0,
              })}
            </span>
          </button>
          {kitsOpen ? (
            <div className="border-t border-surface-border-subtle">
              <table className="w-full text-body-sm">
                <thead>
                  <tr className={cn('text-th text-content-secondary', dt.secondary)}>
                    <th className="px-3 py-2 text-start font-medium">{t('productsUi.col.product')}</th>
                    <th className="px-3 py-2 text-start font-medium">{t('productsUi.inv.kits.composition')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('productsUi.inv.kits.possible')}</th>
                    <th className="px-3 py-2 text-start font-medium">{t('productsUi.inv.kits.limiting')}</th>
                  </tr>
                </thead>
                <tbody>
                  {kits.map((k) => {
                    const name = displayProductTitle(k.productTitle, k.variantTitle, k.productTitle)
                    const composition = k.kitComponents
                      .map((c) => `${c.qty}× ${displayProductTitle(c.title, null, c.title ?? '—')}`)
                      .join(' + ')
                    return (
                      <tr
                        key={k.variantId}
                        className="cursor-pointer border-t border-surface-border-subtle hover:bg-surface-hover"
                        onClick={() => setDetailId(k.productId)}
                      >
                        <td className={cn('px-3 py-2', dt.primary)}>{name}</td>
                        <td className={cn('px-3 py-2', dt.secondary)}>{composition || '—'}</td>
                        <td className={cn('px-3 py-2 text-end tabular-nums', dt.nums, dt.primary)}>
                          {t('packs.kitsPossible', { count: k.kitsPossible })}
                        </td>
                        <td className={cn('px-3 py-2', dt.secondary)}>{k.kitLimiting?.title ?? '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ) : null}

      <StockCountDialog target={countTarget} onClose={() => setCountTarget(null)} onDone={() => void reload()} />

      {token && canManage ? (
        <StockActionsDialogs
          token={token}
          open={stockOpen}
          initialLines={bulkLines}
          defaultWarehouseId={warehouseId || invSettings?.defaultWarehouse?.id}
          locationsOn={invSettings?.wmsEnabled !== false}
          onClose={() => {
            setStockOpen(null)
            setBulkLines(undefined)
          }}
          onDone={(meta) => {
            setSelected(new Set())
            void reload()
            if (meta?.kind === 'receive') showSuccessToast(t('productsUi.inv.received'))
            else if (meta?.kind === 'transfer') showSuccessToast(t('productsUi.inv.transferred'))
            else if (meta?.kind === 'adjust') showSuccessToast(t('productsUi.inv.adjusted'))
          }}
          lockedReason={
            channelLocked
              ? t('productsUi.inv.lockedReason', {
                  source: invSettings?.masterConnection?.name ?? t('productsUi.inv.theStore'),
                })
              : null
          }
        />
      ) : null}

      <Modal open={Boolean(bucketAction)} onOpenChange={(o) => { if (!o) setBucketAction(null) }}>
        <ModalContent size="sm">
          <ModalHeader
            icon={<PackagePlus className="size-4" strokeWidth={2} />}
            title={bucketAction ? t(bucketAction.labelKey) : ''}
            onClose={() => setBucketAction(null)}
          />
          <ModalBody>
            {bucketAction ? (
              <p className="text-body-md text-neutral-500">
                {t('productsUi.inv.bucketDesc', {
                  product: bucketAction.row.productTitle,
                  count: bucketAction.maxQty,
                })}
              </p>
            ) : null}
            <div>
              <ModalFieldLabel htmlFor="bucket-qty">{t('productsUi.inv.quantity')}</ModalFieldLabel>
              <input
                id="bucket-qty"
                type="number"
                min={1}
                max={bucketAction?.maxQty ?? 1}
                value={bucketQty}
                onChange={(e) => setBucketQty(e.target.value)}
                className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-body-md outline-none focus:border-neutral-500 dark:border-neutral-600 dark:bg-neutral-950"
              />
            </div>
            {bucketError ? <ModalFieldHelp error>{bucketError}</ModalFieldHelp> : null}
          </ModalBody>
          <ModalFooter
            cancelLabel={t('common.cancel')}
            onCancel={() => setBucketAction(null)}
            confirmLabel={bucketAction ? t(bucketAction.labelKey) : t('productsUi.inv.confirm')}
            confirmDisabled={bucketBusy}
            confirmLoading={bucketBusy}
            onConfirm={() => void confirmBucketAction()}
          />
        </ModalContent>
      </Modal>

      <ProductDetailSheet
        productId={detailId}
        open={detailId != null}
        onOpenChange={(open) => {
          if (!open) setDetailId(null)
        }}
        onUpdated={() => void reload()}
      />
    </StickyTableShell>
  )
}

/** Coût d’achat — éditable uniquement Inventaire / fiche produit (≠ prix canal). */
