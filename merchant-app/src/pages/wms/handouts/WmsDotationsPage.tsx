import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Search } from 'lucide-react'
import {
  Avatar,
  Badge,
  Button,
  FilterSelect,
  FilterSelectItem,
  PageHeader,
  Pagination,
  SkeletonTable,
  skeletonRootClass,
} from '@afterlead/ui'

import { IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'
import { useAuth } from '@/auth/auth-context'
import { AppDateRangePicker } from '@/components/ui/app-date-range-picker'
import { useDateRangeUrl } from '@/components/charts/use-date-range-url'
import { WmsDotationsSkeleton } from '@/components/skeletons/page-skeletons'
import { formatAppDateMedium } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import { useOrdersSse } from '@/lib/orders-queries'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { cn } from '@/lib/utils'
import {
  fetchHandoutHistory,
  fetchHandouts,
  fetchHandoutWorkers,
  type HandoutDetail,
  type HandoutHistoryItem,
  type HandoutListItem,
} from '@/lib/wms-handout-api'

import { ParcelModeChip } from '@/pages/wms/ParcelModeChip'
import { GapCell, HandoutDrawer } from './HandoutDrawer'
import { HandoutFinishDialog, type FinishDraftSnapshot } from './HandoutFinishDialog'
import { HandoutOpenDialog } from './HandoutOpenDialog'
import { formatHandoutDuration, parcelsMadeText } from './handout-history'
import { printHandoutSlip } from './handout-print'
import { timedPrepFetch } from './prep-timing'

const FILTER_CLASS = 'h-9 min-w-[9rem] rounded-lg border border-surface-border bg-surface-2 px-2 text-sm'
const PAGE_SIZE = 25

type Dialogs =
  | { kind: 'open' }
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
      draftSeed?: FinishDraftSnapshot | null
      reopenError?: string | null
    }
  | null

/** Entrepôt › Dotations: live open cards + paginated history. */
export function WmsDotationsPage() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const { id: routeId } = useParams()
  const [params, setParams] = useSearchParams()
  const { warehouseId, warehouses, loading: whLoading, select } = useWmsWarehouse()
  const [range, setRange] = useDateRangeUrl('30d')
  const [dialog, setDialog] = useState<Dialogs>(null)
  useOrdersSse(token, scope, { softKeys: ['wmsTeam'], pollMs: 120_000 })

  const workerUserId = params.get('packer') ?? ''
  const status = params.get('status') ?? ''
  const q = params.get('q') ?? ''
  const page = Math.max(1, Number(params.get('page') || '1') || 1)
  const legacyId = params.get('h')
  const openId = routeId || legacyId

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

  useEffect(() => {
    if (params.get('new') !== 'orders') return
    setDialog({ kind: 'open' })
    set({ new: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open once from the shortage shortcut
  }, [params])

  const openDrawer = (id: string) => navigate(`/app/wms/dotations/${encodeURIComponent(id)}`)
  const closeDrawer = () => {
    if (legacyId) set({ h: null })
    navigate('/app/wms/dotations')
  }

  const liveQ = useQuery({
    queryKey: scope
      ? queryKeys.orders.wmsHandouts(scope, 'list', { warehouseId, open: true })
      : ['orders', 'handouts', 'live', 'off'],
    queryFn: () => timedPrepFetch('list', () => fetchHandouts(token!, { warehouseId, open: true })),
    enabled: Boolean(token && scope && !whLoading),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  })

  const historyQ = useQuery({
    queryKey: scope
      ? queryKeys.orders.wmsHandouts(scope, 'history', {
          warehouseId,
          from: range.from,
          to: range.to,
          workerUserId,
          status,
          q,
          page,
        })
      : ['orders', 'handouts', 'history', 'off'],
    queryFn: () =>
      fetchHandoutHistory(token!, {
        warehouseId,
        from: range.from,
        to: range.to,
        workerUserId: workerUserId || undefined,
        status: status || undefined,
        q: q || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
    enabled: Boolean(token && scope && !whLoading),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  })

  const workersQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsHandouts(scope, 'workers') : ['orders', 'handouts', 'workers', 'off'],
    queryFn: () => fetchHandoutWorkers(token!),
    enabled: Boolean(token && scope),
    staleTime: 60_000,
  })

  function refreshed(h: HandoutDetail) {
    if (!scope) return
    qc.setQueryData(queryKeys.orders.wmsHandouts(scope, 'detail', h.id), h)
    void qc.invalidateQueries({
      queryKey: [...queryKeys.orders.all(scope), 'wmsTeam'],
      predicate: (query) => !(query.queryKey.includes('detail') && query.queryKey.includes(h.id)),
    })
  }

  const liveItems = liveQ.data?.items ?? []
  const history = historyQ.data
  const firstPaintPending =
    (whLoading && warehouses.length === 0) || (!liveQ.data && liveQ.isPending) || (!historyQ.data && historyQ.isPending)

  const columns = useMemo((): Array<DataTableColumn<HandoutHistoryItem>> => {
    return [
      {
        id: 'code',
        header: t('wmsHandout.col.code'),
        primary: true,
        cell: (h) => <span className="font-medium tabular-nums">{t('products.movements.ref.handout', { id: h.code })}</span>,
      },
      {
        id: 'shift',
        header: t('wmsHandout.col.shift'),
        cell: (h) => (
          <span className="text-body-sm text-muted-foreground">
            {formatAppDateMedium(h.shiftDate)} · {t(`wmsHandout.shift.${h.shift}`)}
          </span>
        ),
      },
      {
        id: 'worker',
        header: t('wmsHandout.col.worker'),
        cell: (h) => (
          <div className="flex items-center gap-2">
            <Avatar name={h.worker.name} size="sm" />
            <span className="truncate">{h.worker.name}</span>
          </div>
        ),
      },
      {
        id: 'handed',
        header: t('wmsHandout.col.handed'),
        align: 'end',
        cell: (h) => <span className="tabular-nums">{t('wmsHandout.history.units', { n: h.taken })}</span>,
      },
      {
        id: 'parcels',
        header: t('wmsHandout.col.parcelsMade'),
        cell: (h) => (
          <span className="max-w-56 truncate text-body-sm" title={parcelsMadeText(h, t)}>
            {parcelsMadeText(h, t)}
          </span>
        ),
      },
      {
        id: 'returned',
        header: t('wmsHandout.col.returnedGood'),
        align: 'end',
        cell: (h) => <span className="tabular-nums">{h.returnedGood}</span>,
      },
      {
        id: 'damaged',
        header: t('wmsHandout.col.returnedDamaged'),
        align: 'end',
        cell: (h) => <span className="tabular-nums">{h.damaged}</span>,
      },
      {
        id: 'gap',
        header: t('wmsHandout.col.gap'),
        align: 'end',
        cell: (h) => (
          <span title={h.gap !== 0 ? h.gapReason ?? undefined : undefined}>
            <GapCell n={h.gap} open={h.status === 'OPEN'} name={h.worker.name} />
            {h.status === 'CLOSED' && h.gap !== 0 && h.gapReason ? (
              <span className="ms-1 max-w-28 truncate text-body-xs text-red-600 dark:text-red-400">{h.gapReason}</span>
            ) : null}
          </span>
        ),
      },
      {
        id: 'duration',
        header: t('wmsHandout.col.duration'),
        cell: (h) => <span className="tabular-nums text-body-sm">{formatHandoutDuration(h.durationMs, t)}</span>,
      },
      {
        id: 'openedBy',
        header: t('wmsHandout.col.openedBy'),
        cell: (h) => <span className="truncate text-body-sm">{h.openedBy ?? '—'}</span>,
      },
      {
        id: 'status',
        header: t('wmsHandout.col.status'),
        cell: (h) => (
          <Badge variant={h.status === 'OPEN' ? 'info' : h.gap !== 0 ? 'critical' : 'success'}>
            {h.status === 'CLOSED' && h.gap !== 0
              ? t('wmsHandout.history.status.gap')
              : t(`wmsHandout.status.${h.status}`)}
          </Badge>
        ),
      },
    ]
  }, [t])

  if (firstPaintPending) return <WmsDotationsSkeleton />

  const pageCount = Math.max(1, Math.ceil((history?.total ?? 0) / PAGE_SIZE))
  const fromIdx = history && history.total > 0 ? (page - 1) * PAGE_SIZE + 1 : 0
  const toIdx = history ? Math.min(page * PAGE_SIZE, history.total) : 0

  return (
    <section className="flex min-h-0 flex-col gap-3 overflow-auto bg-surface-1 p-3 sm:p-4">
      <PageHeader
        title={t('wmsHandout.title')}
        help={t('wmsHandout.subtitle')}
        meta={<ParcelModeChip />}
        className="mb-0"
        primaryAction={
          <Button size="sm" onClick={() => setDialog({ kind: 'open' })} disabled={!warehouseId}>
            <Plus className="size-4" />
            {t('wmsHandout.new')}
          </Button>
        }
      />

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

      <section className="overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card">
        <header className="border-b border-surface-border px-3 py-2">
          <h3 className="text-body-md font-medium text-foreground">{t('wmsHandout.live.title')}</h3>
        </header>
        {liveItems.length === 0 ? (
          <p className="px-3 py-3 text-body-sm text-muted-foreground">{t('wmsHandout.live.empty')}</p>
        ) : (
          <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3">
            {liveItems.map((h) => (
              <button
                key={h.id}
                type="button"
                className="rounded-xl border border-surface-border bg-surface-1 px-3 py-2.5 text-start hover:bg-neutral-50 dark:hover:bg-white/[0.03]"
                onClick={() => openDrawer(h.id)}
              >
                <div className="flex items-center gap-2">
                  <Avatar name={h.worker.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{h.worker.name}</p>
                    <p className="truncate text-body-xs text-muted-foreground">
                      {t('products.movements.ref.handout', { id: h.code ?? h.id.slice(-4).toUpperCase() })}
                    </p>
                  </div>
                  <Badge variant="info">{t('wmsHandout.status.OPEN')}</Badge>
                </div>
                <p className="mt-2 text-body-sm tabular-nums text-muted-foreground">
                  {t('wmsHandout.packers.progress', { done: h.totals.prepacked, taken: h.totals.taken })}
                </p>
                <div className="mt-2 flex justify-end" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setDialog({
                        kind: 'finish',
                        handoutId: h.id,
                        seed: {
                          worker: h.worker,
                          warehouse: h.warehouse,
                          openedAt: h.openedAt,
                          totals: { taken: h.totals.taken },
                        },
                      })
                    }
                  >
                    {t('wmsHandout.packers.retour')}
                  </Button>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {(history?.packerStats.length ?? 0) > 0 ? (
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4" data-testid="handout-packer-stats">
          {history!.packerStats.map((s) => (
            <div key={s.workerUserId} className="rounded-xl border border-surface-border bg-surface-2 px-3 py-2.5 shadow-card">
              <p className="truncate font-medium">{s.name}</p>
              <p className="mt-1 text-body-sm text-muted-foreground">
                {t('wmsHandout.stats.parcels')} · {s.parcels}
              </p>
              <p className="text-body-sm text-muted-foreground">
                {t('wmsHandout.stats.gapRate')} · {s.gapRate}%
              </p>
              <p className="text-body-sm text-muted-foreground">
                {t('wmsHandout.stats.damaged')} · {s.damaged}
              </p>
            </div>
          ))}
        </div>
      ) : null}

      <section className="overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card">
        <header className="flex flex-wrap items-center gap-2 border-b border-surface-border px-3 py-2">
          <h3 className="text-body-md font-medium text-foreground">{t('wmsHandout.history.title')}</h3>
          <div className="ms-auto flex flex-wrap items-center gap-2">
            <AppDateRangePicker value={range} onChange={setRange} align="end" />
            <FilterSelect
              className={FILTER_CLASS}
              value={workerUserId || 'all'}
              aria-label={t('wmsHandout.col.worker')}
              onValueChange={(v) => set({ packer: !v || v === 'all' ? null : v, page: null })}
            >
              <FilterSelectItem value="all">{t('wmsHandout.history.packerAll')}</FilterSelectItem>
              {(workersQ.data ?? []).map((w) => (
                <FilterSelectItem key={w.userId} value={w.userId}>
                  {w.name}
                </FilterSelectItem>
              ))}
            </FilterSelect>
            <FilterSelect
              className={FILTER_CLASS}
              value={status || 'all'}
              aria-label={t('wmsHandout.col.status')}
              onValueChange={(v) => set({ status: !v || v === 'all' ? null : v, page: null })}
            >
              <FilterSelectItem value="all">{t('wmsHandout.history.statusAll')}</FilterSelectItem>
              <FilterSelectItem value="OPEN">{t('wmsHandout.status.OPEN')}</FilterSelectItem>
              <FilterSelectItem value="CLOSED">{t('wmsHandout.status.CLOSED')}</FilterSelectItem>
              <FilterSelectItem value="GAP">{t('wmsHandout.history.status.gap')}</FilterSelectItem>
            </FilterSelect>
            <label className="relative">
              <Search className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                className={cn(FILTER_CLASS, 'ps-7')}
                value={q}
                placeholder={t('wmsHandout.history.search')}
                aria-label={t('wmsHandout.history.search')}
                onChange={(e) => set({ q: e.target.value || null, page: null })}
              />
            </label>
          </div>
        </header>

        {historyQ.isError && !history ? (
          <div
            role="alert"
            className="flex items-center gap-3 px-3 py-2 text-sm text-red-900 dark:text-red-200"
          >
            {t('wmsHandout.error')}
            <Button size="sm" variant="secondary" onClick={() => void historyQ.refetch()}>
              {t('wmsHandout.retry')}
            </Button>
          </div>
        ) : historyQ.isPending && !history ? (
          <div className={cn(skeletonRootClass, 'p-1')} aria-busy="true">
            <SkeletonTable
              columnWidths={['88px', '1.2fr', '1.2fr', '72px', '1.4fr', '64px', '64px', '88px', '80px', '1fr', '88px']}
              cellKinds={['short', 'medium', 'medium', 'short', 'medium', 'short', 'short', 'short', 'short', 'short', 'short']}
            />
          </div>
        ) : (history?.total ?? 0) === 0 ? (
          <p className="px-3 py-3 text-body-sm text-muted-foreground" data-testid="handout-history-empty">
            {t('wmsHandout.history.empty')}
          </p>
        ) : (
          <>
            <DataTable
              rows={history?.items ?? []}
              columns={columns}
              rowKey={(h) => h.id}
              pageSize={PAGE_SIZE}
              className="rounded-none border-0 shadow-none"
              onRowClick={(h) => openDrawer(h.id)}
              aria-label={t('wmsHandout.history.title')}
            />
            {history ? (
              <div className="flex flex-wrap items-center gap-3 border-t border-surface-border px-3 py-2 text-body-sm">
                <span className="font-medium">{t('wmsHandout.history.total')}</span>
                <span className="tabular-nums">{t('wmsHandout.history.units', { n: history.totals.taken })}</span>
                <span className="tabular-nums">
                  {t('wmsHandout.col.parcelsMade')} {history.totals.parcels}
                </span>
                <span className="tabular-nums">
                  {t('wmsHandout.col.returnedGood')} {history.totals.returnedGood}
                </span>
                <span className="tabular-nums">
                  {t('wmsHandout.col.returnedDamaged')} {history.totals.damaged}
                </span>
                <span className={cn('tabular-nums', history.totals.gap !== 0 && 'font-semibold text-red-600 dark:text-red-400')}>
                  {t('wmsHandout.col.gap')} {history.totals.gap}
                </span>
              </div>
            ) : null}
            {history && history.total > PAGE_SIZE ? (
              <div className="border-t border-surface-border px-3 py-2">
                <Pagination
                  label={t('dataTable.pagination', { from: fromIdx, to: toIdx, total: history.total })}
                  prevLabel={t('common.previous')}
                  nextLabel={t('common.next')}
                  prevDisabled={page <= 1}
                  nextDisabled={page >= pageCount}
                  onPrev={() => set({ page: String(page - 1) })}
                  onNext={() => set({ page: String(page + 1) })}
                  page={page - 1}
                  pageCount={pageCount}
                  onPageChange={(p) => set({ page: String(p + 1) })}
                />
              </div>
            ) : null}
          </>
        )}
      </section>

      <HandoutDrawer
        handoutId={openId}
        onClose={closeDrawer}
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
          })
        }
      />

      <HandoutOpenDialog
        open={dialog?.kind === 'open' || dialog?.kind === 'topUp'}
        onClose={() => setDialog(null)}
        warehouses={warehouses}
        defaultWarehouseId={warehouseId}
        topUp={
          dialog?.kind === 'topUp'
            ? { id: dialog.handout.id, worker: dialog.handout.worker, warehouseId: dialog.handout.warehouse.id }
            : null
        }
        openHandouts={liveItems}
        onSeeHandout={openDrawer}
        onHandoutClosed={(h) => refreshed(h)}
        onDone={(h) => {
          refreshed(h)
          openDrawer(h.id)
          void printHandoutSlip(t, h, locale)
        }}
      />
      <HandoutFinishDialog
        open={dialog?.kind === 'finish'}
        handoutId={dialog?.kind === 'finish' ? dialog.handoutId : null}
        seed={dialog?.kind === 'finish' ? dialog.seed : null}
        initial={dialog?.kind === 'finish' ? dialog.initial ?? null : null}
        draftSeed={dialog?.kind === 'finish' ? dialog.draftSeed ?? null : null}
        reopenError={dialog?.kind === 'finish' ? dialog.reopenError ?? null : null}
        onClose={() => setDialog(null)}
        onDone={(h) => refreshed(h)}
      />
    </section>
  )
}
