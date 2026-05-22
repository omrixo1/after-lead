import {
  AlertTriangle,
  ChevronDown,
  Columns2,
  Eye,
  ListFilter,
  History,
  Loader2,
  MoreHorizontal,
  Package,
  Plus,
  RefreshCw,
  Store,
  Trash2,
  Truck,
  Warehouse,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useId, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useVirtualizer } from '@tanstack/react-virtual'

import { useAuth } from '@/auth/auth-context'
import { useFulfillmentNavigation } from '@/context/fulfillment-navigation-context'
import { Button } from '@/components/ui/button'
import { StoreConnectionCallout } from '@/components/ui/store-connection-callout'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { SkeletonTable, SkeletonText } from '@/components/ui/Skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ApiError } from '@/lib/api'
import { getActiveShopifyShopDomain } from '@/lib/active-shopify-shop'
import { academyCard } from '@/lib/academy-ui'
import {
  applyManualInventoryAdjustment,
  deleteInventoryItem,
  getInventoryItemWarehouseStock,
  getInventorySourceStatus,
  initialStockImportFromShopify,
  listInventoryChannelIntegrations,
  getInventoryStockSummary,
  listInventoryLevels,
  listWarehouses,
  syncInventoryFromChannel,
  transferInventoryFromFulfillment,
  upsertReorderRule,
  type InventoryLevelRow,
  type InventorySourceStatus,
  type InventoryWarehouseStockRow,
  type WarehouseRow,
} from '@/lib/inventory-api'
import {
  academyPrimarySolidButtonClass,
  academySuccessBgSoft,
  academySuccessIconTile,
  academySuccessSolid,
  academySuccessText,
} from '@/lib/academy-ui'
import { InventoryMovementsDialog } from '@/components/inventory/inventory-movements-dialog'
import { WarehousesPanel } from '@/components/warehouses/warehouses-panel'
import {
  getInventoryLevelsSessionCache,
  getWarehousesSessionCache,
  inventoryLevelsCacheKey,
  invalidateInventoryLevelsSessionCache,
  readWarehousesLocalCache,
  setInventoryLevelsSessionCache,
  setWarehousesSessionCache,
  writeWarehousesLocalCache,
} from '@/lib/inventory-session-cache'
import { cn } from '@/lib/utils'

type InventoryViewTab = 'stock' | 'warehouses'

const INVENTORY_VIEW_TABS: { id: InventoryViewTab; label: string }[] = [
  { id: 'stock', label: 'Niveaux de stock' },
  { id: 'warehouses', label: 'Entrepôts' },
]

const inventoryViewTabClass = (active: boolean) =>
  cn(
    'min-w-0 flex-1 rounded-lg px-2 py-2 text-center text-sm font-medium transition-colors sm:px-3',
    active
      ? 'bg-white text-[#1F2937] shadow-sm dark:bg-card dark:text-foreground'
      : 'text-muted-foreground hover:text-foreground',
  )

function formatUpdated(iso: string) {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

function formatImportedDateLong(iso: string) {
  try {
    return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(new Date(iso))
  } catch {
    return iso
  }
}

function displaySku(s: string | null | undefined): string {
  const t = typeof s === 'string' ? s.trim() : ''
  return t ? t : '—'
}

function parseQty(raw: string): number | undefined {
  const t = raw.replace(/\s/g, '').replace(',', '.')
  if (t === '') return undefined
  const n = Number.parseInt(t, 10)
  if (!Number.isFinite(n) || n < 1) return undefined
  return n
}

const INVENTORY_FILTER_MENU_CLASS =
  'max-h-[min(420px,calc(100vh-8rem))] overflow-y-auto rounded-xl border border-slate-200/80 bg-white/95 p-1.5 shadow-xl backdrop-blur-sm dark:border-border dark:bg-card/95'

function inventoryFilterPillClass(active: boolean): string {
  return cn(
    'inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-left text-sm font-medium leading-none shadow-xs outline-none transition-all duration-200',
    'border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#1F2937]/25 hover:shadow-sm',
    'focus-visible:border-[#1F2937]/35 focus-visible:ring-2 focus-visible:ring-[#1F2937]/20',
    'dark:border-border dark:bg-card dark:text-foreground dark:hover:border-primary/30',
    active && 'border-[#1F2937]/30 bg-[#1F2937]/[0.06]',
  )
}

const INVENTORY_STATUS_LABELS: Record<'all' | 'ok' | 'low' | 'out', string> = {
  all: 'Tous les statuts',
  ok: 'OK',
  low: 'Stock bas',
  out: 'Rupture',
}

type InventoryColumnId =
  | 'name'
  | 'internal'
  | 'reserved'
  | 'available'
  | 'damaged'
  | 'min'
  | 'status'
  | 'fulfillment'
  | 'updated'

const INVENTORY_COLUMN_ORDER: InventoryColumnId[] = [
  'name',
  'internal',
  'reserved',
  'available',
  'damaged',
  'min',
  'status',
  'fulfillment',
  'updated',
]

const INVENTORY_COLUMN_META: Record<InventoryColumnId, { label: string }> = {
  name: { label: 'Désignation' },
  internal: { label: 'Stock ERP' },
  reserved: { label: 'Réservé' },
  available: { label: 'Qté disponible' },
  damaged: { label: 'Endommagé' },
  min: { label: 'Seuil mini' },
  status: { label: 'Statut' },
  fulfillment: { label: 'Centre logistique' },
  updated: { label: 'Mis à jour' },
}

const HIDDEN_INVENTORY_COLUMNS_STORAGE_KEY = 'erp_inventory_hidden_columns_v1'

function loadHiddenInventoryColumns(): Set<InventoryColumnId> {
  try {
    const raw = localStorage.getItem(HIDDEN_INVENTORY_COLUMNS_STORAGE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return new Set()
    const next = new Set(
      parsed.filter((x): x is InventoryColumnId =>
        INVENTORY_COLUMN_ORDER.includes(x as InventoryColumnId),
      ),
    )
    next.delete('available')
    return next
  } catch {
    return new Set()
  }
}

function persistHiddenInventoryColumns(hidden: Set<InventoryColumnId>) {
  try {
    localStorage.setItem(HIDDEN_INVENTORY_COLUMNS_STORAGE_KEY, JSON.stringify([...hidden]))
  } catch {
    // ignore
  }
}

type ModalKind = 'closed' | 'adjust' | 'fromFc'

export function InventoryPage() {
  const { token } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const { isReady: fulfillmentNavReady, showInventoryPage, hasConnectedStore, deliveryDropdownOptions } =
    useFulfillmentNavigation()
  const viewTab: InventoryViewTab =
    searchParams.get('tab') === 'warehouses' ? 'warehouses' : 'stock'

  const setViewTab = (tab: InventoryViewTab) => {
    if (tab === 'stock') {
      setSearchParams({}, { replace: true })
      return
    }
    setSearchParams({ tab: 'warehouses' }, { replace: true })
  }
  const modalId = useId()
  const [levels, setLevels] = useState<InventoryLevelRow[]>([])
  const [totalQuantityDamaged, setTotalQuantityDamaged] = useState(0)
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([])
  const [statusFilter, setStatusFilter] = useState<'all' | 'ok' | 'low' | 'out'>('all')
  const [warehouseFilter, setWarehouseFilter] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [inventoryRefreshing, setInventoryRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [modalKind, setModalKind] = useState<ModalKind>('closed')
  const [modalRow, setModalRow] = useState<InventoryLevelRow | null>(null)
  const [transferQty, setTransferQty] = useState('1')
  const [adjustDelta, setAdjustDelta] = useState('')
  const [adjustDirection, setAdjustDirection] = useState<'add' | 'remove'>('add')
  const [adjustWhStock, setAdjustWhStock] = useState<InventoryWarehouseStockRow[] | null>(null)
  const [adjustWarehouseId, setAdjustWarehouseId] = useState('')
  const [adjustWhLoading, setAdjustWhLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [movementRow, setMovementRow] = useState<InventoryLevelRow | null>(null)
  const [detailsRow, setDetailsRow] = useState<InventoryLevelRow | null>(null)
  const [detailsWhStock, setDetailsWhStock] = useState<InventoryWarehouseStockRow[] | null>(null)
  const [detailsWhLoading, setDetailsWhLoading] = useState(false)
  const [ruleRow, setRuleRow] = useState<InventoryLevelRow | null>(null)
  const [ruleMin, setRuleMin] = useState('5')
  const [ruleBusy, setRuleBusy] = useState(false)
  const [syncBoutiquesBusy, setSyncBoutiquesBusy] = useState(false)
  const [initialImportBusy, setInitialImportBusy] = useState(false)
  const [sourceStatus, setSourceStatus] = useState<InventorySourceStatus | null>(null)
  const [hiddenColumns, setHiddenColumns] = useState<Set<InventoryColumnId>>(() =>
    loadHiddenInventoryColumns(),
  )
  const inventoryTableScrollRef = useRef<HTMLDivElement | null>(null)
  const prevViewTabRef = useRef<InventoryViewTab>(viewTab)

  const inventoryEnabled = showInventoryPage
  const hasFulfillmentCenter = deliveryDropdownOptions.includes('fulfillment')
  const managesErpStock = deliveryDropdownOptions.includes('internal') || deliveryDropdownOptions.includes('externe')

  const filtersActive =
    statusFilter !== 'all' ||
    warehouseFilter !== 'all' ||
    Boolean(searchQuery.trim())

  const visibleColumnIds = useMemo(
    () =>
      INVENTORY_COLUMN_ORDER.filter((id) => {
        if (id === 'fulfillment' && !hasFulfillmentCenter) return false
        if (id === 'available') return true
        return !hiddenColumns.has(id)
      }),
    [hasFulfillmentCenter, hiddenColumns],
  )
  const inventoryVirtualizer = useVirtualizer({
    count: levels.length,
    getScrollElement: () => inventoryTableScrollRef.current,
    estimateSize: () => 52,
    overscan: 12,
  })
  const inventoryVirtualRows = levels.length > 80 ? inventoryVirtualizer.getVirtualItems() : null
  const inventoryRenderedRows = inventoryVirtualRows
    ? inventoryVirtualRows.map((row) => levels[row.index]).filter((row): row is InventoryLevelRow => Boolean(row))
    : levels
  const inventoryPaddingTop = inventoryVirtualRows?.[0]?.start ?? 0
  const inventoryPaddingBottom =
    inventoryVirtualRows && inventoryVirtualRows.length > 0
      ? Math.max(
          0,
          inventoryVirtualizer.getTotalSize() - inventoryVirtualRows[inventoryVirtualRows.length - 1].end,
        )
      : 0
  const inventoryColSpan = visibleColumnIds.length + 2

  function toggleColumn(id: InventoryColumnId, show: boolean) {
    if (id === 'available') return
    setHiddenColumns((prev) => {
      const next = new Set(prev)
      const visibleCount = INVENTORY_COLUMN_ORDER.filter((col) => {
        if (col === 'fulfillment' && !hasFulfillmentCenter) return false
        if (col === 'available') return true
        return !next.has(col)
      }).length
      if (!show && visibleCount <= 1 && !next.has(id)) return prev
      if (show) next.delete(id)
      else next.add(id)
      persistHiddenInventoryColumns(next)
      return next
    })
  }

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300)
    return () => window.clearTimeout(t)
  }, [searchQuery])

  const warehouseFilterLabel = useMemo(() => {
    if (warehouseFilter === 'all') return 'Tous les entrepôts'
    return warehouses.find((w) => w.id === warehouseFilter)?.name ?? 'Entrepôt'
  }, [warehouseFilter, warehouses])

  const levelsCacheKey = useMemo(
    () =>
      inventoryLevelsCacheKey({
        status: statusFilter === 'all' ? undefined : statusFilter,
        warehouseId: warehouseFilter === 'all' ? undefined : warehouseFilter,
        search: debouncedSearch || undefined,
        limit: 200,
      }),
    [statusFilter, warehouseFilter, debouncedSearch],
  )

  const load = useCallback(
    async (opts?: { force?: boolean }) => {
      if (!token || viewTab !== 'stock') return
      const cached = !opts?.force ? getInventoryLevelsSessionCache(levelsCacheKey) : null
      const hadCache = Boolean(cached)
      if (cached) {
        setLevels(cached.levels)
        setWarehouses(cached.warehouses)
        setSourceStatus(cached.sourceStatus)
        setTotalQuantityDamaged(cached.totalQuantityDamaged ?? 0)
        setLoading(false)
        setInventoryRefreshing(true)
        setError(null)
      } else {
        setLoading(true)
        setInventoryRefreshing(false)
        setError(null)
      }
      try {
        const warehouseIdForSummary =
          warehouseFilter === 'all' ? undefined : warehouseFilter
        const [levelsPayload, stockSummary, warehouseRows, src] = await Promise.all([
          listInventoryLevels(token, {
            status: statusFilter === 'all' ? undefined : statusFilter,
            warehouseId: warehouseIdForSummary,
            search: debouncedSearch || undefined,
            limit: 200,
          }),
          getInventoryStockSummary(token, warehouseIdForSummary),
          listWarehouses(token),
          getInventorySourceStatus(token).catch(() => null),
        ])
        const damagedTotal =
          stockSummary.totalQuantityDamaged ??
          levelsPayload.summary?.totalQuantityDamaged ??
          0
        setLevels(levelsPayload.data)
        setTotalQuantityDamaged(damagedTotal)
        setWarehouses(warehouseRows)
        setSourceStatus(src)
        setWarehousesSessionCache(warehouseRows)
        writeWarehousesLocalCache(token, warehouseRows)
        setInventoryLevelsSessionCache(levelsCacheKey, {
          levels: levelsPayload.data,
          warehouses: warehouseRows,
          sourceStatus: src,
          totalQuantityDamaged: damagedTotal,
        })
      } catch (e) {
        if (!hadCache) {
          setLevels([])
          setSourceStatus(null)
        }
        setError(e instanceof ApiError ? e.message : 'Impossible de charger l’inventaire.')
      } finally {
        setLoading(false)
        setInventoryRefreshing(false)
      }
    },
    [token, viewTab, levelsCacheKey, debouncedSearch, statusFilter, warehouseFilter],
  )

  const resolveShopifyChannelIntegrationId = useCallback(async () => {
    if (!token) throw new ApiError(400, 'Session requise.')
    const integrations = await listInventoryChannelIntegrations(token)
    const activeDomain = getActiveShopifyShopDomain()?.trim().toLowerCase() ?? null
    const shopifyInts = integrations.filter((i) => i.type === 'SHOPIFY')
    const matched =
      activeDomain &&
      shopifyInts.find((i) => (i.shopDomain ?? '').trim().toLowerCase() === activeDomain)
    const integration = matched ?? shopifyInts[0]
    if (!integration) {
      throw new ApiError(
        400,
        'Aucune intégration canal Shopify connectée. Liez une boutique puis réessayez.',
      )
    }
    return integration.id
  }, [token])

  const syncCatalogSkus = useCallback(async () => {
    if (!token) return
    setSyncBoutiquesBusy(true)
    setError(null)
    try {
      const id = await resolveShopifyChannelIntegrationId()
      await syncInventoryFromChannel(token, { channelIntegrationId: id })
      await load()
    } catch (e) {
      setError(
        e instanceof ApiError ? e.message : 'Synchronisation du catalogue impossible.',
      )
    } finally {
      setSyncBoutiquesBusy(false)
    }
  }, [token, load, resolveShopifyChannelIntegrationId])

  const runInitialStockImport = useCallback(async () => {
    if (!token) return
    setInitialImportBusy(true)
    setError(null)
    try {
      const id = await resolveShopifyChannelIntegrationId()
      await initialStockImportFromShopify(token, { channelIntegrationId: id })
      await load()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Import du stock initial impossible.')
    } finally {
      setInitialImportBusy(false)
    }
  }, [token, load, resolveShopifyChannelIntegrationId])

  useEffect(() => {
    if (viewTab !== 'stock' || !fulfillmentNavReady || !inventoryEnabled) {
      prevViewTabRef.current = viewTab
      return
    }
    const fromWarehouses = prevViewTabRef.current === 'warehouses'
    prevViewTabRef.current = viewTab
    if (fromWarehouses) invalidateInventoryLevelsSessionCache()
    void load({ force: fromWarehouses })
  }, [load, viewTab, fulfillmentNavReady, inventoryEnabled])

  useEffect(() => {
    if (viewTab !== 'warehouses' || !token || !fulfillmentNavReady || !inventoryEnabled) return
    const cached = getWarehousesSessionCache() ?? readWarehousesLocalCache(token)
    if (cached?.length) setWarehouses(cached)
  }, [viewTab, token, fulfillmentNavReady, inventoryEnabled])

  useEffect(() => {
    if (modalKind !== 'adjust' || !modalRow || !token) return

    let cancelled = false
    setAdjustWhLoading(true)
    setAdjustWhStock(null)
    setFormError(null)

    void getInventoryItemWarehouseStock(token, modalRow.id)
      .then((data) => {
        if (cancelled) return
        const rows = data.warehouses
        setAdjustWhStock(rows)
        const ids = new Set(rows.map((w) => w.warehouseId))
        const preferred =
          warehouseFilter !== 'all' && ids.has(warehouseFilter)
            ? warehouseFilter
            : modalRow.warehouseId && ids.has(modalRow.warehouseId)
              ? modalRow.warehouseId
              : rows.find((w) => w.quantityInternal > 0)?.warehouseId ?? rows[0]?.warehouseId ?? ''
        setAdjustWarehouseId(preferred)
      })
      .catch(() => {
        if (!cancelled) setFormError('Impossible de charger les stocks par entrepôt.')
      })
      .finally(() => {
        if (!cancelled) setAdjustWhLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [modalKind, modalRow?.id, modalRow?.warehouseId, token, warehouseFilter])

  useEffect(() => {
    if (!detailsRow || !token) {
      setDetailsWhStock(null)
      setDetailsWhLoading(false)
      return
    }
    let cancelled = false
    setDetailsWhLoading(true)
    setDetailsWhStock(null)
    void getInventoryItemWarehouseStock(token, detailsRow.id)
      .then((data) => {
        if (!cancelled) setDetailsWhStock(data.warehouses)
      })
      .catch(() => {
        if (!cancelled) setDetailsWhStock([])
      })
      .finally(() => {
        if (!cancelled) setDetailsWhLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [detailsRow?.id, token])

  const detailsWhStockVisible = useMemo(() => {
    if (!detailsWhStock?.length) return []
    return detailsWhStock.filter(
      (w) =>
        w.quantityInternal > 0 ||
        w.quantityReserved > 0 ||
        (w.quantityDamaged ?? 0) > 0,
    )
  }, [detailsWhStock])

  const stockAtAdjustWarehouse = useMemo(() => {
    if (!adjustWhStock?.length || !adjustWarehouseId) return null
    return adjustWhStock.find((w) => w.warehouseId === adjustWarehouseId) ?? null
  }, [adjustWhStock, adjustWarehouseId])

  const totals = useMemo(() => {
    let internal = 0
    let fulfillment = 0
    let incoming = 0
    let out = 0
    let stockValue = 0
    for (const r of levels) {
      internal += r.quantityInternal
      fulfillment += r.quantityFulfillment
      incoming += r.quantityIncoming
      if (r.quantityAvailable === 0) out += 1
      stockValue += r.quantityInternal * r.costPrice
    }
    return {
      internal,
      fulfillment,
      incoming,
      out,
      stockValue,
      damaged: totalQuantityDamaged,
      skus: levels.length,
    }
  }, [levels, totalQuantityDamaged])

  function closeModal() {
    setModalKind('closed')
    setModalRow(null)
    setFormError(null)
    setTransferQty('1')
    setAdjustDelta('')
    setAdjustDirection('add')
    setAdjustWhStock(null)
    setAdjustWarehouseId('')
    setAdjustWhLoading(false)
  }

  function openAdjust(row: InventoryLevelRow) {
    setFormError(null)
    setAdjustDelta('')
    setAdjustDirection('add')
    setModalRow(row)
    setModalKind('adjust')
  }

  function openFromFc(row: InventoryLevelRow) {
    setFormError(null)
    setTransferQty('1')
    setModalRow(row)
    setModalKind('fromFc')
  }

  async function onTransferSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!token || !modalRow) return
    const q = parseQty(transferQty)
    if (q === undefined) {
      setFormError('Indiquez une quantité entière ≥ 1.')
      return
    }
    setBusy(true)
    setFormError(null)
    try {
      if (modalKind === 'fromFc') {
        await transferInventoryFromFulfillment(token, modalRow.id, q)
      }
      closeModal()
      await load()
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Transfert impossible.')
    } finally {
      setBusy(false)
    }
  }

  async function onAdjustmentSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!token || !modalRow) return
    if (!adjustWarehouseId.trim()) {
      setFormError('Sélectionnez un entrepôt.')
      return
    }
    const qty = parseQty(adjustDelta)
    if (qty === undefined) {
      setFormError('Indiquez une quantité entière ≥ 1.')
      return
    }
    const delta = adjustDirection === 'add' ? qty : -qty
    setBusy(true)
    setFormError(null)
    try {
      await applyManualInventoryAdjustment(token, modalRow.id, delta, {
        warehouseId: adjustWarehouseId.trim(),
      })
      closeModal()
      await load()
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Ajustement impossible.')
    } finally {
      setBusy(false)
    }
  }

  async function onDelete(row: InventoryLevelRow) {
    if (!token) return
    if (
      !window.confirm(
        `Supprimer l’article ${displaySku(row.sku)} — ${row.name} ? Cette action est définitive.`,
      )
    ) {
      return
    }
    try {
      await deleteInventoryItem(token, row.id)
      await load()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Suppression impossible.')
    }
  }

  const modalOpen = modalKind !== 'closed'

  if (!fulfillmentNavReady) {
    return (
      <div className="space-y-6">
        <article className={cn(academyCard, 'px-6 py-12')}>
          <div
            className="flex justify-center py-10"
            aria-busy="true"
            aria-live="polite"
          >
            <Loader2
              className="size-8 animate-spin text-[#1F2937] dark:text-primary"
              aria-hidden
            />
          </div>
        </article>
      </div>
    )
  }

  if (!inventoryEnabled) {
    if (!hasConnectedStore) {
      return (
        <div className="space-y-6">
          <StoreConnectionCallout />
        </div>
      )
    }
    return (
      <div className="space-y-6">
        <article className={cn(academyCard)}>
          <div className="px-6 py-12">
            <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50 via-white to-orange-50 shadow-sm dark:border-amber-800/70 dark:from-amber-950/25 dark:via-card dark:to-orange-950/20">
              <div className="flex items-start gap-3 border-b border-amber-100/80 px-5 py-4 dark:border-amber-900/40">
                <div className="mt-0.5 rounded-lg bg-amber-100 p-1.5 text-amber-700 dark:bg-amber-900/50 dark:text-amber-200">
                  <Warehouse className="size-4" aria-hidden />
                </div>
                <div>
                  <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">
                    Inventaire piloté par votre fulfillment center
                  </p>
                  <p className="mt-1 text-xs text-amber-700/90 dark:text-amber-200/90">
                    Le stock est géré côté partenaire logistique sur cette configuration.
                  </p>
                </div>
              </div>
              <div className="space-y-3 px-5 py-4 text-sm text-slate-700 dark:text-slate-200">
                <p>La page inventaire ERP est verrouillée pour éviter les écarts de stock.</p>
                <Link
                  to="/settings?section=fulfillment"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-50 dark:border-amber-700 dark:bg-transparent dark:text-amber-200 dark:hover:bg-amber-950/30"
                >
                  Ouvrir Paramètres
                  <span aria-hidden>→</span>
                  <span>Fulfillment</span>
                </Link>
              </div>
            </div>
          </div>
        </article>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div
        className="flex w-full gap-1 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/80 p-1 dark:border-border dark:bg-muted/20 sm:gap-1.5"
        role="group"
        aria-label="Sections inventaire"
      >
        {INVENTORY_VIEW_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setViewTab(tab.id)}
            className={inventoryViewTabClass(viewTab === tab.id)}
            aria-pressed={viewTab === tab.id}
          >
            <span className="truncate">{tab.label}</span>
          </button>
        ))}
      </div>

      {viewTab === 'warehouses' ? (
        <WarehousesPanel variant="embedded" />
      ) : null}

      {viewTab === 'stock' && modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
          role="presentation"
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer"
            onClick={() => !busy && closeModal()}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${modalId}-inv-title`}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <h2
                id={`${modalId}-inv-title`}
                className="text-lg font-semibold text-[#1F2937] dark:text-foreground"
              >
                {modalKind === 'adjust' ? 'Ajuster le stock' : 'Retour stock interne'}
              </h2>
              <button
                type="button"
                className="rounded-lg p-2 text-[#6B7280] hover:bg-[#f4f7f6] dark:hover:bg-muted"
                onClick={() => !busy && closeModal()}
                aria-label="Fermer"
                disabled={busy}
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            {modalKind === 'adjust' && modalRow ? (
              <form onSubmit={onAdjustmentSubmit} className="space-y-4 px-5 py-4">
                <p className="text-sm text-[#6B7280] dark:text-muted-foreground">
                  <span className="font-mono font-semibold text-[#1F2937] dark:text-foreground">{displaySku(modalRow.sku)}</span>
                  {' · '}
                  {modalRow.name}
                </p>
                <div className="space-y-2">
                  <label
                    htmlFor={`${modalId}-adjust-wh`}
                    className="text-sm font-medium text-[#1F2937] dark:text-foreground"
                  >
                    Entrepôt
                  </label>
                  <select
                    id={`${modalId}-adjust-wh`}
                    className={cn(
                      'flex h-11 w-full rounded-lg border border-input bg-background px-3 text-sm shadow-xs outline-none',
                      'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
                      'disabled:cursor-not-allowed disabled:opacity-50 dark:bg-card',
                    )}
                    value={adjustWarehouseId}
                    onChange={(e) => setAdjustWarehouseId(e.target.value)}
                    disabled={busy || adjustWhLoading || !adjustWhStock?.length}
                    required
                  >
                    {!adjustWhStock?.length && !adjustWhLoading ? (
                      <option value="">—</option>
                    ) : null}
                    {(adjustWhStock ?? []).map((w) => (
                      <option key={w.warehouseId} value={w.warehouseId}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] leading-snug text-[#6B7280] dark:text-muted-foreground">
                    L’ajustement modifie le stock physique uniquement pour l’entrepôt choisi.
                  </p>
                </div>
                <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]/80 p-3 text-sm dark:border-border dark:bg-muted/20">
                  <p className="text-[#6B7280] dark:text-muted-foreground">Stock ERP — cet entrepôt</p>
                  <div className="mt-1 flex min-h-[32px] items-center">
                    {adjustWhLoading ? (
                      <Loader2 className="size-6 animate-spin text-[#6B7280] dark:text-muted-foreground" aria-hidden />
                    ) : (
                      <>
                        <p className="text-2xl font-semibold tabular-nums text-[#1F2937] dark:text-foreground">
                          {stockAtAdjustWarehouse?.quantityInternal ?? modalRow.quantityInternal}
                        </p>
                        {(stockAtAdjustWarehouse?.quantityReserved ?? 0) > 0 ? (
                          <span className="ml-3 text-xs text-[#6B7280] dark:text-muted-foreground">
                            dont {stockAtAdjustWarehouse!.quantityReserved} réservée(s)
                          </span>
                        ) : null}
                      </>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={adjustDirection === 'add' ? 'default' : 'outline'}
                    className={cn('rounded-lg', adjustDirection === 'add' && academySuccessSolid)}
                    disabled={busy || adjustWhLoading}
                    onClick={() => setAdjustDirection('add')}
                  >
                    Ajouter
                  </Button>
                  <Button
                    type="button"
                    variant={adjustDirection === 'remove' ? 'default' : 'outline'}
                    className={cn('rounded-lg', adjustDirection === 'remove' && 'bg-red-700 hover:bg-red-800')}
                    disabled={busy || adjustWhLoading}
                    onClick={() => setAdjustDirection('remove')}
                  >
                    Retirer
                  </Button>
                </div>
                <div className="space-y-2">
                  <label htmlFor={`${modalId}-adjust`} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                    Quantité
                  </label>
                  <Input
                    id={`${modalId}-adjust`}
                    inputMode="numeric"
                    value={adjustDelta}
                    onChange={(e) => setAdjustDelta(e.target.value.replace(/\D/g, ''))}
                    disabled={busy || adjustWhLoading}
                    className="h-11 rounded-lg"
                    placeholder="Ex. 10"
                  />
                  {parseQty(adjustDelta) !== undefined ? (
                    <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                      Nouveau stock prévu :{' '}
                      <span className="font-semibold text-[#1F2937] dark:text-foreground">
                        {Math.max(
                          0,
                          (stockAtAdjustWarehouse?.quantityInternal ?? modalRow.quantityInternal) +
                            (adjustDirection === 'add' ? parseQty(adjustDelta)! : -parseQty(adjustDelta)!),
                        )}
                      </span>{' '}
                      unité(s) dans cet entrepôt
                    </p>
                  ) : null}
                </div>
                {formError ? (
                  <p className="text-sm text-destructive" role="alert">
                    {formError}
                  </p>
                ) : null}
                <div className="flex justify-end gap-2 border-t border-[#E5E7EB] pt-4 dark:border-border">
                  <Button type="button" variant="outline" className="rounded-lg" disabled={busy} onClick={closeModal}>
                    Annuler
                  </Button>
                  <Button
                    type="submit"
                    className={cn(academyPrimarySolidButtonClass)}
                    disabled={busy || adjustWhLoading || !adjustWarehouseId.trim()}
                  >
                    {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                    Appliquer
                  </Button>
                </div>
              </form>
            ) : null}
            {modalKind === 'fromFc' && modalRow ? (
              <form onSubmit={onTransferSubmit} className="space-y-4 px-5 py-4">
                <p className="text-sm text-[#6B7280] dark:text-muted-foreground">
                  <span className="font-mono font-semibold text-[#1F2937] dark:text-foreground">{displaySku(modalRow.sku)}</span>
                  {' · '}
                  {modalRow.name}
                </p>
                <p className="text-xs text-[#6B7280] dark:text-muted-foreground">
                  Stock centre logistique disponible : {modalRow.quantityFulfillment} unité(s).
                </p>
                <div className="space-y-2">
                  <label htmlFor={`${modalId}-qty`} className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                    Quantité
                  </label>
                  <Input
                    id={`${modalId}-qty`}
                    inputMode="numeric"
                    value={transferQty}
                    onChange={(e) => setTransferQty(e.target.value.replace(/\D/g, ''))}
                    disabled={busy}
                    className="h-11 rounded-lg"
                  />
                </div>
                {formError ? (
                  <p className="text-sm text-destructive" role="alert">
                    {formError}
                  </p>
                ) : null}
                <div className="flex justify-end gap-2 border-t border-[#E5E7EB] pt-4 dark:border-border">
                  <Button type="button" variant="outline" className="rounded-lg" disabled={busy} onClick={closeModal}>
                    Annuler
                  </Button>
                  <Button type="submit" className={cn(academyPrimarySolidButtonClass)} disabled={busy}>
                    {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                    Rappeler
                  </Button>
                </div>
              </form>
            ) : null}
          </div>
        </div>
      ) : null}

      {viewTab === 'stock' ? (
      <>
      <div className={cn('grid gap-4', hasFulfillmentCenter ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
        <div className={cn(academyCard, 'flex items-center gap-3 p-4')}>
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#1F2937]/10 text-[#1F2937] dark:bg-primary/15 dark:text-primary">
            <Package className="size-5" aria-hidden />
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-[#6B7280] dark:text-muted-foreground">
              Références
            </p>
            <p className="text-2xl font-semibold tabular-nums text-[#1F2937] dark:text-foreground">{totals.skus}</p>
          </div>
        </div>
        <div className={cn(academyCard, 'flex items-center gap-3 p-4')}>
          <div className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg', academySuccessIconTile)}>
            <Warehouse className="size-5" aria-hidden />
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-[#6B7280] dark:text-muted-foreground">
              {managesErpStock ? 'Stock ERP' : 'Unités internes'}
            </p>
            <p className="text-2xl font-semibold tabular-nums text-[#1F2937] dark:text-foreground">{totals.internal}</p>
          </div>
        </div>
        {hasFulfillmentCenter ? (
          <div className={cn(academyCard, 'flex items-center gap-3 p-4')}>
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/12 text-amber-900 dark:text-amber-300">
              <Truck className="size-5" aria-hidden />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-[#6B7280] dark:text-muted-foreground">
                Unités centre logistique
              </p>
              <p className="text-2xl font-semibold tabular-nums text-[#1F2937] dark:text-foreground">{totals.fulfillment}</p>
            </div>
          </div>
        ) : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className={cn(academyCard, 'flex items-center gap-3 p-4')}>
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-orange-500/12 text-orange-900 dark:text-orange-300">
            <AlertTriangle className="size-5" aria-hidden />
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-[#6B7280] dark:text-muted-foreground">
              Stock endommagé
            </p>
            <p className="text-2xl font-semibold tabular-nums text-orange-800 dark:text-orange-200">
              {totals.damaged}
            </p>
          </div>
        </div>
        <div className={cn(academyCard, 'flex items-center gap-3 p-4')}>
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-blue-500/12 text-blue-900 dark:text-blue-300">
            <Truck className="size-5" aria-hidden />
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-[#6B7280] dark:text-muted-foreground">En commande</p>
            <p className="text-2xl font-semibold tabular-nums text-[#1F2937] dark:text-foreground">{totals.incoming}</p>
          </div>
        </div>
        <div className={cn(academyCard, 'flex items-center gap-3 p-4')}>
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-red-500/12 text-red-900 dark:text-red-300">
            <AlertTriangle className="size-5" aria-hidden />
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-[#6B7280] dark:text-muted-foreground">Rupture de stock</p>
            <p className="text-2xl font-semibold tabular-nums text-[#1F2937] dark:text-foreground">{totals.out}</p>
          </div>
        </div>
        <div className={cn(academyCard, 'flex items-center gap-3 p-4')}>
          <div className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg', academySuccessIconTile)}>
            <Package className="size-5" aria-hidden />
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-[#6B7280] dark:text-muted-foreground">Valeur stock</p>
            <p className="text-2xl font-semibold tabular-nums text-[#1F2937] dark:text-foreground">
              {new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'TND' }).format(totals.stockValue)}
            </p>
          </div>
        </div>
      </div>

      <article className={cn(academyCard)}>
        <div className="px-5 py-3">
          {sourceStatus?.shopifyInitialStockImportedAt ? (
                <p className="mt-3 text-sm text-[#374151] dark:text-muted-foreground">
                  Une importation ponctuelle des quantités depuis Shopify a été enregistrée le{' '}
                  <span className="font-medium text-foreground">
                    {formatImportedDateLong(sourceStatus.shopifyInitialStockImportedAt)}
                  </span>
                  . Les quantités courantes restent à votre charge dans l&apos;ERP (ou via les outils prévus sur ce flux).
                </p>
          ) : null}
          <div
            className="mb-2 flex w-full min-w-0 flex-wrap items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/70 p-1.5 dark:border-border dark:bg-muted/20"
            role="group"
            aria-label="Filtres et recherche stock"
          >
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher SKU ou désignation"
              className="h-7 min-w-[220px] flex-1 rounded-lg border-[#E5E7EB] bg-white px-2 text-sm shadow-xs dark:border-border dark:bg-card sm:max-w-sm"
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={inventoryFilterPillClass(statusFilter !== 'all')}
                  aria-label="Filtrer par statut de stock"
                >
                  <ListFilter className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary" aria-hidden />
                  <span className="max-w-[150px] truncate">{INVENTORY_STATUS_LABELS[statusFilter]}</span>
                  <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className={cn('w-[min(calc(100vw-2rem),216px)]', INVENTORY_FILTER_MENU_CLASS)}>
                <DropdownMenuRadioGroup
                  value={statusFilter}
                  onValueChange={(value) => setStatusFilter(value as 'all' | 'ok' | 'low' | 'out')}
                >
                  {(['all', 'ok', 'low', 'out'] as const).map((value) => (
                    <DropdownMenuRadioItem
                      key={value}
                      value={value}
                      className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                    >
                      {INVENTORY_STATUS_LABELS[value]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={inventoryFilterPillClass(warehouseFilter !== 'all')}
                  aria-label="Filtrer par entrepôt"
                >
                  <Warehouse className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary" aria-hidden />
                  <span className="max-w-[170px] truncate">{warehouseFilterLabel}</span>
                  <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className={cn('w-[min(calc(100vw-2rem),260px)]', INVENTORY_FILTER_MENU_CLASS)}>
                <DropdownMenuRadioGroup value={warehouseFilter} onValueChange={setWarehouseFilter}>
                  <DropdownMenuRadioItem
                    value="all"
                    className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                  >
                    Tous les entrepôts
                  </DropdownMenuRadioItem>
                  {warehouses.map((w) => (
                    <DropdownMenuRadioItem
                      key={w.id}
                      value={w.id}
                      className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                    >
                      {w.name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            <div
              className="ml-auto flex flex-wrap items-center gap-2 pl-2 sm:justify-end"
              role="group"
              aria-label="Affichage et actualisation"
            >
              {filtersActive ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-muted-foreground"
                  onClick={() => {
                    setStatusFilter('all')
                    setWarehouseFilter('all')
                    setSearchQuery('')
                  }}
                >
                  Réinitialiser filtres
                </Button>
              ) : null}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className={inventoryFilterPillClass(hiddenColumns.size > 0)}
                    aria-label="Choisir les colonnes affichées dans le tableau"
                  >
                    <Columns2 className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary" aria-hidden />
                    <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className={cn('w-[min(calc(100vw-2rem),260px)]', INVENTORY_FILTER_MENU_CLASS)}>
                  {INVENTORY_COLUMN_ORDER.filter((colId) => colId !== 'fulfillment' || hasFulfillmentCenter).map((colId) => {
                    if (colId === 'available') {
                      return (
                        <DropdownMenuCheckboxItem
                          key={colId}
                          className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm last:mb-0 focus:border-[#1F2937]/15 focus:bg-[#1F2937]/10 data-disabled:opacity-100"
                          checked
                          disabled
                          onSelect={(e) => e.preventDefault()}
                        >
                          <span className="flex flex-wrap items-baseline gap-x-1">
                            <span>{INVENTORY_COLUMN_META[colId].label}</span>
                            <span className="text-xs font-normal text-muted-foreground">(toujours visible)</span>
                          </span>
                        </DropdownMenuCheckboxItem>
                      )
                    }
                    const checked = !hiddenColumns.has(colId)
                    const lockLast = visibleColumnIds.length <= 1 && checked
                    return (
                      <DropdownMenuCheckboxItem
                        key={colId}
                        className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm last:mb-0 focus:border-[#1F2937]/15 focus:bg-[#1F2937]/10 data-disabled:opacity-50"
                        checked={checked}
                        disabled={lockLast}
                        onCheckedChange={(on) => toggleColumn(colId, Boolean(on))}
                        onSelect={(e) => e.preventDefault()}
                      >
                        {INVENTORY_COLUMN_META[colId].label}
                      </DropdownMenuCheckboxItem>
                    )
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="h-7 border-[#E5E7EB] bg-white px-2 shadow-xs hover:border-[#1F2937]/25 dark:border-border dark:bg-card"
                onClick={() => void load({ force: true })}
                disabled={(loading && levels.length === 0) || inventoryRefreshing || !inventoryEnabled}
                aria-label="Actualiser le stock"
              >
                {loading && levels.length === 0 ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <RefreshCw className="size-4" aria-hidden />
                )}
              </Button>
            </div>
          </div>
          {error ? (
            <p className="mb-3 text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          {loading && levels.length === 0 ? (
            <div className="py-2">
              <SkeletonTable
                rows={6}
                columns={6}
                columnWidths={['1fr', '2fr', '100px', '100px', '140px', '56px']}
                cellKinds={['short', 'long', 'short', 'short', 'date', 'icon']}
              />
            </div>
          ) : levels.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#E5E7EB] px-6 py-12 text-center dark:border-border">
              <Package className="mx-auto size-10 text-[#9CA3AF]" aria-hidden />
              <p className="mt-3 text-sm font-medium text-[#1F2937] dark:text-foreground">
                Aucun article en stock. Les produits proviennent des boutiques connectées (Shopify, WooCommerce, etc.) — importez ou synchronisez le catalogue ci-dessous.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {sourceStatus?.inventorySourceMode === 'ERP_MANAGED' &&
                sourceStatus.canRunInitialImport ? (
                  <Button
                    type="button"
                    className={cn('rounded-lg', academySuccessSolid)}
                    variant="default"
                    onClick={() => void runInitialStockImport()}
                    disabled={!token || initialImportBusy || syncBoutiquesBusy}
                  >
                    {initialImportBusy ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <Store className="size-4" aria-hidden />
                    )}
                    Importer le stock initial depuis Shopify
                  </Button>
                ) : null}
                {sourceStatus?.inventorySourceMode === 'ERP_MANAGED' ? (
                  <Button
                    type="button"
                    className="rounded-lg"
                    variant="outline"
                    onClick={() => void syncCatalogSkus()}
                    disabled={!token || syncBoutiquesBusy || initialImportBusy}
                  >
                    {syncBoutiquesBusy ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <Store className="size-4" aria-hidden />
                    )}
                    Synchroniser le catalogue (SKU)
                  </Button>
                ) : null}
              </div>
            </div>
          ) : (
            <div
              ref={inventoryTableScrollRef}
              className={cn(
                'max-h-[min(70vh,760px)] overflow-auto rounded-lg ring-1 ring-[#E5E7EB]/80 transition-opacity duration-150 dark:ring-border',
                inventoryRefreshing && 'opacity-70',
              )}
            >
              <Table>
                <TableHeader>
                  <TableRow className="border-[#E5E7EB] hover:bg-transparent dark:border-border">
                    <TableHead className="w-10 text-center">
                      <input
                        type="checkbox"
                        aria-label="Selectionner tous les articles"
                        className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937]"
                        onChange={(e) => {
                          const table = e.currentTarget.closest('table')
                          if (!table) return
                          const boxes = table.querySelectorAll<HTMLInputElement>(
                            'tbody input[type="checkbox"][data-row-select="true"]',
                          )
                          boxes.forEach((box) => {
                            box.checked = e.currentTarget.checked
                          })
                        }}
                      />
                    </TableHead>
                    {visibleColumnIds.map((colId) => (
                      <TableHead
                        key={colId}
                        className={cn(
                          'text-[#6B7280] dark:text-muted-foreground',
                          ['internal', 'reserved', 'available', 'damaged', 'min', 'fulfillment'].includes(colId) &&
                            'text-right',
                        )}
                      >
                        {colId === 'internal' && !managesErpStock ? 'Interne' : INVENTORY_COLUMN_META[colId].label}
                      </TableHead>
                    ))}
                    <TableHead className="min-w-[168px] text-right">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {inventoryPaddingTop > 0 ? (
                    <TableRow aria-hidden>
                      <TableCell colSpan={inventoryColSpan} style={{ height: inventoryPaddingTop, padding: 0 }} />
                    </TableRow>
                  ) : null}
                  {inventoryRenderedRows.map((row) => (
                    <TableRow key={row.id} className="border-[#E5E7EB] dark:border-border">
                      <TableCell className="w-10 align-middle">
                        <input
                          type="checkbox"
                          aria-label={`Selectionner la ligne ${displaySku(row.sku)}`}
                          data-row-select="true"
                          className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937]"
                        />
                      </TableCell>
                      {visibleColumnIds.map((colId) => {
                        if (colId === 'name') {
                          return (
                            <TableCell key={colId} className="max-w-[252px] text-sm">
                              {row.name}
                            </TableCell>
                          )
                        }
                        if (colId === 'internal') {
                          return (
                            <TableCell key={colId} className="text-right tabular-nums text-sm">
                              {row.quantityInternal}
                            </TableCell>
                          )
                        }
                        if (colId === 'reserved') {
                          return (
                            <TableCell key={colId} className="text-right tabular-nums text-sm">
                              {row.quantityReserved}
                            </TableCell>
                          )
                        }
                        if (colId === 'available') {
                          return (
                            <TableCell
                              key={colId}
                              className={cn(
                                'text-right tabular-nums text-sm font-semibold',
                                row.quantityAvailable <= 0
                                  ? 'text-red-600'
                                  : row.status === 'low'
                                    ? 'text-amber-600'
                                    : academySuccessText,
                              )}
                            >
                              {row.quantityAvailable}
                            </TableCell>
                          )
                        }
                        if (colId === 'damaged') {
                          return (
                            <TableCell
                              key={colId}
                              className={cn(
                                'text-right tabular-nums text-sm',
                                (row.quantityDamaged ?? 0) > 0
                                  ? 'font-semibold text-orange-700 dark:text-orange-300'
                                  : 'text-muted-foreground',
                              )}
                            >
                              {row.quantityDamaged ?? 0}
                            </TableCell>
                          )
                        }
                        if (colId === 'min') {
                          return (
                            <TableCell key={colId} className="text-right tabular-nums text-sm">
                              {row.minQuantity ?? '-'}
                            </TableCell>
                          )
                        }
                        if (colId === 'status') {
                          return (
                            <TableCell key={colId}>
                              <span
                                className={cn(
                                  'inline-flex rounded-full px-2 py-0.5 text-xs font-medium',
                                  row.status === 'ok'
                                    ? academySuccessBgSoft
                                    : row.status === 'low'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-red-100 text-red-800',
                                )}
                              >
                                {row.status === 'ok' ? 'OK' : row.status === 'low' ? 'Stock bas' : 'Rupture'}
                              </span>
                            </TableCell>
                          )
                        }
                        if (colId === 'fulfillment') {
                          return (
                            <TableCell key={colId} className="text-right tabular-nums text-sm">
                              {row.quantityFulfillment}
                            </TableCell>
                          )
                        }
                        return (
                          <TableCell key={colId} className="whitespace-nowrap text-xs text-[#6B7280] dark:text-muted-foreground">
                            {formatUpdated(row.updatedAt)}
                          </TableCell>
                        )
                      })}
                      <TableCell className="text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 shrink-0 rounded-lg px-2 text-xs"
                            onClick={() => setDetailsRow(row)}
                          >
                            <Eye className="size-3.5" aria-hidden />
                            Détails
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 shrink-0 rounded-lg px-2 text-xs"
                            onClick={() => setMovementRow(row)}
                          >
                            <History className="size-3.5" aria-hidden />
                            Historique
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button type="button" variant="outline" size="icon" className="size-8 shrink-0 rounded-lg" aria-label="Plus d’actions">
                                <MoreHorizontal className="size-4" aria-hidden />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="min-w-[12rem]">
                              {managesErpStock ? (
                                <DropdownMenuItem onSelect={() => openAdjust(row)}>
                                  <Plus className="size-4" aria-hidden />
                                  Ajuster stock…
                                </DropdownMenuItem>
                              ) : null}
                              <DropdownMenuItem onSelect={() => setMovementRow(row)}>
                                <History className="size-4" aria-hidden />
                                Historique
                              </DropdownMenuItem>
                              {(row.status === 'low' || row.status === 'out') ? (
                                <DropdownMenuItem
                                  onSelect={() => {
                                    setRuleRow(row)
                                    setRuleMin(String(row.minQuantity ?? 5))
                                  }}
                                >
                                  <AlertTriangle className="size-4" aria-hidden />
                                  Configurer seuil mini
                                </DropdownMenuItem>
                              ) : null}
                              {hasFulfillmentCenter ? (
                                <DropdownMenuItem
                                  disabled={row.quantityFulfillment < 1}
                                  onSelect={() => row.quantityFulfillment >= 1 && openFromFc(row)}
                                >
                                  <Warehouse className="size-4" aria-hidden />
                                  Retour stock interne…
                                </DropdownMenuItem>
                              ) : null}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant="destructive" onSelect={() => void onDelete(row)}>
                                <Trash2 className="size-4" aria-hidden />
                                Supprimer
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {inventoryPaddingBottom > 0 ? (
                    <TableRow aria-hidden>
                      <TableCell colSpan={inventoryColSpan} style={{ height: inventoryPaddingBottom, padding: 0 }} />
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </article>
      {detailsRow ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="presentation">
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer"
            onClick={() => setDetailsRow(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${modalId}-inv-details-title`}
            className="relative z-10 w-full max-w-lg overflow-hidden rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <div className="min-w-0">
                <h3 id={`${modalId}-inv-details-title`} className="text-base font-semibold text-[#1F2937] dark:text-foreground">
                  Détails stock
                </h3>
                <p className="mt-1 font-mono text-sm font-semibold text-[#1F2937] dark:text-foreground">
                  {displaySku(detailsRow.sku)}
                </p>
                <p className="truncate text-sm text-[#6B7280] dark:text-muted-foreground">{detailsRow.name}</p>
              </div>
              <button
                type="button"
                className="rounded-lg p-2 text-[#6B7280] hover:bg-[#f4f7f6] dark:hover:bg-muted"
                onClick={() => setDetailsRow(null)}
                aria-label="Fermer"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <div className="space-y-3 px-5 py-4 text-sm">
              <div className="flex justify-between gap-3 border-b border-[#E5E7EB]/80 pb-2 dark:border-border">
                <span className="text-[#6B7280] dark:text-muted-foreground">Statut</span>
                <span
                  className={cn(
                    'inline-flex rounded-full px-2 py-0.5 text-xs font-medium',
                    detailsRow.status === 'ok'
                      ? academySuccessBgSoft
                      : detailsRow.status === 'low'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-red-100 text-red-800',
                  )}
                >
                  {detailsRow.status === 'ok' ? 'OK' : detailsRow.status === 'low' ? 'Stock bas' : 'Rupture'}
                </span>
              </div>
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 tabular-nums">
                <dt className="text-[#6B7280] dark:text-muted-foreground">Stock ERP</dt>
                <dd className="text-right font-medium">{detailsRow.quantityInternal}</dd>
                <dt className="text-[#6B7280] dark:text-muted-foreground">Réservé</dt>
                <dd className="text-right font-medium">{detailsRow.quantityReserved}</dd>
                <dt className="text-[#6B7280] dark:text-muted-foreground">Qté disponible</dt>
                <dd
                  className={cn(
                    'text-right font-semibold',
                    detailsRow.quantityAvailable <= 0
                      ? 'text-red-600'
                      : detailsRow.status === 'low'
                        ? 'text-amber-600'
                        : academySuccessText,
                  )}
                >
                  {detailsRow.quantityAvailable}
                </dd>
                <dt className="text-[#6B7280] dark:text-muted-foreground">En transit</dt>
                <dd className="text-right font-medium">{detailsRow.quantityIncoming}</dd>
                {hasFulfillmentCenter ? (
                  <>
                    <dt className="text-[#6B7280] dark:text-muted-foreground">Centre logistique</dt>
                    <dd className="text-right font-medium">{detailsRow.quantityFulfillment}</dd>
                  </>
                ) : null}
                <dt className="text-[#6B7280] dark:text-muted-foreground">Seuil mini</dt>
                <dd className="text-right font-medium">{detailsRow.minQuantity ?? '—'}</dd>
                <dt className="text-[#6B7280] dark:text-muted-foreground">Endommagé</dt>
                <dd
                  className={cn(
                    'text-right font-medium',
                    (detailsRow.quantityDamaged ?? 0) > 0
                      ? 'font-semibold text-orange-700 dark:text-orange-300'
                      : 'text-muted-foreground',
                  )}
                >
                  {detailsRow.quantityDamaged ?? 0}
                </dd>
                <dt className="text-[#6B7280] dark:text-muted-foreground">Mis à jour</dt>
                <dd className="text-right text-xs font-normal text-[#6B7280] dark:text-muted-foreground">
                  {formatUpdated(detailsRow.updatedAt)}
                </dd>
              </dl>
              <div className="space-y-2 border-t border-[#E5E7EB] pt-3 dark:border-border">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Stock par entrepôt
                </p>
                {detailsWhLoading ? (
                  <SkeletonText lines={3} className="py-1" />
                ) : detailsWhStockVisible.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {detailsRow.warehouseId
                      ? `Aucune quantité enregistrée dans les entrepôts (vue agrégée : ${
                          warehouses.find((w) => w.id === detailsRow.warehouseId)?.name ?? '—'
                        }).`
                      : 'Aucune quantité répartie sur un entrepôt pour cet article.'}
                  </p>
                ) : (
                  <div className="max-h-48 overflow-auto rounded-lg ring-1 ring-[#E5E7EB]/80 dark:ring-border">
                    <Table className="w-full text-xs">
                      <TableHeader>
                        <TableRow className="border-[#E5E7EB] hover:bg-transparent dark:border-border">
                          <TableHead className="h-8 px-2 text-[#6B7280] dark:text-muted-foreground">
                            Entrepôt
                          </TableHead>
                          <TableHead className="h-8 px-2 text-right text-[#6B7280] dark:text-muted-foreground">
                            ERP
                          </TableHead>
                          <TableHead className="h-8 px-2 text-right text-[#6B7280] dark:text-muted-foreground">
                            Rés.
                          </TableHead>
                          <TableHead className="h-8 px-2 text-right text-[#6B7280] dark:text-muted-foreground">
                            Endom.
                          </TableHead>
                          <TableHead className="h-8 px-2 text-right text-[#6B7280] dark:text-muted-foreground">
                            Dispo.
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {detailsWhStockVisible.map((wh) => {
                          const available =
                            wh.quantityAvailable ??
                            Math.max(0, wh.quantityInternal - wh.quantityReserved)
                          const damaged = wh.quantityDamaged ?? 0
                          return (
                            <TableRow key={wh.warehouseId} className="border-[#E5E7EB] dark:border-border">
                              <TableCell className="max-w-[8rem] truncate px-2 py-1.5 font-medium">
                                {wh.name}
                              </TableCell>
                              <TableCell className="px-2 py-1.5 text-right tabular-nums">
                                {wh.quantityInternal}
                              </TableCell>
                              <TableCell className="px-2 py-1.5 text-right tabular-nums text-muted-foreground">
                                {wh.quantityReserved}
                              </TableCell>
                              <TableCell
                                className={cn(
                                  'px-2 py-1.5 text-right tabular-nums',
                                  damaged > 0
                                    ? 'font-semibold text-orange-700 dark:text-orange-300'
                                    : 'text-muted-foreground',
                                )}
                              >
                                {damaged}
                              </TableCell>
                              <TableCell
                                className={cn(
                                  'px-2 py-1.5 text-right tabular-nums font-semibold',
                                  available <= 0 ? 'text-red-600' : academySuccessText,
                                )}
                              >
                                {available}
                              </TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap justify-end gap-2 border-t border-[#E5E7EB] pt-4 dark:border-border">
                <Button type="button" variant="outline" size="sm" className="rounded-lg" onClick={() => setDetailsRow(null)}>
                  Fermer
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-lg"
                  onClick={() => {
                    const row = detailsRow
                    setDetailsRow(null)
                    setMovementRow(row)
                  }}
                >
                  <History className="size-4" aria-hidden />
                  Historique
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
      <InventoryMovementsDialog
        row={movementRow}
        token={token}
        onClose={() => setMovementRow(null)}
      />
      {ruleRow ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="presentation">
          <button type="button" className="absolute inset-0 bg-black/45 backdrop-blur-[1px]" onClick={() => setRuleRow(null)} />
          <div className="relative z-10 w-full max-w-md rounded-lg border border-[#E5E7EB] bg-white p-5 shadow-xl dark:border-border dark:bg-card">
            <h3 className="text-base font-semibold">Seuil mini — {displaySku(ruleRow.sku)}</h3>
            <Input className="mt-3 h-11 rounded-lg" value={ruleMin} onChange={(e) => setRuleMin(e.target.value.replace(/\D/g, ''))} />
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRuleRow(null)}>Annuler</Button>
              <Button
                type="button"
                className={cn(academyPrimarySolidButtonClass)}
                disabled={ruleBusy}
                onClick={async () => {
                  if (!token || !ruleRow) return
                  setRuleBusy(true)
                  try {
                    await upsertReorderRule(token, ruleRow.id, Number.parseInt(ruleMin || '0', 10))
                    setRuleRow(null)
                    await load()
                  } finally {
                    setRuleBusy(false)
                  }
                }}
              >
                Enregistrer
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      </>
      ) : null}
    </div>
  )
}
