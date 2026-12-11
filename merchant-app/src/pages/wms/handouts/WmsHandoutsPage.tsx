import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, ClipboardList, Plus } from 'lucide-react'
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  FilterSelect,
  FilterSelectItem,
  PageHeader,
  RollingNumber,
  SkeletonBar,
  SkeletonTable,
  Spinner,
  TweenNumber,
  skeletonRootClass,
} from '@afterlead/ui'

import { DatePicker } from '@/components/ui/date-picker'

import { useAuth } from '@/auth/auth-context'
import { WmsHandoutsSkeleton } from '@/components/skeletons/page-skeletons'
import { formatAppDateTime } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import { tunisToday } from '@/lib/tunis-day'
import { useOrdersSse } from '@/lib/orders-queries'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { cn } from '@/lib/utils'
import {
  fetchHandouts,
  fetchOverdueHandouts,
  type HandoutDetail,
  type HandoutListItem,
  type OverdueHandout,
  type PrepackWaiting,
} from '@/lib/wms-handout-api'

import { GapCell, HandoutDrawer } from './HandoutDrawer'
import { HandoutOpenDialog, type HandoutSeedLine } from './HandoutOpenDialog'
import { usePrefetchHandout, usePrepackWaiting } from './handout-queries'
import { ToPackPanel } from './ToPackPanel'
import { HandoutFinishDialog, type FinishDraftSnapshot } from './HandoutFinishDialog'
import { printHandoutSlip } from './handout-print'
import { timedPrepFetch } from './prep-timing'

const FILTER_CLASS = 'h-9 min-w-[9rem] rounded-lg border border-surface-border bg-surface-2 px-2 text-sm'

type Dialogs =
  | { kind: 'open'; seed?: HandoutSeedLine[] }
  | { kind: 'topUp'; handout: HandoutDetail }
  | {
      kind: 'finish'
      handoutId: string
      seed: {
        worker: HandoutListItem['worker']
        warehouse: HandoutListItem['warehouse']
        openedAt: string
        totals: { taken: number }
      }
      initial?: HandoutDetail | null
      overdue?: boolean
      draftSeed?: FinishDraftSnapshot | null
      reopenError?: string | null
    }
  | null

function seedFromFormat(f: PrepackWaiting['formats'][number]): HandoutSeedLine | null {
  if (!f.variantId || f.unitsPerBag == null || f.bags <= 0) return null
  return {
    variantId: f.variantId,
    productId: f.productId || f.variantId,
    productTitle: f.productTitle || f.productName,
    variantTitle: f.variantTitle ?? null,
    sku: f.sku ?? null,
    imageUrl: f.imageUrl ?? null,
    counts: { [f.unitsPerBag]: f.bags },
    formats: [...new Set([1, f.unitsPerBag])],
  }
}

/** Entrepôt › Dotations / Préparation › Emballage (PARCEL_ONLY). No order Colisage. */
export function WmsHandoutsPage({ embedded = false }: { embedded?: boolean }) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t, locale } = useI18n()
  const [params, setParams] = useSearchParams()
  const { warehouseId, warehouses, loading: whLoading, select } = useWmsWarehouse()
  const [dialog, setDialog] = useState<Dialogs>(null)
  const [closedOpen, setClosedOpen] = useState(false)
  const [pendingFinish, setPendingFinish] = useState<{ id: string; mode: 'close' | 'save' } | null>(null)
  const packersRef = useRef<HTMLElement | null>(null)
  const prefetchHandout = usePrefetchHandout()
  useOrdersSse(token, scope, { softKeys: ['wmsTeam'], pollMs: 120_000 })

  const legacyTab = params.get('tab')
  if (!embedded && legacyTab === 'parcels') {
    return <Navigate to="/app/wms/preparation?tab=colis-prets" replace />
  }
  if (!embedded && legacyTab === 'templates') {
    return <Navigate to="/app/wms/preparation?tab=colis-prets" replace />
  }

  const openId = params.get('h')
  const date = params.get('date') ?? ''
  const set = (patch: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(patch)) {
          if (v) next.set(k, v)
          else next.delete(k)
        }
        return next
      },
      { replace: true },
    )

  const listQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'list', { warehouseId, date }) : ['orders', 'handouts', 'list', 'off'],
    queryFn: () => timedPrepFetch('list', () => fetchHandouts(token!, { warehouseId, date: date || undefined })),
    enabled: Boolean(token && scope && !whLoading),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  })

  const waitingQ = usePrepackWaiting(warehouseId, Boolean(embedded && !whLoading))

  const overdueQ = useQuery({
    queryKey: scope
      ? queryKeys.orders.wmsHandouts(scope, 'overdue', warehouseId ?? 'all')
      : ['orders', 'handouts', 'overdue', 'off'],
    queryFn: () => timedPrepFetch('overdue', () => fetchOverdueHandouts(token!, warehouseId)),
    enabled: Boolean(token && scope && !whLoading && embedded),
    staleTime: 60_000,
  })

  function refreshed(h: HandoutDetail) {
    if (!scope) return
    qc.setQueryData(queryKeys.orders.wmsHandouts(scope, 'detail', h.id), h)
    void qc.invalidateQueries({
      queryKey: [...queryKeys.orders.all(scope), 'wmsTeam'],
      predicate: (q) => !(q.queryKey.includes('detail') && q.queryKey.includes(h.id)),
    })
  }

  const items = listQ.data?.items ?? []
  const openItems = useMemo(() => items.filter((h) => h.status === 'OPEN'), [items])
  const closedItems = useMemo(() => items.filter((h) => h.status === 'CLOSED'), [items])
  const overdueById = useMemo(() => {
    const map = new Map<string, OverdueHandout>()
    for (const h of overdueQ.data?.items ?? []) map.set(h.handoutId, h)
    return map
  }, [overdueQ.data])
  const overdueCount = overdueQ.data?.items.length ?? 0

  const formats = waitingQ.data?.formats ?? []
  const kpi = useMemo(() => {
    const bags = formats.reduce((n, f) => n + f.bags, 0)
    const orderIds = new Set<string>()
    for (const f of formats) for (const o of f.orderRefs ?? []) orderIds.add(o.id)
    if (!orderIds.size && waitingQ.data?.orders) {
      for (const o of waitingQ.data.orders) orderIds.add(o.id)
    }
    const held = openItems.reduce((n, h) => n + h.totals.held, 0)
    const packersHolding = openItems.filter((h) => h.totals.held > 0).length
    const packed = items.reduce((n, h) => n + h.totals.prepacked, 0)
    const returned = items.reduce((n, h) => n + h.totals.returnedGood, 0)
    const gap = held + closedItems.reduce((n, h) => n + h.totals.lost, 0)
    return { bags, orders: orderIds.size, held, packersHolding, packed, returned, gap }
  }, [formats, items, openItems, closedItems, waitingQ.data])

  const listPending = Boolean(!listQ.data && listQ.isPending)
  const pageDate = date || listQ.data?.date || tunisToday()

  useEffect(() => {
    if (!embedded) return
    const t0 = performance.now()
    return () => {
      // eslint-disable-next-line no-console
      console.info(`[prep.emballage] mount=${Math.round(performance.now() - t0)}ms`)
    }
  }, [embedded])

  if (whLoading && warehouses.length === 0) {
    return <WmsHandoutsSkeleton embedded={embedded} />
  }

  return (
    <section
      className={
        embedded
          ? 'flex min-h-0 flex-1 flex-col gap-3 overflow-auto'
          : 'flex min-h-0 flex-col gap-3 overflow-auto bg-surface-1 p-3 sm:p-4'
      }
    >
      {embedded && overdueCount > 0 ? (
        <div
          role="status"
          data-testid="overdue-handouts-slim"
          className="flex items-center gap-2 rounded-lg border border-amber-200/80 bg-amber-50 px-3 py-1.5 text-body-sm text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <span className="font-medium">
            {overdueCount === 1
              ? t('wmsHandout.overdue.slim.one')
              : t('wmsHandout.overdue.slim', { n: overdueCount })}
          </span>
          <button
            type="button"
            className="ms-auto font-medium underline-offset-2 hover:underline"
            onClick={() => packersRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            {t('wmsHandout.overdue.see')}
          </button>
        </div>
      ) : null}

      {!embedded ? (
        <PageHeader
          title={t('wmsHandout.title')}
          help={t('wmsHandout.subtitle')}
          className="mb-0"
          primaryAction={
            <Button size="sm" onClick={() => setDialog({ kind: 'open' })} disabled={!warehouseId}>
              <Plus className="size-4" />
              {t('wmsHandout.new')}
            </Button>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-medium text-foreground">{t('wmsHandout.prep.title')}</h2>
          <div className="ms-auto flex flex-wrap items-center gap-2">
            {warehouses.length > 1 ? (
              <FilterSelect
                className={FILTER_CLASS}
                value={warehouseId ?? ''}
                aria-label={t('wmsHandout.open.warehouse')}
                onValueChange={(v) => v && select(v)}
              >
                {warehouses.map((w) => (
                  <FilterSelectItem key={w.id} value={w.id}>
                    {w.name}
                  </FilterSelectItem>
                ))}
              </FilterSelect>
            ) : null}
            <DatePicker
              className="h-9 w-auto text-sm"
              value={pageDate}
              onChange={(next) => set({ date: next || null })}
            />
            <Button size="sm" onClick={() => setDialog({ kind: 'open' })} disabled={!warehouseId}>
              <Plus className="size-4" />
              {t('wmsHandout.new')}
            </Button>
          </div>
        </div>
      )}

      {embedded ? (
        <KpiStrip
          loading={Boolean(
            (waitingQ.isPending && !waitingQ.data && listQ.isPending && !listQ.data),
          )}
          tiles={[
            {
              key: 'toPack',
              label: t('wmsHandout.kpi.toPack'),
              value: kpi.bags,
              hint: t('wmsHandout.kpi.toPackOrders', { n: kpi.orders }),
              muted: kpi.bags === 0,
            },
            {
              key: 'held',
              label: t('wmsHandout.kpi.withPackers'),
              value: kpi.held,
              unit: t('wmsHandout.open.unitsShort'),
              hint:
                kpi.packersHolding === 1
                  ? t('wmsHandout.kpi.packersCount.one', { n: kpi.packersHolding })
                  : t('wmsHandout.kpi.packersCount', { n: kpi.packersHolding }),
              muted: kpi.held === 0,
            },
            {
              key: 'packed',
              label: t('wmsHandout.kpi.packed'),
              value: kpi.packed,
              muted: kpi.packed === 0,
            },
            {
              key: 'returned',
              label: t('wmsHandout.kpi.returned'),
              value: kpi.returned,
              muted: kpi.returned === 0,
            },
            {
              key: 'gap',
              label: t('wmsHandout.kpi.gap'),
              value: kpi.gap,
              unit: kpi.gap > 0 ? t('wmsHandout.open.unitsShort') : undefined,
              muted: kpi.gap === 0,
              warn: kpi.gap > 0 && overdueCount > 0,
            },
          ]}
        />
      ) : null}

      {embedded ? (
        <ToPackPanel
          warehouseId={warehouseId}
          onAssign={(f) => {
            const seed = seedFromFormat(f)
            setDialog({ kind: 'open', seed: seed ? [seed] : undefined })
          }}
        />
      ) : null}

      {!embedded ? (
        <div className="flex flex-wrap items-center gap-2">
          {warehouses.length > 1 ? (
            <FilterSelect
              className={FILTER_CLASS}
              value={warehouseId ?? ''}
              aria-label={t('wmsHandout.open.warehouse')}
              onValueChange={(v) => v && select(v)}
            >
              {warehouses.map((w) => (
                <FilterSelectItem key={w.id} value={w.id}>
                  {w.name}
                </FilterSelectItem>
              ))}
            </FilterSelect>
          ) : null}
          <DatePicker
            className="h-9 w-auto text-sm"
            value={pageDate}
            onChange={(next) => set({ date: next || null })}
          />
        </div>
      ) : null}

      {listPending ? (
        <div className={cn(skeletonRootClass, 'rounded-xl border border-surface-border bg-surface-2 p-1 shadow-card')} aria-busy="true">
          <SkeletonTable
            columnWidths={['1.6fr', '1.4fr', '64px', '1.2fr', '72px', '72px', '72px', '120px']}
            cellKinds={['medium', 'short', 'short', 'short', 'short', 'short', 'short', 'short']}
          />
        </div>
      ) : listQ.isError && !listQ.data ? (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200"
        >
          {t('wmsHandout.error')}
          <Button size="sm" variant="secondary" onClick={() => void listQ.refetch()}>
            {t('wmsHandout.retry')}
          </Button>
        </div>
      ) : items.length === 0 && !embedded ? (
        <EmptyState
          icon={ClipboardList}
          title={t('wmsHandout.empty.title')}
          description={t('wmsHandout.empty.body')}
          action={
            <Button size="sm" onClick={() => setDialog({ kind: 'open' })} disabled={!warehouseId}>
              <Plus className="size-4" />
              {t('wmsHandout.new')}
            </Button>
          }
        />
      ) : (
        <section ref={packersRef} className="overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card">
          <header className="border-b border-surface-border px-3 py-2">
            <h3 className="text-body-md font-medium text-foreground">{t('wmsHandout.packerStats.title')}</h3>
          </header>
          {openItems.length === 0 && closedItems.length === 0 ? (
            <p className="px-3 py-4 text-body-md text-muted-foreground">{t('wmsHandout.empty.body')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-sm">
                <thead className="text-xs uppercase tracking-[0.04em] text-neutral-500">
                  <tr>
                    <th className="px-3 py-2 text-start font-medium">{t('wmsHandout.col.worker')}</th>
                    <th className="px-3 py-2 text-start font-medium">{t('wmsHandout.col.opened')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('wmsHandout.col.taken')}</th>
                    <th className="px-3 py-2 text-start font-medium">{t('wmsHandout.col.packed')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('wmsHandout.col.returned')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('wmsHandout.col.damaged')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('wmsHandout.col.gap')}</th>
                    <th className="px-3 py-2 text-end font-medium" />
                  </tr>
                </thead>
                <tbody>
                  <AnimatePresence initial={false}>
                    {openItems.map((h) => (
                      <HandoutRow
                        key={h.id}
                        h={h}
                        overdue={overdueById.get(h.id)}
                        pendingMode={pendingFinish?.id === h.id ? pendingFinish.mode : null}
                        onOpen={(id) => set({ h: id })}
                        onPrefetch={() => prefetchHandout(h.id)}
                        onRetour={() =>
                          setDialog({
                            kind: 'finish',
                            handoutId: h.id,
                            seed: {
                              worker: h.worker,
                              warehouse: h.warehouse,
                              openedAt: h.openedAt,
                              totals: { taken: h.totals.taken },
                            },
                            overdue: Boolean(overdueById.get(h.id)),
                          })
                        }
                      />
                    ))}
                  </AnimatePresence>
                </tbody>
              </table>
            </div>
          )}

          {closedItems.length > 0 ? (
            <div className="border-t border-surface-border">
              <button
                type="button"
                className="flex w-full items-center gap-2 px-3 py-2 text-start text-body-sm font-medium text-muted-foreground hover:bg-neutral-50 dark:hover:bg-white/[0.03]"
                onClick={() => setClosedOpen((v) => !v)}
              >
                <ChevronDown className={cn('size-4 transition-transform', closedOpen && 'rotate-180')} />
                {t('wmsHandout.packers.closedGroup', { n: closedItems.length })}
              </button>
              <AnimatePresence initial={false}>
                {closedOpen ? (
                  <motion.div
                    key="closed"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[920px] text-sm">
                        <tbody>
                          {closedItems.map((h) => (
                            <HandoutRow
                              key={h.id}
                              h={h}
                              onOpen={(id) => set({ h: id })}
                            />
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
          ) : null}
        </section>
      )}

      <HandoutDrawer
        handoutId={openId}
        onClose={() => set({ h: null })}
        onTopUp={(h) => setDialog({ kind: 'topUp', handout: h })}
        onRetour={(h) =>
          setDialog({
            kind: 'finish',
            handoutId: h.id,
            seed: {
              worker: h.worker,
              warehouse: h.warehouse,
              openedAt: h.openedAt,
              totals: { taken: h.totals.taken },
            },
            initial: h,
            overdue: Boolean(overdueById.get(h.id)),
          })
        }
      />

      <HandoutOpenDialog
        open={dialog?.kind === 'open' || dialog?.kind === 'topUp'}
        onClose={() => setDialog(null)}
        warehouses={warehouses}
        defaultWarehouseId={warehouseId}
        seedLines={dialog?.kind === 'open' ? dialog.seed : undefined}
        topUp={
          dialog?.kind === 'topUp'
            ? { id: dialog.handout.id, worker: dialog.handout.worker, warehouseId: dialog.handout.warehouse.id }
            : null
        }
        openHandouts={items}
        onSeeHandout={(id) => set({ h: id })}
        onHandoutClosed={(h) => refreshed(h)}
        onDone={(h) => {
          refreshed(h)
          set({ h: h.id })
          if (!embedded) void printHandoutSlip(t, h, locale)
        }}
      />
      <HandoutFinishDialog
        open={dialog?.kind === 'finish'}
        handoutId={dialog?.kind === 'finish' ? dialog.handoutId : null}
        seed={dialog?.kind === 'finish' ? dialog.seed : null}
        initial={dialog?.kind === 'finish' ? dialog.initial ?? null : null}
        draftSeed={dialog?.kind === 'finish' ? dialog.draftSeed ?? null : null}
        reopenError={dialog?.kind === 'finish' ? dialog.reopenError ?? null : null}
        overdue={dialog?.kind === 'finish' ? Boolean(dialog.overdue) : false}
        onClose={() => setDialog(null)}
        onPending={(id, mode) => setPendingFinish({ id, mode })}
        onFail={(id, error, draft) => {
          setPendingFinish(null)
          const row = items.find((h) => h.id === id)
          if (!row) return
          setDialog({
            kind: 'finish',
            handoutId: id,
            seed: {
              worker: row.worker,
              warehouse: row.warehouse,
              openedAt: row.openedAt,
              totals: { taken: row.totals.taken },
            },
            overdue: Boolean(overdueById.get(id)),
            draftSeed: draft,
            reopenError: error,
          })
        }}
        onDone={(h) => {
          setPendingFinish(null)
          refreshed(h)
        }}
      />
    </section>
  )
}

function KpiStrip({
  loading,
  tiles,
}: {
  loading?: boolean
  tiles: Array<{
    key: string
    label: string
    value: number
    /** Shown after the rolling number (e.g. « u »). */
    unit?: string
    hint?: string
    muted?: boolean
    warn?: boolean
  }>
}) {
  return (
    <div
      className={cn(
        'grid grid-cols-2 overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card sm:grid-cols-5',
        loading && skeletonRootClass,
      )}
      aria-busy={loading || undefined}
    >
      {tiles.map((tile, i) => (
        <div
          key={tile.key}
          className={cn(
            'flex min-h-[72px] flex-col justify-center gap-0.5 px-3 py-2.5',
            i > 0 && 'border-t border-surface-border sm:border-t-0 sm:border-s',
          )}
        >
          <p className="text-kpi-label text-muted-foreground">{tile.label}</p>
          {loading ? (
            <SkeletonBar width="40%" className="h-5" />
          ) : (
            <p
              className={cn(
                'text-kpi-value nums',
                tile.warn
                  ? 'text-amber-700 dark:text-amber-300'
                  : tile.muted
                    ? 'text-muted-foreground'
                    : 'text-foreground',
              )}
            >
              <RollingNumber value={String(tile.value)} />
              {tile.unit ? <span className="ms-1 text-[0.85em] font-medium opacity-80">{tile.unit}</span> : null}
            </p>
          )}
          {tile.hint && !loading ? (
            <p className={cn('truncate text-body-xs', tile.muted ? 'text-muted-foreground/80' : 'text-muted-foreground')}>
              {tile.hint}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  )
}

function HandoutRow({
  h,
  overdue,
  pendingMode,
  onOpen,
  onRetour,
  onPrefetch,
}: {
  h: HandoutListItem
  overdue?: OverdueHandout
  pendingMode?: 'close' | 'save' | null
  onOpen: (id: string) => void
  onRetour?: () => void
  onPrefetch?: () => void
}) {
  const { t } = useI18n()
  const taken = h.totals.taken
  const packed = h.totals.prepacked
  const pct = taken > 0 ? Math.min(100, Math.round((packed / taken) * 100)) : 0
  const gap = h.status === 'OPEN' ? h.totals.held : h.totals.held + h.totals.lost
  const isOpen = h.status === 'OPEN'
  const pending = Boolean(pendingMode)

  return (
    <motion.tr
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.18 }}
      className={cn(
        'border-t border-neutral-100 dark:border-white/[0.06]',
        isOpen ? 'cursor-pointer hover:bg-neutral-50 dark:hover:bg-white/[0.03]' : 'opacity-80',
        !isOpen && gap > 0 && 'bg-red-50/60 dark:bg-red-950/20',
      )}
      onClick={() => onOpen(h.id)}
      onMouseEnter={onPrefetch}
      onFocus={onPrefetch}
    >
      <td className="px-3 py-2.5">
        <div className="flex items-center gap-2">
          <Avatar name={h.worker.name} size="sm" />
          <span className="truncate font-medium">{h.worker.name}</span>
        </div>
      </td>
      <td className="px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {isOpen ? (
            <span className="text-body-sm text-muted-foreground">
              {t('wmsHandout.packers.openedSince', { when: formatAppDateTime(h.openedAt) })}
            </span>
          ) : (
            <span className="text-body-sm text-muted-foreground">{formatAppDateTime(h.closedAt ?? h.openedAt)}</span>
          )}
          {overdue ? (
            <Badge variant="warning">
              {overdue.daysAgo > 0
                ? t('wmsHandout.packers.overdueBadge', { n: overdue.daysAgo })
                : t('wmsHandout.packers.overdueBadgeToday')}
            </Badge>
          ) : null}
        </div>
      </td>
      <td className={cn('px-3 py-2.5 text-end tabular-nums', !taken && 'text-neutral-400')}>
        <TweenNumber value={taken} />
      </td>
      <td className="px-3 py-2.5">
        <div className="min-w-[7rem]">
          <p className="mb-1 text-body-xs tabular-nums text-muted-foreground">
            {t('wmsHandout.packers.progress', { done: packed, taken })}
          </p>
          <div className="h-1.5 overflow-hidden rounded-full bg-neutral-100 dark:bg-white/10">
            <motion.div
              className="h-full origin-left rounded-full bg-neutral-900 dark:bg-neutral-100"
              initial={false}
              animate={{ scaleX: pct / 100 }}
              transition={{ duration: 0.35 }}
            />
          </div>
        </div>
      </td>
      <td className={cn('px-3 py-2.5 text-end tabular-nums', !h.totals.returnedGood && 'text-neutral-400')}>
        <TweenNumber value={h.totals.returnedGood} />
      </td>
      <td className={cn('px-3 py-2.5 text-end tabular-nums', !h.totals.returnedDamaged && 'text-neutral-400')}>
        <TweenNumber value={h.totals.returnedDamaged} />
      </td>
      <td className="px-3 py-2.5 text-end">
        <GapCell n={gap} open={isOpen} name={h.worker.name} />
      </td>
      <td className="px-3 py-2.5 text-end" onClick={(e) => e.stopPropagation()}>
        {pending ? (
          <span className="inline-flex items-center gap-1.5 text-body-sm text-muted-foreground">
            <Spinner className="size-3.5 text-muted-foreground" />
            {pendingMode === 'save' ? t('wmsHandout.packers.saving') : t('wmsHandout.packers.closing')}
          </span>
        ) : isOpen && onRetour ? (
          <Button type="button" size="sm" variant={overdue ? 'primary' : 'secondary'} onClick={onRetour}>
            {t('wmsHandout.packers.retour')}
          </Button>
        ) : null}
      </td>
    </motion.tr>
  )
}
