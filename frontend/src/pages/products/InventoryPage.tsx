import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ChevronDown,
  Download,
  Loader2,
  MoreHorizontal,
  PackagePlus,
  Search,
  SlidersHorizontal,
  Upload,
} from 'lucide-react'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { dt, dtFont } from '@/components/data-table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { fetchOrderSources } from '@/lib/orders-api'
import { useI18n } from '@/lib/i18n'
import { moveBucketStock, type StockBucket } from '@/lib/stock-rules-api'
import { Switch } from '@/components/ui/switch'
import {
  adjustStock,
  fetchInventorySettings,
  fetchQcItems,
  fetchStockInventoryStats,
  fetchStockVariants,
  fetchWarehouses,
  patchProduct,
  patchVariant,
  setReorderPoint,
  type InventorySettings,
  type QcItem,
  type QcItemsResponse,
  type StockInventoryStats,
  type StockVariantRow,
  type WarehouseRow,
} from '@/lib/inventory-api'
import { variantSubtitle } from '@/lib/variant-display'
import { cn } from '@/lib/utils'
import { ProductDetailSheet } from '@/pages/products/ProductDetailPage'
import { StockActionsDialogs, StockSuccessToast } from '@/pages/products/StockActionsDialogs'
import { WarehouseStockChevron } from '@/pages/products/WarehouseStockChevron'
import {
  btnGhostIcon,
  btnPrimary,
  btnSecondary,
  filterSelect,
  searchField,
} from '@/pages/products/products-ui'
import { currentAppDateLocale } from '@/lib/date-format'

type StockFilter = 'all' | 'in' | 'low' | 'out' | 'qc'
type SortKey = 'available' | 'name' | 'lastMovement'

function formatMoney(n: number) {
  return `${n.toLocaleString('fr-TN', { maximumFractionDigits: 3 })} TND`
}

function formatRelative(iso: string | null) {
  if (!iso) return '—'
  const ms = Date.now() - Date.parse(iso)
  if (!Number.isFinite(ms) || ms < 0) return new Date(iso).toLocaleString(currentAppDateLocale())
  const m = Math.floor(ms / 60_000)
  if (m < 1) return 'à l’instant'
  if (m < 60) return `il y a ${m} min`
  const h = Math.floor(m / 60)
  if (h < 48) return `il y a ${h} h`
  const d = Math.floor(h / 24)
  return `il y a ${d} j`
}

export function InventoryPage() {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const [searchParams] = useSearchParams()
  const canManage = canManageApps(user)
  const [items, setItems] = useState<StockVariantRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [stats, setStats] = useState<StockInventoryStats | null>(null)
  const [invSettings, setInvSettings] = useState<InventorySettings | null>(null)
  const [connections, setConnections] = useState<Array<{ id: string; name: string }>>([])
  const [q, setQ] = useState('')
  const [qDraft, setQDraft] = useState('')
  const [stockFilter, setStockFilter] = useState<StockFilter>(() =>
    searchParams.get('vue') === 'qc' ? 'qc' : 'all',
  )
  const [connectionId, setConnectionId] = useState('')
  const [warehouseId, setWarehouseId] = useState('')
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([])
  const [sort, setSort] = useState<SortKey>('name')
  const [loading, setLoading] = useState(true)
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
  const [successToast, setSuccessToast] = useState<string | null>(null)
  const [bucketAction, setBucketAction] = useState<{
    row: StockVariantRow
    from: StockBucket
    to: StockBucket
    label: string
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
  const canTransfer = warehouses.filter((w) => !w.archivedAt && w.active).length >= 2

  const channelLocked = invSettings?.stockSourceMode === 'CHANNEL'
  const pageSize = 50

  const reload = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const [list, st, settings, whs] = await Promise.all([
        fetchStockVariants(token, {
          q: q || undefined,
          stock: stockFilter === 'qc' ? 'all' : stockFilter,
          connectionId: connectionId || undefined,
          warehouseId: warehouseId || undefined,
          sort,
          page,
          pageSize,
          includeNonPhysical,
        }),
        fetchStockInventoryStats(token, warehouseId || undefined, includeNonPhysical),
        fetchInventorySettings(token),
        fetchWarehouses(token).catch(() => [] as WarehouseRow[]),
      ])
      setItems(list.items)
      setTotal(list.total)
      setStats(st)
      setInvSettings(settings)
      setWarehouses(whs.filter((w) => !w.archivedAt))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setLoading(false)
    }
  }, [token, q, stockFilter, connectionId, warehouseId, sort, page, includeNonPhysical])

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
      setSuccessToast(t('inventory.qc.movedToast', { count: done, action: actionLabel }))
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
    if (!token) return
    void fetchOrderSources(token)
      .then((res) => {
        setConnections(
          res.connections.map((c) => ({
            id: c.id,
            name: c.name || c.externalAccountId || c.id,
          })),
        )
      })
      .catch(() => setConnections([]))
  }, [token])

  useEffect(() => {
    const t = window.setTimeout(() => {
      setPage(1)
      setQ(qDraft.trim())
    }, 250)
    return () => window.clearTimeout(t)
  }, [qDraft])

  const allSelected = items.length > 0 && items.every((r) => selected.has(r.variantId))
  const showQcColumns = items.some((r) => (r.qualityControl ?? 0) > 0 || (r.damaged ?? 0) > 0)

  function openBucketAction(
    row: StockVariantRow,
    from: StockBucket,
    to: StockBucket,
    label: string,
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
      label,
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
      setBucketError(`Quantité entre 1 et ${bucketAction.maxQty}`)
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
        reason: bucketAction.label,
      })
      setBucketAction(null)
      setSuccessToast(
        res.moved > 0
          ? `${res.moved} article${res.moved > 1 ? 's' : ''} — ${bucketAction.label.toLowerCase()}`
          : 'Rien à déplacer',
      )
      void reload()
    } catch (err) {
      setBucketError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setBucketBusy(false)
    }
  }

  function toggleAll() {
    if (allSelected) setSelected(new Set())
    else setSelected(new Set(items.map((r) => r.variantId)))
  }

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function applyAvailable(
    row: StockVariantRow,
    nextAvailable: number,
    targetWarehouseId?: string,
  ) {
    if (!token || channelLocked || !row.inventoryTracked) return
    const whRow = targetWarehouseId
      ? row.byWarehouse?.find((w) => w.warehouseId === targetWarehouseId)
      : null
    const reserved = whRow?.reserved ?? row.reserved
    const prevOnHand = whRow?.onHand ?? row.onHand
    const nextOnHand = nextAvailable + reserved
    const delta = nextOnHand - prevOnHand
    if (!delta) return
    setItems((prev) =>
      prev.map((r) =>
        r.variantId === row.variantId
          ? { ...r, onHand: nextOnHand, available: nextAvailable }
          : r,
      ),
    )
    try {
      await adjustStock(token, {
        lines: [{ variantId: row.variantId, qty: delta }],
        reason: 'Correction manuelle',
        warehouseId: targetWarehouseId || warehouseId || undefined,
      })
      void reload()
    } catch (err) {
      setItems((prev) =>
        prev.map((r) =>
          r.variantId === row.variantId
            ? { ...r, onHand: prevOnHand, available: prevOnHand - reserved }
            : r,
        ),
      )
      setError(err instanceof Error ? err.message : 'Erreur stock')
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
      setError(err instanceof Error ? err.message : 'Erreur seuil')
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

  function openReceiveForRow(r: StockVariantRow) {
    setBulkLines([lineFromRow(r, 1)])
    setStockOpen('receive')
  }

  function openTransferForRow(r: StockVariantRow) {
    setBulkLines([lineFromRow(r, 1)])
    setStockOpen('transfer')
  }

  function openBulk(kind: 'receive' | 'adjust' | 'transfer') {
    const lines = items.filter((r) => selected.has(r.variantId)).map((r) => lineFromRow(r, 1))
    setBulkLines(lines)
    setStockOpen(kind)
  }

  function exportCsv() {
    const header = [
      'product',
      'variant',
      'sku',
      'costPrice',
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
          r.costPrice ?? '',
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
      const name = invSettings.masterConnection?.name ?? 'boutique'
      const provider = invSettings.masterConnection?.provider
      const providerLabel = provider === 'woocommerce' ? 'WooCommerce' : provider === 'shopify' ? 'Shopify' : provider ?? 'boutique'
      return `${name} (${providerLabel})`
    }
    return 'After Lead'
  }, [invSettings])

  const pageCount = Math.max(1, Math.ceil(total / pageSize))

  return (
    <section
      className={cn(
        'relative flex h-full min-h-0 flex-col overflow-hidden bg-[#f7f7f7] px-4 py-3 antialiased dark:bg-[#1a1a1a]',
        dt.primary,
      )}
      style={dtFont}
    >
      <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className={cn('text-[15px] font-semibold leading-5', dt.primary)}>Inventaire</h1>
          <p className={cn('mt-0.5 text-[12px]', dt.secondary)}>
            Source du stock :{' '}
            <span className="rounded-md bg-neutral-200/80 px-1.5 py-0.5 text-[11px] font-semibold text-neutral-800 dark:bg-white/10 dark:text-neutral-200">
              {sourceLabel}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManage && !channelLocked ? (
            <button
              type="button"
              className={btnPrimary}
              onClick={() => {
                setBulkLines(undefined)
                setStockOpen('receive')
              }}
            >
              <PackagePlus className="size-3.5" />
              Réception de stock
            </button>
          ) : null}
          {canManage ? (
            <DropdownMenu>
              <DropdownMenuTrigger className={btnSecondary}>
                Actions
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
                      Ajustement
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        setBulkLines(undefined)
                        setStockOpen('csv')
                      }}
                    >
                      <Upload className="size-3.5" />
                      Import CSV
                    </DropdownMenuItem>
                    {canTransfer ? (
                      <DropdownMenuItem
                        onSelect={() => {
                          setBulkLines(undefined)
                          setStockOpen('transfer')
                        }}
                      >
                        <SlidersHorizontal className="size-3.5" />
                        Transfert
                      </DropdownMenuItem>
                    ) : null}
                  </>
                ) : null}
                <DropdownMenuItem onSelect={() => exportCsv()}>
                  <Download className="size-3.5" />
                  Export CSV
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>

      {channelLocked ? (
        <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100">
          Mode boutique — stock en lecture seule. Modifiez le stock dans la boutique ({sourceLabel}).
        </div>
      ) : null}

      <div className="mb-3 grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-5">
        {(
          [
            { label: 'Unités en stock', value: stats?.unitsOnHand ?? '—', hint: null as string | null },
            {
              label: 'Valeur du stock',
              value:
                stats == null
                  ? '—'
                  : stats.stockValueMissingCosts || stats.stockValue == null
                    ? '—'
                    : formatMoney(stats.stockValue),
              hint:
                stats?.stockValueMissingCosts || stats?.stockValue == null
                  ? 'Coût d’achat manquant (≠ prix de vente)'
                  : null,
            },
            { label: 'Stock bas', value: stats?.lowStock ?? '—', hint: null },
            { label: 'Rupture', value: stats?.outOfStock ?? '—', hint: null },
            { label: 'En attente de stock', value: stats?.awaitingStockOrders ?? '—', hint: null },
          ] as const
        ).map((k) => (
          <div
            key={k.label}
            className="rounded-xl border border-neutral-200 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-[#242424]"
          >
            <p className={cn('text-[11px] font-medium', dt.secondary)}>{k.label}</p>
            <p className={cn('mt-0.5 text-[18px] font-semibold tabular-nums', dt.primary, dt.nums)}>
              {k.value}
            </p>
            {k.hint ? (
              <p className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-300">{k.hint}</p>
            ) : null}
          </div>
        ))}
      </div>

      <div className="mb-3 flex shrink-0 flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-neutral-400" />
          <input
            className={cn(searchField, 'ps-8')}
            placeholder="Nom, SKU, code-barres…"
            value={qDraft}
            onChange={(e) => setQDraft(e.target.value)}
          />
        </div>
        {(
          [
            ['all', 'Tous'],
            ['in', 'En stock'],
            ['low', 'Stock bas'],
            ['out', 'Rupture'],
            ['qc', t('inventory.qc.tab')],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={cn(
              'inline-flex h-8 items-center rounded-full border px-2.5 text-[12px] font-medium',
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
        {stockFilter !== 'qc' ? (
        <>
        <select
          className={filterSelect}
          value={connectionId}
          onChange={(e) => {
            setConnectionId(e.target.value)
            setPage(1)
          }}
        >
          <option value="">Tous les canaux</option>
          {connections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          className={filterSelect}
          value={warehouseId}
          onChange={(e) => {
            setWarehouseId(e.target.value)
            setPage(1)
          }}
        >
          <option value="">Tous les entrepôts</option>
          {warehouses.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
              {w.isDefault ? ' (défaut)' : ''}
            </option>
          ))}
        </select>
        <select
          className={filterSelect}
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as SortKey)
            setPage(1)
          }}
        >
          <option value="name">Tri : nom</option>
          <option value="available">Tri : disponible</option>
          <option value="lastMovement">Tri : dernier mouvement</option>
        </select>
        </>
        ) : null}
        <label className={cn('inline-flex cursor-pointer items-center gap-2 text-[12px] text-neutral-600 dark:text-neutral-300', stockFilter === 'qc' && 'hidden')}>
          <input
            type="checkbox"
            checked={includeNonPhysical}
            onChange={(e) => {
              setIncludeNonPhysical(e.target.checked)
              setPage(1)
            }}
          />
          Afficher les produits non physiques
        </label>
      </div>

      {stockFilter !== 'qc' && selected.size > 0 && canManage && !channelLocked ? (
        <div className="mb-2 flex shrink-0 items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[12px] dark:border-white/10 dark:bg-[#242424]">
          <span className="font-medium">{selected.size} sélectionné(s)</span>
          <button type="button" className={btnSecondary} onClick={() => openBulk('receive')}>
            Réception
          </button>
          <button type="button" className={btnSecondary} onClick={() => openBulk('adjust')}>
            Ajustement
          </button>
          {canTransfer ? (
            <button type="button" className={btnSecondary} onClick={() => openBulk('transfer')}>
              Transfert
            </button>
          ) : null}
          <button type="button" className={btnGhostIcon} onClick={() => setSelected(new Set())}>
            Annuler
          </button>
        </div>
      ) : null}

      {error ? <p className="mb-2 text-[13px] text-red-600">{error}</p> : null}

      {stockFilter === 'qc' ? (
        <div className="mb-2 flex shrink-0 flex-wrap items-center gap-2">
          <span className={cn('text-[12px]', dt.secondary)}>
            {qcData
              ? t('inventory.qc.summary', { qty: qcData.totalQty, hours: qcData.thresholdHours })
              : ''}
          </span>
          {qcSelected.size > 0 && canManage && !channelLocked ? (
            <>
              <span className="mx-1 h-4 w-px bg-neutral-200 dark:bg-neutral-700" />
              <span className="text-[12px] font-medium">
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
      ) : null}

      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-[#242424]">
        {stockFilter === 'qc' ? (
          qcData == null ? (
            <div className={cn('flex items-center justify-center gap-2 py-16 text-[13px]', dt.secondary)}>
              <Loader2 className="size-4 animate-spin" /> {t('common.loading')}
            </div>
          ) : (
            <table className="w-full text-left text-[12.5px]">
              <thead className="sticky top-0 z-[1] bg-[#fafafa] dark:bg-[#2a2a2a]">
                <tr className="text-[11px] uppercase tracking-[0.04em] text-neutral-500">
                  <th className="w-10 px-3 py-2.5">
                    <input
                      type="checkbox"
                      aria-label={t('settings.workflow.selectAll')}
                      checked={qcVisible.length > 0 && qcVisible.every((item) => qcSelected.has(qcKey(item)))}
                      onChange={(event) =>
                        setQcSelected(
                          event.target.checked ? new Set(qcVisible.map((item) => qcKey(item))) : new Set(),
                        )
                      }
                    />
                  </th>
                  <th className="px-3 py-2.5 font-semibold">{t('inventory.qc.col.product')}</th>
                  <th className="px-3 py-2.5 font-semibold">{t('inventory.qc.col.sku')}</th>
                  <th className="px-3 py-2.5 font-semibold">{t('inventory.qc.col.warehouse')}</th>
                  <th className="px-3 py-2.5 text-end font-semibold">{t('inventory.qc.col.qty')}</th>
                  <th className="px-3 py-2.5 font-semibold">{t('inventory.qc.col.since')}</th>
                  <th className="px-3 py-2.5 font-semibold">{t('inventory.qc.col.orders')}</th>
                </tr>
              </thead>
              <tbody>
                {qcVisible.map((item) => (
                  <tr key={qcKey(item)} className="border-t border-neutral-100 dark:border-white/[0.06]">
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label={`${item.productTitle} — ${item.warehouseName}`}
                        checked={qcSelected.has(qcKey(item))}
                        onChange={(event) =>
                          setQcSelected((prev) => {
                            const next = new Set(prev)
                            if (event.target.checked) next.add(qcKey(item))
                            else next.delete(qcKey(item))
                            return next
                          })
                        }
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={cn('block font-medium', dt.primary)}>{item.productTitle}</span>
                      {item.variantTitle ? (
                        <span className={cn('block text-[11px]', dt.secondary)}>{item.variantTitle}</span>
                      ) : null}
                    </td>
                    <td className={cn('px-3 py-2.5', dt.secondary)}>{item.sku ?? '—'}</td>
                    <td className={cn('px-3 py-2.5', dt.secondary)}>{item.warehouseName}</td>
                    <td className={cn('px-3 py-2.5 text-end tabular-nums', dt.nums)}>{item.qty}</td>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex items-center gap-1.5">
                        <span className={item.overdue ? 'font-semibold text-red-600 dark:text-red-400' : dt.secondary}>
                          {qcAgeLabel(item.ageHours)}
                        </span>
                        {item.overdue ? (
                          <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-800 dark:bg-red-500/15 dark:text-red-200">
                            {t('inventory.qc.overdue')}
                          </span>
                        ) : null}
                      </span>
                      <span className={cn('block text-[11px]', dt.tertiary)} title={new Date(item.enteredAt).toLocaleString(currentAppDateLocale())}>
                        {new Date(item.enteredAt).toLocaleDateString(currentAppDateLocale())}
                      </span>
                    </td>
                    <td className={cn('px-3 py-2.5', dt.secondary)}>
                      {item.orders.length
                        ? item.orders.map((o) => o.externalNumber ?? o.id).join(', ')
                        : '—'}
                    </td>
                  </tr>
                ))}
                {qcVisible.length === 0 ? (
                  <tr>
                    <td colSpan={7} className={cn('px-3 py-10 text-center text-[13px]', dt.secondary)}>
                      {t('inventory.qc.empty')}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          )
        ) : loading ? (
          <div className={cn('flex items-center justify-center gap-2 py-16 text-[13px]', dt.secondary)}>
            <Loader2 className="size-4 animate-spin" /> Chargement…
          </div>
        ) : (
          <table className="w-full text-left text-[12.5px]">
            <thead className="sticky top-0 z-[1] bg-[#fafafa] dark:bg-[#2a2a2a]">
              <tr className="text-[11px] uppercase tracking-[0.04em] text-neutral-500">
                <th className="w-10 px-3 py-2.5">
                  <input type="checkbox" checked={allSelected} onChange={toggleAll} />
                </th>
                <th className="px-3 py-2.5 font-semibold">Produit</th>
                <th className="px-3 py-2.5 font-semibold">SKU</th>
                <th className="px-3 py-2.5 text-end font-semibold" title="Coût d’achat (≠ prix de vente)">
                  Coût
                </th>
                <th className="px-3 py-2.5 text-end font-semibold">Disponible</th>
                <th className="px-3 py-2.5 text-end font-semibold">Réservé</th>
                <th className="px-3 py-2.5 text-end font-semibold">Physique</th>
                {showQcColumns ? (
                  <>
                    <th
                      className="px-3 py-2.5 text-end font-semibold"
                      title="Articles rentrés en attente de décision — non vendables"
                    >
                      Contrôle qualité
                    </th>
                    <th
                      className="px-3 py-2.5 text-end font-semibold"
                      title="Articles endommagés en attente de rebut — non vendables"
                    >
                      Endommagé
                    </th>
                  </>
                ) : null}
                <th
                  className="px-3 py-2.5 font-semibold"
                  title="Précommande : commandable à 0 stock. Ne permet pas de confirmer sans réserve."
                >
                  Vente sans stock
                </th>
                <th className="px-3 py-2.5 text-end font-semibold">Seuil</th>
                <th
                  className="px-3 py-2.5 text-end font-semibold"
                  title="Quantité demandée par les commandes confirmées en attente de stock"
                >
                  Commandes en attente
                </th>
                <th className="px-3 py-2.5 text-end font-semibold">Dernier mvt</th>
                <th className="w-10 px-2 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {items.map((r) => {
                const sub = variantSubtitle(r.variantTitle)
                return (
                <tr
                  key={r.variantId}
                  role="button"
                  tabIndex={0}
                  onClick={() => setDetailId(r.productId)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setDetailId(r.productId)
                    }
                  }}
                  className="cursor-pointer border-t border-neutral-100 transition-colors hover:bg-neutral-50 dark:border-white/[0.06] dark:hover:bg-white/[0.03]"
                >
                  <td
                    className="px-3 py-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(r.variantId)}
                      onChange={() => toggleOne(r.variantId)}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {r.imageUrl ? (
                        <img
                          src={r.imageUrl}
                          alt=""
                          className="size-9 shrink-0 rounded-lg object-cover"
                        />
                      ) : (
                        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-neutral-100 dark:bg-white/10">
                          <PackagePlus className="size-3.5 text-neutral-400" />
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-medium text-neutral-900 dark:text-neutral-100">
                          {r.productTitle}
                        </p>
                        {sub ? (
                          <p className={cn('truncate text-[11px]', dt.secondary)}>{sub}</p>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td className={cn('px-3 py-2 tabular-nums', dt.nums, dt.secondary)}>
                    {r.sku ?? '—'}
                  </td>
                  <td
                    className="px-3 py-2 text-end"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {canManage ? (
                      <CostInlineInput
                        value={r.costPrice}
                        onSave={async (n) => {
                          if (!token) return
                          await patchVariant(token, r.variantId, { costPrice: n })
                          setItems((rows) =>
                            rows.map((row) =>
                              row.variantId === r.variantId ? { ...row, costPrice: n } : row,
                            ),
                          )
                        }}
                      />
                    ) : (
                      <span className={cn('tabular-nums', dt.nums)}>
                        {r.costPrice != null ? r.costPrice : '—'}
                      </span>
                    )}
                  </td>
                  <td
                    className="px-3 py-2 text-end"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {r.inventoryTracked && !channelLocked && canManage && r.available != null ? (
                      <div className="inline-flex justify-end">
                        <WarehouseStockChevron
                          total={r.available}
                          byWarehouse={r.byWarehouse}
                          sellWithoutStock={r.sellWithoutStock}
                          reorderPoint={r.reorderPoint}
                          singleWarehouseId={warehouseId || null}
                          onSaveWarehouse={(whId, next) => void applyAvailable(r, next, whId)}
                        />
                      </div>
                    ) : (
                      <span className={cn('tabular-nums font-semibold', dt.nums)}>
                        {r.inventoryTracked ? (r.available ?? '—') : 'Non suivi'}
                      </span>
                    )}
                  </td>
                  <td className={cn('px-3 py-2 text-end tabular-nums', dt.nums)}>{r.reserved}</td>
                  <td className={cn('px-3 py-2 text-end tabular-nums', dt.nums)}>{r.onHand}</td>
                  {showQcColumns ? (
                    <>
                      <td className={cn('px-3 py-2 text-end tabular-nums', dt.nums)}>
                        {(r.qualityControl ?? 0) > 0 ? (
                          <span className="font-semibold text-amber-600 dark:text-amber-400">{r.qualityControl}</span>
                        ) : (
                          <span className={dt.secondary}>—</span>
                        )}
                      </td>
                      <td className={cn('px-3 py-2 text-end tabular-nums', dt.nums)}>
                        {(r.damaged ?? 0) > 0 ? (
                          <span className="font-semibold text-red-600 dark:text-red-400">{r.damaged}</span>
                        ) : (
                          <span className={dt.secondary}>—</span>
                        )}
                      </td>
                    </>
                  ) : null}
                  <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                    <Switch
                      size="sm"
                      checked={Boolean(r.sellWithoutStock)}
                      disabled={!canManage}
                      disabledReason="Réservé aux rôles pouvant gérer l’inventaire"
                      aria-label="Vente sans stock"
                      onCheckedChange={(v) => {
                        if (!token) return
                        const prev = r.sellWithoutStock
                        setItems((rows) =>
                          rows.map((row) =>
                            row.variantId === r.variantId
                              ? { ...row, sellWithoutStock: v }
                              : row,
                          ),
                        )
                        void patchProduct(token, r.productId, { sellWithoutStock: v }).catch(
                          () => {
                            setItems((rows) =>
                              rows.map((row) =>
                                row.variantId === r.variantId
                                  ? { ...row, sellWithoutStock: prev }
                                  : row,
                              ),
                            )
                          },
                        )
                      }}
                    />
                  </td>
                  <td className="px-3 py-2 text-end" onClick={(e) => e.stopPropagation()}>
                    {!channelLocked && canManage ? (
                      <input
                        type="number"
                        min={0}
                        className={cn(
                          'ms-auto h-7 w-14 rounded-md border border-transparent bg-transparent px-1 text-end text-[12px] outline-none hover:border-neutral-200 focus:border-neutral-300 dark:hover:border-white/10',
                          dt.nums,
                        )}
                        defaultValue={r.reorderPoint}
                        key={`${r.variantId}-${r.reorderPoint}`}
                        onBlur={(e) => {
                          const next = Math.max(0, Math.floor(Number(e.target.value) || 0))
                          if (next !== r.reorderPoint) void applyReorder(r, next)
                        }}
                      />
                    ) : (
                      <span className={cn('tabular-nums', dt.nums)}>{r.reorderPoint}</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-end" onClick={(e) => e.stopPropagation()}>
                    {r.awaitingOrdersCount > 0 ? (
                      <Link
                        to="/app/orders?status=stock&stockKind=confirmed"
                        className="inline-flex min-w-[1.75rem] items-center justify-center rounded-md bg-violet-100 px-1.5 py-0.5 font-semibold tabular-nums text-violet-900 underline-offset-2 hover:underline dark:bg-violet-950/50 dark:text-violet-200"
                        title="Confirmées en attente de stock"
                      >
                        {r.awaitingOrdersCount}
                      </Link>
                    ) : (
                      <span className={dt.secondary}>0</span>
                    )}
                  </td>
                  <td className={cn('px-3 py-2 text-end text-[11px]', dt.secondary)}>
                    {formatRelative(r.lastMovementAt)}
                  </td>
                  <td className="px-2 py-2 text-end" onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger className={cn(btnGhostIcon, 'size-8')} aria-label="Actions">
                        <MoreHorizontal className="size-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44">
                        <DropdownMenuItem onSelect={() => setDetailId(r.productId)}>
                          Voir le produit
                        </DropdownMenuItem>
                        {canManage && !channelLocked ? (
                          <>
                            <DropdownMenuItem onSelect={() => openReceiveForRow(r)}>
                              <PackagePlus className="size-3.5" />
                              + Réception
                            </DropdownMenuItem>
                            {canTransfer ? (
                              <DropdownMenuItem onSelect={() => openTransferForRow(r)}>
                                <SlidersHorizontal className="size-3.5" />
                                Transférer
                              </DropdownMenuItem>
                            ) : null}
                            {(r.qualityControl ?? 0) > 0 ? (
                              <>
                                <DropdownMenuItem
                                  onSelect={() => openBucketAction(r, 'QC', 'DISPONIBLE', 'Remettre en vente')}
                                >
                                  Contrôle qualité OK — remettre en vente
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onSelect={() => openBucketAction(r, 'QC', 'ENDOMMAGE', 'Marquer endommagé')}
                                >
                                  Contrôle qualité KO — endommagé
                                </DropdownMenuItem>
                              </>
                            ) : null}
                            {(r.damaged ?? 0) > 0 ? (
                              <DropdownMenuItem
                                onSelect={() => openBucketAction(r, 'ENDOMMAGE', 'RETIRE', 'Mettre au rebut')}
                              >
                                Endommagé — mettre au rebut
                              </DropdownMenuItem>
                            ) : null}
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              )})}
              {!items.length ? (
                <tr>
                  <td colSpan={showQcColumns ? 14 : 12} className={cn('px-3 py-10 text-center text-[13px]', dt.secondary)}>
                    Aucune variante
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        )}
      </div>

      {stockFilter !== 'qc' ? (
      <div className="mt-2 flex shrink-0 items-center justify-between gap-2 text-[12px]">
        <span className={dt.secondary}>
          {total} variante{total !== 1 ? 's' : ''}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={btnSecondary}
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Précédent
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
            Suivant
          </button>
        </div>
      </div>
      ) : null}

      {token && canManage ? (
        <StockActionsDialogs
          token={token}
          open={stockOpen}
          initialLines={bulkLines}
          defaultWarehouseId={warehouseId || invSettings?.defaultWarehouse?.id}
          onClose={() => {
            setStockOpen(null)
            setBulkLines(undefined)
          }}
          onDone={(meta) => {
            setSelected(new Set())
            void reload()
            if (meta?.kind === 'receive') setSuccessToast('Stock réceptionné')
            else if (meta?.kind === 'transfer') setSuccessToast('Stock transféré')
            else if (meta?.kind === 'adjust') setSuccessToast('Stock ajusté')
          }}
          lockedReason={
            channelLocked
              ? `Stock géré par ${invSettings?.masterConnection?.name ?? 'la boutique'} — modifiez-le dans la boutique`
              : null
          }
        />
      ) : null}
      {successToast ? (
        <StockSuccessToast message={successToast} onDismiss={() => setSuccessToast(null)} />
      ) : null}

      <Dialog open={Boolean(bucketAction)} onOpenChange={(o) => { if (!o) setBucketAction(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{bucketAction?.label}</DialogTitle>
            <DialogDescription>
              {bucketAction
                ? `${bucketAction.row.productTitle} — ${bucketAction.maxQty} article${bucketAction.maxQty > 1 ? 's' : ''} en attente. Le déplacement est écrit dans le registre des mouvements.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <label className="block">
            <span className="text-[13px] font-medium text-neutral-800 dark:text-neutral-100">Quantité</span>
            <input
              type="number"
              min={1}
              max={bucketAction?.maxQty ?? 1}
              value={bucketQty}
              onChange={(e) => setBucketQty(e.target.value)}
              className="mt-1.5 h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-[13px] outline-none focus:border-neutral-500 dark:border-neutral-600 dark:bg-neutral-950"
            />
          </label>
          {bucketError ? <p className="text-[13px] text-red-600">{bucketError}</p> : null}
          <DialogFooter>
            <button type="button" className={btnSecondary} onClick={() => setBucketAction(null)}>
              Annuler
            </button>
            <button
              type="button"
              className={btnPrimary}
              disabled={bucketBusy}
              onClick={() => void confirmBucketAction()}
            >
              {bucketBusy ? 'En cours…' : 'Confirmer'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ProductDetailSheet
        productId={detailId}
        open={detailId != null}
        onOpenChange={(open) => {
          if (!open) setDetailId(null)
        }}
        onUpdated={() => void reload()}
      />
    </section>
  )
}

/** Coût d’achat — éditable uniquement Inventaire / fiche produit (≠ prix canal). */
function CostInlineInput({
  value,
  onSave,
}: {
  value: number | null
  onSave: (v: number | null) => Promise<void>
}) {
  const [draft, setDraft] = useState(value == null ? '' : String(value))
  useEffect(() => setDraft(value == null ? '' : String(value)), [value])
  return (
    <input
      type="number"
      step={0.001}
      min={0}
      className={cn(
        'ms-auto h-7 w-14 rounded-md border border-transparent bg-transparent px-1 text-end text-[12px] outline-none hover:border-neutral-200 focus:border-neutral-300 dark:hover:border-white/10',
        dt.nums,
      )}
      value={draft}
      placeholder="—"
      aria-label="Coût d’achat"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const next = draft.trim() === '' ? null : Number(draft)
        if (next === value || (next == null && value == null)) return
        if (next != null && !Number.isFinite(next)) {
          setDraft(value == null ? '' : String(value))
          return
        }
        void onSave(next).catch(() => setDraft(value == null ? '' : String(value)))
      }}
    />
  )
}
