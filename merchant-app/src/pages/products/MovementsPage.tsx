import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowLeftRight,
  ArrowDownToLine,
  Download,
  Package,
  PackageCheck,
  RotateCcw,
  Search,
  Slash,
  Truck,
  UserPlus,
  UserMinus,
  Wrench,
  X,
} from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { dt, dtFont } from '@/components/data-table'
import {
  Avatar,
  FilterChip,
  FilterSelect,
  FilterSelectItem,
  LoadingCrossfade,
  Skeleton,
  SkeletonBar,
  skeletonRootClass,
} from '@afterlead/ui'
import { formatOrderRef } from '@/lib/format-order-ref'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  fetchTenantMovements,
  fetchWarehouses,
  type MovementDisplayKind,
  type TenantMovementRow,
  type WarehouseRow,
} from '@/lib/inventory-api'
import { fulfillmentProviderName, isProviderManaged } from '@/lib/wms-warehouse'
import { localizeStoredReason } from '@/lib/movement-reasons'
import {
  MOVEMENT_DISPLAY_KINDS,
  movementDisplayKindLabel,
  movementTypeLabel,
} from '@/lib/stock-movement-types'
import {
  PeriodPicker,
  PERIOD_TRIGGER_SM,
  defaultPeriodRange,
  type PeriodPresetKey,
  type PeriodValue,
} from '@/components/ui/period-picker'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { btnSecondary, filterSelect, searchField } from '@/pages/products/products-ui'
import {
  currentAppDateLocale,
  formatAppDateMedium,
  formatAppTime,
  TUNIS_TIME_ZONE,
} from '@/lib/date-format'
import { tunisToday } from '@/lib/tunis-day'

const KIND_ICON: Record<
  MovementDisplayKind,
  { Icon: typeof Package; className: string }
> = {
  RECEIVE_SUPPLIER: {
    Icon: ArrowDownToLine,
    className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  SHIP_SALE: {
    Icon: Truck,
    className: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300',
  },
  INTERNAL_RELEASE: {
    Icon: Package,
    className: 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200',
  },
  RETURN_CUSTOMER: {
    Icon: RotateCcw,
    className: 'bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-300',
  },
  INTERNAL_RETURN: {
    Icon: RotateCcw,
    className: 'bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-300',
  },
  HANDOUT_OUT: {
    Icon: UserPlus,
    className: 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200',
  },
  HANDOUT_RETURN: {
    Icon: UserMinus,
    className: 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200',
  },
  PREPACK: {
    Icon: PackageCheck,
    className: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-300',
  },
  ADJUST: {
    Icon: Wrench,
    className: 'bg-neutral-200 text-neutral-800 dark:bg-white/10 dark:text-neutral-200',
  },
  DAMAGE_LOSS: {
    Icon: Slash,
    className: 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300',
  },
  INTERNAL_TRANSFER: {
    Icon: ArrowLeftRight,
    className: 'bg-neutral-100 text-neutral-700 dark:bg-white/10 dark:text-neutral-300',
  },
  ORDER_RESERVATION: {
    Icon: Package,
    className: 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200',
  },
  ORDER_RELEASE: {
    Icon: Package,
    className: 'bg-neutral-100 text-neutral-700 dark:bg-white/10 dark:text-neutral-300',
  },
  OTHER: {
    Icon: Package,
    className: 'bg-neutral-100 text-neutral-700 dark:bg-white/10 dark:text-neutral-300',
  },
}

function dayKey(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TUNIS_TIME_ZONE }).format(new Date(iso))
}

function shiftYmd(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dtLocal = new Date(Date.UTC(y!, m! - 1, d! + delta))
  return dtLocal.toISOString().slice(0, 10)
}

function dayHeading(
  key: string,
  t: (k: MessageKey, vars?: Record<string, string | number>) => string,
): string {
  const today = tunisToday()
  if (key === today) return t('products.movements.day.today')
  if (key === shiftYmd(today, -1)) return t('products.movements.day.yesterday')
  const d = new Date(`${key}T12:00:00+01:00`)
  return d.toLocaleDateString(currentAppDateLocale(), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: TUNIS_TIME_ZONE,
  })
}

function signedLabel(n: number): string {
  if (n > 0) return `+${n}`
  return String(n)
}

function formatLoc(
  loc: TenantMovementRow['locationFrom'],
  warehouseName: string,
  t: (k: MessageKey, vars?: Record<string, string | number>) => string,
): string {
  if (!loc) return ''
  if (loc.kind === 'preparer' && loc.heldByFirstName) {
    return t('products.movements.loc.chez', { name: loc.heldByFirstName })
  }
  if (loc.kind === 'prepack') return t('products.movements.loc.prepack')
  if (loc.kind === 'staging') return t('products.movements.loc.staging')
  if (loc.kind === 'warehouse') return loc.label || warehouseName
  return loc.label || loc.code
}

function fromToLabel(
  r: TenantMovementRow,
  t: (k: MessageKey, vars?: Record<string, string | number>) => string,
): string {
  const kind = r.displayKind ?? 'OTHER'
  const wh = r.warehouseName || t('products.movements.warehouseFallback')
  const from = formatLoc(r.locationFrom, wh, t)
  const to = formatLoc(r.locationTo, wh, t)
  if (from && to) return t('products.movements.arrow', { from, to })
  if (kind === 'SHIP_SALE') {
    const order = formatOrderRef(r.orderRef, r.orderId)
    return t('products.movements.arrow', {
      from: from || wh,
      to: t('products.movements.toClient', { order }),
    })
  }
  if (kind === 'RECEIVE_SUPPLIER') {
    return t('products.movements.arrow', {
      from: t('products.movements.fromSupplier'),
      to: to || wh,
    })
  }
  if (kind === 'RETURN_CUSTOMER') {
    const order = formatOrderRef(r.orderRef, r.orderId)
    return t('products.movements.arrow', {
      from: t('products.movements.toClient', { order }),
      to: to || wh,
    })
  }
  if (from && !to) return from
  if (!from && to) return to
  return wh
}

function variantDisplayName(r: TenantMovementRow): string {
  const vt = (r.variantTitle || '').trim()
  if (vt && !/^default(\s*title)?$/i.test(vt)) return vt
  return r.productTitle
}

/** Product + SKU in grey — never repeat the bold primary name. */
function productGreyLine(r: TenantMovementRow): string {
  const primary = variantDisplayName(r)
  const parts: string[] = []
  if (r.productTitle && r.productTitle !== primary) parts.push(r.productTitle)
  if (r.sku) parts.push(r.sku)
  return parts.join(' · ')
}

function handoutChipLabel(
  r: TenantMovementRow,
  t: (k: MessageKey, vars?: Record<string, string | number>) => string,
): string {
  const id = (r.handoutRef || r.handoutId?.slice(-4) || '').replace(/^#/, '').toUpperCase()
  return t('products.movements.ref.handout', { id })
}

function MovementsSkeleton() {
  return (
    <div aria-busy="true" className={cn(skeletonRootClass, 'flex min-h-0 flex-1 flex-col gap-3')}>
      <div className="flex items-center justify-between gap-3">
        <SkeletonBar value width={180} />
        <SkeletonBar width={120} className="h-8" />
      </div>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-7 w-24 rounded-lg" />
        ))}
      </div>
      <div className="rounded-xl border border-surface-border bg-surface-2 p-3 shadow-card">
        <SkeletonBar width={100} className="mb-3" />
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 border-t border-surface-border-subtle py-3 first:border-t-0">
            <Skeleton className="size-7 shrink-0 rounded-md" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <SkeletonBar width="40%" />
              <SkeletonBar width="55%" />
            </div>
            <SkeletonBar width={64} />
            <SkeletonBar width={48} />
          </div>
        ))}
      </div>
    </div>
  )
}

export function MovementsPage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const [searchParams] = useSearchParams()
  const [items, setItems] = useState<TenantMovementRow[]>([])
  const [total, setTotal] = useState(0)
  const [summary, setSummary] = useState({ inbound: 0, outbound: 0, adjustments: 0 })
  const [balanceAfterAvailable, setBalanceAfterAvailable] = useState(false)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [kinds, setKinds] = useState<MovementDisplayKind[]>([])
  const [qDraft, setQDraft] = useState('')
  const [q, setQ] = useState('')
  const initialRange = defaultPeriodRange('30d')
  const [from, setFrom] = useState(initialRange.from)
  const [to, setTo] = useState(initialRange.to)
  const [period, setPeriod] = useState<PeriodValue>({
    preset: '30d',
    from: initialRange.from,
    to: initialRange.to,
  })
  const [warehouseId, setWarehouseId] = useState('')
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([])
  const [variantId, setVariantId] = useState(() => searchParams.get('variantId') ?? '')
  const [selected, setSelected] = useState<TenantMovementRow | null>(null)
  const pageSize = 50

  const showWarehouseFilter = warehouses.length > 1

  const reload = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const [res, whs] = await Promise.all([
        fetchTenantMovements(token, {
          kinds: kinds.length ? kinds : undefined,
          q: q || undefined,
          from: from || undefined,
          to: to ? `${to}T23:59:59.999` : undefined,
          warehouseId: warehouseId || undefined,
          variantId: variantId || undefined,
          page,
          pageSize,
        }),
        fetchWarehouses(token).catch(() => [] as WarehouseRow[]),
      ])
      setItems(res.items)
      setTotal(res.total)
      setSummary(res.summary ?? { inbound: 0, outbound: 0, adjustments: 0 })
      setBalanceAfterAvailable(Boolean(res.balanceAfterAvailable))
      setWarehouses(whs.filter((w) => !w.archivedAt))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setLoading(false)
    }
  }, [token, kinds, q, from, to, warehouseId, variantId, page, t])

  useEffect(() => {
    void reload()
  }, [reload])

  const variantLabel = variantId
    ? (() => {
        const first = items.find((r) => r.variantId === variantId)
        if (!first) return variantId
        return first.variantTitle && first.variantTitle !== first.productTitle
          ? `${first.productTitle} — ${first.variantTitle}`
          : first.productTitle
      })()
    : ''

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1)
      setQ(qDraft.trim())
    }, 250)
    return () => window.clearTimeout(timer)
  }, [qDraft])

  function toggleKind(k: MovementDisplayKind) {
    setPage(1)
    setKinds((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]))
  }

  function exportCsv() {
    const header = [
      'date',
      'product',
      'variant',
      'sku',
      'kind',
      'from',
      'to',
      'qty',
      'scopeQty',
      'balanceAfter',
      'reason',
      'user',
      'order',
    ]
    const lines = [
      header.join(','),
      ...items.map((r) =>
        [
          r.createdAt,
          JSON.stringify(r.productTitle),
          JSON.stringify(r.variantTitle),
          JSON.stringify(r.sku ?? ''),
          movementDisplayKindLabel(t, r.displayKind ?? r.type),
          JSON.stringify(r.locationFrom?.label ?? ''),
          JSON.stringify(r.locationTo?.label ?? ''),
          r.qty,
          r.scopeQty ?? '',
          r.balanceAfter ?? '',
          JSON.stringify(localizeStoredReason(r, t)),
          JSON.stringify(r.actorName ?? ''),
          JSON.stringify(r.orderRef ?? ''),
        ].join(','),
      ),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${t('products.movements.csvFile')}-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const pageCount = Math.max(1, Math.ceil(total / pageSize))

  const groups = useMemo(() => {
    const map = new Map<string, TenantMovementRow[]>()
    for (const r of items) {
      const key = dayKey(r.createdAt)
      const list = map.get(key)
      if (list) list.push(r)
      else map.set(key, [r])
    }
    return [...map.entries()]
  }, [items])

  const showSkeleton = loading && items.length === 0

  return (
    <div
      className={cn('relative flex min-h-0 flex-1 flex-col gap-3 bg-surface-1 antialiased', dt.primary)}
      style={dtFont}
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <h1 className={cn('text-page-title', dt.primary)}>{t('nav.products.movements')}</h1>
        <button type="button" className={btnSecondary} onClick={() => exportCsv()} disabled={!items.length}>
          <Download className="size-3.5" />
          {t('products.movements.exportCsv')}
        </button>
      </div>

      {error ? <p className="text-button text-red-600">{error}</p> : null}

      <LoadingCrossfade loading={showSkeleton} skeleton={<MovementsSkeleton />}>
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-neutral-400" />
                <input
                  type="search"
                  name="app-search"
                  autoComplete="off"
                  className={cn(searchField, 'ps-8')}
                  placeholder={t('products.movements.searchPlaceholder')}
                  value={qDraft}
                  onChange={(e) => setQDraft(e.target.value)}
                />
              </div>
              <PeriodPicker
                presets={['7d', '30d', '90d']}
                allowCustom
                size="sm"
                className={cn(PERIOD_TRIGGER_SM, filterSelect)}
                ariaLabel={t('exp.history.dateRange')}
                placeholder={t('exp.history.dateRange')}
                value={period}
                onChange={(next) => {
                  setPeriod(next)
                  if (next.preset === 'custom') {
                    setFrom(next.from ?? '')
                    setTo(next.to ?? '')
                  } else {
                    const range = defaultPeriodRange(next.preset as PeriodPresetKey)
                    setFrom(range.from)
                    setTo(range.to)
                    setPeriod({ preset: next.preset, from: range.from, to: range.to })
                  }
                  setPage(1)
                }}
              />
              {showWarehouseFilter ? (
                <FilterSelect
                  className={filterSelect}
                  value={warehouseId}
                  aria-label={t('products.movements.filter.location')}
                  onValueChange={(next) => {
                    setWarehouseId(next)
                    setPage(1)
                  }}
                >
                  <FilterSelectItem value="">{t('products.movements.allWarehouses')}</FilterSelectItem>
                  {warehouses.map((w) => (
                    <FilterSelectItem key={w.id} value={w.id}>
                      {w.name}
                      {isProviderManaged(w) && w.fulfillmentProvider
                        ? ` · ${t('warehouses.managedBy', { provider: fulfillmentProviderName(w.fulfillmentProvider) })}`
                        : ''}
                    </FilterSelectItem>
                  ))}
                </FilterSelect>
              ) : null}
              {variantId ? (
                <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-neutral-900 bg-neutral-900 ps-3 pe-1.5 text-body-sm text-white dark:border-neutral-100 dark:bg-neutral-100 dark:text-neutral-900">
                  {t('products.movements.variantChip', { label: variantLabel })}
                  <button
                    type="button"
                    aria-label={t('common.close')}
                    className="inline-flex size-5 items-center justify-center rounded-full hover:bg-white/20 dark:hover:bg-black/10"
                    onClick={() => {
                      setVariantId('')
                      setPage(1)
                    }}
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {MOVEMENT_DISPLAY_KINDS.map((k) => (
                <FilterChip key={k} selected={kinds.includes(k)} onClick={() => toggleKind(k)}>
                  {movementDisplayKindLabel(t, k)}
                </FilterChip>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-body-sm text-muted-foreground">
              <span>
                {t('products.movements.summary', {
                  inbound: signedLabel(summary.inbound),
                  outbound: signedLabel(summary.outbound),
                  adjustments: signedLabel(summary.adjustments),
                })}
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-surface-border bg-surface-2 shadow-card">
              {!items.length ? (
                <p className="px-4 py-10 text-center text-body-md text-muted-foreground">
                  {t('products.movements.empty')}
                </p>
              ) : (
                <div>
                  <div
                    className={cn(
                      'sticky top-0 z-10 grid gap-3 border-b border-surface-border bg-surface-2/95 px-3 py-2 text-body-xs font-medium uppercase tracking-wide text-muted-foreground backdrop-blur',
                      balanceAfterAvailable
                        ? 'grid-cols-[72px_minmax(140px,1.4fr)_minmax(120px,1fr)_minmax(120px,1.2fr)_64px_72px_minmax(80px,0.9fr)_40px]'
                        : 'grid-cols-[72px_minmax(140px,1.4fr)_minmax(120px,1fr)_minmax(120px,1.2fr)_64px_minmax(80px,0.9fr)_40px]',
                    )}
                  >
                    <span />
                    <span>{t('products.movements.col.product')}</span>
                    <span>{t('products.movements.col.movement')}</span>
                    <span>{t('products.movements.col.fromTo')}</span>
                    <span className="text-end">{t('products.movements.col.qty')}</span>
                    {balanceAfterAvailable ? (
                      <span className="text-end">{t('products.movements.col.availableAfter')}</span>
                    ) : null}
                    <span>{t('products.movements.col.reference')}</span>
                    <span className="text-center">{t('products.movements.col.by')}</span>
                  </div>

                  {groups.map(([key, rows]) => (
                    <section key={key}>
                      <h2 className="sticky top-8 z-[9] border-b border-surface-border-subtle bg-surface-1/90 px-3 py-2 text-body-sm font-semibold text-foreground backdrop-blur">
                        {dayHeading(key, t)}
                      </h2>
                      <ul>
                        {rows.map((r) => {
                          const kind = (r.displayKind ?? 'OTHER') as MovementDisplayKind
                          const meta = KIND_ICON[kind] ?? KIND_ICON.OTHER
                          const Icon = meta.Icon
                          const scope = r.scopeQty ?? 0
                          const reason = localizeStoredReason(r, t)
                          const greySub = productGreyLine(r)
                          const qtyInternal =
                            scope === 0 &&
                            Math.abs(r.qty) > 0 &&
                            (kind === 'INTERNAL_TRANSFER' || kind === 'PREPACK')
                          const qtyReserve = kind === 'ORDER_RESERVATION'
                          const qtyRelease = kind === 'ORDER_RELEASE'
                          return (
                            <li key={r.id}>
                              <button
                                type="button"
                                onClick={() => setSelected(r)}
                                className={cn(
                                  'grid w-full gap-3 border-b border-surface-border-subtle px-3 py-2.5 text-start transition-colors hover:bg-neutral-50 dark:hover:bg-white/[0.03]',
                                  balanceAfterAvailable
                                    ? 'grid-cols-[72px_minmax(140px,1.4fr)_minmax(120px,1fr)_minmax(120px,1.2fr)_64px_72px_minmax(80px,0.9fr)_40px]'
                                    : 'grid-cols-[72px_minmax(140px,1.4fr)_minmax(120px,1fr)_minmax(120px,1.2fr)_64px_minmax(80px,0.9fr)_40px]',
                                )}
                              >
                                <span className={cn('whitespace-nowrap tabular-nums', dt.secondary)}>
                                  {formatAppTime(r.createdAt)}
                                </span>
                                <span className="flex min-w-0 items-start gap-2">
                                  {r.imageUrl ? (
                                    <img
                                      src={r.imageUrl}
                                      alt=""
                                      className="mt-0.5 size-7 shrink-0 rounded-md object-cover"
                                    />
                                  ) : (
                                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-neutral-100 dark:bg-white/10">
                                      <Package className="size-3.5 text-neutral-400" />
                                    </span>
                                  )}
                                  <span className="min-w-0">
                                    <span className="block truncate text-body-sm font-medium text-foreground">
                                      {variantDisplayName(r)}
                                    </span>
                                    {greySub ? (
                                      <span className="block truncate text-body-xs text-muted-foreground">
                                        {greySub}
                                      </span>
                                    ) : null}
                                  </span>
                                </span>
                                <span className="min-w-0">
                                  <span
                                    className={cn(
                                      'inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-body-xs font-medium',
                                      meta.className,
                                    )}
                                  >
                                    <Icon className="size-3 shrink-0" />
                                    <span className="truncate">{movementDisplayKindLabel(t, kind)}</span>
                                  </span>
                                </span>
                                <span className={cn('min-w-0 truncate text-body-sm', dt.secondary)}>
                                  {fromToLabel(r, t)}
                                </span>
                                <span className="text-end tabular-nums">
                                  {qtyReserve ? (
                                    <span className="font-medium text-amber-800 dark:text-amber-300">
                                      {t('products.movements.qtyReserve', { qty: Math.abs(r.qty) })}
                                    </span>
                                  ) : qtyRelease ? (
                                    <span className="text-muted-foreground">
                                      {t('products.movements.qtyRelease', { qty: Math.abs(r.qty) })}
                                    </span>
                                  ) : qtyInternal ? (
                                    <span className="text-muted-foreground">
                                      {t('products.movements.qtyInternal', { qty: Math.abs(r.qty) })}
                                    </span>
                                  ) : scope === 0 ? (
                                    <span className="text-muted-foreground">{signedLabel(r.qty)}</span>
                                  ) : (
                                    <span
                                      className={cn(
                                        'font-semibold',
                                        scope > 0
                                          ? 'text-emerald-700 dark:text-emerald-400'
                                          : 'text-red-600 dark:text-red-400',
                                      )}
                                    >
                                      {signedLabel(scope)}
                                    </span>
                                  )}
                                </span>
                                {balanceAfterAvailable ? (
                                  <span className="text-end tabular-nums text-body-sm">
                                    {r.balanceAfter ?? '—'}
                                  </span>
                                ) : null}
                                <span className="min-w-0">
                                  {r.handoutId ? (
                                    <Link
                                      to={`/app/wms/dotations/${r.handoutId}`}
                                      onClick={(e) => e.stopPropagation()}
                                      className="inline-flex max-w-full truncate rounded-md bg-neutral-100 px-1.5 py-0.5 text-body-xs font-medium hover:underline dark:bg-white/10"
                                    >
                                      {handoutChipLabel(r, t)}
                                    </Link>
                                  ) : r.orderId ? (
                                    <Link
                                      to={`/app/orders?order=${r.orderId}`}
                                      onClick={(e) => e.stopPropagation()}
                                      className="inline-flex max-w-full truncate rounded-md bg-neutral-100 px-1.5 py-0.5 text-body-xs font-medium hover:underline dark:bg-white/10"
                                    >
                                      {formatOrderRef(r.orderRef, r.orderId)}
                                    </Link>
                                  ) : (
                                    <span className={dt.secondary}>—</span>
                                  )}
                                </span>
                                <span className="flex justify-center">
                                  {r.actorName ? (
                                    <Avatar name={r.actorName} size="sm" />
                                  ) : (
                                    <span className={dt.secondary}>—</span>
                                  )}
                                </span>
                              </button>
                              {reason ? (
                                <p className="whitespace-normal break-words border-b border-surface-border-subtle px-3 pb-2.5 ps-[84px] text-body-xs text-muted-foreground">
                                  {reason}
                                </p>
                              ) : null}
                            </li>
                          )
                        })}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 text-body-sm">
              <span className={dt.secondary}>{t('products.movements.page', { page, count: pageCount })}</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={btnSecondary}
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  {t('common.previous')}
                </button>
                <button
                  type="button"
                  className={btnSecondary}
                  disabled={page >= pageCount || loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t('common.next')}
                </button>
              </div>
            </div>
          </div>
      </LoadingCrossfade>

      <MovementDetailDrawer
        open={Boolean(selected)}
        row={selected}
        balanceAfterAvailable={balanceAfterAvailable}
        onOpenChange={(open) => {
          if (!open) setSelected(null)
        }}
      />
    </div>
  )
}

function MovementDetailDrawer({
  open,
  row,
  balanceAfterAvailable,
  onOpenChange,
}: {
  open: boolean
  row: TenantMovementRow | null
  balanceAfterAvailable: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useI18n()
  if (!row) return null
  const kind = (row.displayKind ?? 'OTHER') as MovementDisplayKind
  const meta = KIND_ICON[kind] ?? KIND_ICON.OTHER
  const Icon = meta.Icon
  const reason = localizeStoredReason(row, t)
  const before =
    balanceAfterAvailable && row.balanceAfter != null && row.scopeQty != null
      ? row.balanceAfter - row.scopeQty
      : null

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-md">
        <div className="border-b border-surface-border px-4 py-3">
          <h2 className="text-body-lg font-semibold">{t('products.movements.drawer.title')}</h2>
          <p className="mt-0.5 text-body-sm text-muted-foreground">
            {formatAppDateMedium(row.createdAt)} · {formatAppTime(row.createdAt)}
          </p>
        </div>
        <div className="space-y-4 px-4 py-4">
          <div className="flex items-start gap-3">
            {row.imageUrl ? (
              <img src={row.imageUrl} alt="" className="size-12 rounded-lg object-cover" />
            ) : (
              <span className="flex size-12 items-center justify-center rounded-lg bg-neutral-100 dark:bg-white/10">
                <Package className="size-5 text-neutral-400" />
              </span>
            )}
            <div className="min-w-0">
              <p className="font-medium">{variantDisplayName(row)}</p>
              {productGreyLine(row) ? (
                <p className="text-body-sm text-muted-foreground">{productGreyLine(row)}</p>
              ) : null}
            </div>
          </div>

          <div
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-body-sm font-medium',
              meta.className,
            )}
          >
            <Icon className="size-3.5" />
            {movementDisplayKindLabel(t, kind)}
          </div>

          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-body-sm">
            <dt className="text-muted-foreground">{t('products.movements.col.fromTo')}</dt>
            <dd>{fromToLabel(row, t)}</dd>
            <dt className="text-muted-foreground">{t('products.movements.drawer.scopeQty')}</dt>
            <dd className="tabular-nums font-medium">{signedLabel(row.scopeQty ?? row.qty)}</dd>
            {balanceAfterAvailable ? (
              <>
                <dt className="text-muted-foreground">{t('products.movements.drawer.before')}</dt>
                <dd className="tabular-nums">{before ?? '—'}</dd>
                <dt className="text-muted-foreground">{t('products.movements.drawer.after')}</dt>
                <dd className="tabular-nums">{row.balanceAfter ?? '—'}</dd>
              </>
            ) : null}
            <dt className="text-muted-foreground">{t('products.movements.drawer.rawType')}</dt>
            <dd>{movementTypeLabel(t, row.type)}</dd>
            <dt className="text-muted-foreground">{t('products.movements.drawer.user')}</dt>
            <dd>{row.actorName ?? '—'}</dd>
            <dt className="text-muted-foreground">{t('products.movements.drawer.device')}</dt>
            <dd>{t('products.movements.drawer.deviceUnknown')}</dd>
          </dl>

          {reason ? (
            <div>
              <p className="mb-1 text-body-xs font-medium uppercase tracking-wide text-muted-foreground">
                {t('products.movements.col.reason')}
              </p>
              <p className="text-body-sm text-foreground">{reason}</p>
            </div>
          ) : null}

          <div>
            <p className="mb-1 text-body-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t('products.movements.drawer.linked')}
            </p>
            <div className="flex flex-wrap gap-2">
              {row.orderId ? (
                <Link
                  to={`/app/orders?order=${row.orderId}`}
                  className="rounded-md bg-neutral-100 px-2 py-1 text-body-sm font-medium hover:underline dark:bg-white/10"
                >
                  {formatOrderRef(row.orderRef, row.orderId)}
                </Link>
              ) : null}
              {row.handoutId ? (
                <Link
                  to={`/app/wms/dotations/${row.handoutId}`}
                  className="rounded-md bg-neutral-100 px-2 py-1 text-body-sm font-medium hover:underline dark:bg-white/10"
                >
                  {handoutChipLabel(row, t)}
                </Link>
              ) : null}
              {!row.orderId && !row.handoutId ? (
                <span className="text-body-sm text-muted-foreground">—</span>
              ) : null}
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
