import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Download, Printer, UsersRound } from 'lucide-react'
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  FilterSelect,
  FilterSelectItem,
  HelpTooltip,
  Input,
  KpiCard,
  PageHeader,
  toast,
} from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { WmsTeamSkeleton } from '@/components/skeletons/page-skeletons'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatAppTime } from '@/lib/date-format'
import { formatOrderRef } from '@/lib/format-order-ref'
import { useI18n } from '@/lib/i18n'
import { useOrdersSse } from '@/lib/orders-queries'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { cn } from '@/lib/utils'
import {
  fetchWmsTeamBoard,
  type WmsTeamFilters,
  type WmsTeamPeriod,
  type WmsTeamShift,
} from '@/lib/wms-team-api'
import {
  downloadTeamCsv,
  downloadTeamXlsx,
  formatDuration,
  teamSummaryHtml,
  workersTable,
} from '@/lib/wms-team-export'
import { printHtmlDocument } from '@/print/run-print'

import { WmsTeamHandout } from './WmsTeamHandout'
import { WmsTeamWorkerDrawer } from './WmsTeamWorkerDrawer'
import { WmsTeamWorkersTable } from './WmsTeamWorkersTable'

const PERIODS: WmsTeamPeriod[] = ['today', 'yesterday', '7d', 'custom']
const SHIFTS: WmsTeamShift[] = ['all', 'morning', 'afternoon']
const FILTER_CLASS = 'h-9 min-w-[9rem] rounded-lg border border-surface-border bg-surface-2 px-2 text-body-md'

function isPeriod(v: string | null): v is WmsTeamPeriod {
  return PERIODS.includes(v as WmsTeamPeriod)
}

function isShift(v: string | null): v is WmsTeamShift {
  return SHIFTS.includes(v as WmsTeamShift)
}

export function useWmsTeamFilters() {
  const [params, setParams] = useSearchParams()
  const period = isPeriod(params.get('p')) ? (params.get('p') as WmsTeamPeriod) : 'today'
  const shift = isShift(params.get('shift')) ? (params.get('shift') as WmsTeamShift) : 'all'
  const filters = useMemo<WmsTeamFilters>(
    () => ({
      period,
      from: params.get('from') ?? undefined,
      to: params.get('to') ?? undefined,
      shift,
      warehouseId: params.get('wh') || undefined,
      userId: params.get('user') || undefined,
    }),
    [params, period, shift],
  )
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
  const ready = period !== 'custom' || Boolean(filters.from && filters.to && filters.from <= filters.to)
  return { filters, set, ready, tab: params.get('tab') === 'handout' ? 'handout' : 'team' }
}

export function WmsTeamPage() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t, locale } = useI18n()
  const { warehouses } = useWmsWarehouse()
  const { filters, set, ready, tab } = useWmsTeamFilters()
  const [workerId, setWorkerId] = useState<string | null>(null)
  useOrdersSse(token, scope)

  const boardQ = useQuery({
    queryKey: scope ? queryKeys.orders.wmsTeam(scope, 'board', filters) : ['orders', 'wmsTeam', 'disabled'],
    queryFn: () => fetchWmsTeamBoard(token!, filters),
    enabled: Boolean(token && scope && ready),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
  const board = boardQ.data
  const settings = board?.settings

  const workerOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const s of board?.staff ?? []) map.set(s.userId, s.name)
    for (const w of board?.workers ?? []) map.set(w.userId, w.name)
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [board])

  const fileBase = `equipe-entrepot-${board?.range.from ?? ''}${board && board.range.to !== board.range.from ? `_${board.range.to}` : ''}`

  async function printSummary() {
    if (!board) return
    const res = await printHtmlDocument(teamSummaryHtml(t, board, locale), { toastMessage: null })
    if (!res.printed && !res.openedPreview && res.error) toast.error(t('wmsTeam.print.failed'))
  }

  if (!board && boardQ.isLoading) return <WmsTeamSkeleton />

  const s = board?.summary
  const shiftLabel = (k: WmsTeamShift) =>
    k === 'all'
      ? t('wmsTeam.shift.all')
      : t(`wmsTeam.shift.${k}`, { start: settings?.shifts[k].start ?? '', end: settings?.shifts[k].end ?? '' })

  return (
    <section className="flex min-h-0 flex-col gap-3 overflow-auto bg-surface-1 p-3 sm:p-4">
      <PageHeader
        title={t('wmsTeam.title')}
        help={t('wmsTeam.subtitle')}
        className="mb-0"
        secondaryActions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary" size="sm" disabled={!board}>
                  <Download className="size-4" />
                  {t('wmsTeam.export')}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onSelect={() => board && downloadTeamCsv(`${fileBase}.csv`, workersTable(t, board.workers))}
                >
                  {t('wmsTeam.export.csv')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() =>
                    board &&
                    void downloadTeamXlsx(`${fileBase}.xlsx`, [
                      { name: t('wmsTeam.tab.team'), table: workersTable(t, board.workers) },
                    ])
                  }
                >
                  {t('wmsTeam.export.xlsx')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="secondary" size="sm" disabled={!board} onClick={() => void printSummary()}>
              <Printer className="size-4" />
              <span className="hidden sm:inline">{t('wmsTeam.print.summary')}</span>
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect
          className={FILTER_CLASS}
          value={filters.period}
          aria-label={t('wmsTeam.filter.period')}
          onValueChange={(v) => set({ p: v === 'today' ? null : v })}
        >
          {PERIODS.map((p) => (
            <FilterSelectItem key={p} value={p}>
              {t(`wmsTeam.period.${p}`)}
            </FilterSelectItem>
          ))}
        </FilterSelect>
        {filters.period === 'custom' ? (
          <>
            <Input
              type="date"
              className="h-9 w-auto text-label"
              aria-label={t('wmsTeam.filter.from')}
              value={filters.from ?? ''}
              onChange={(e) => set({ from: e.target.value || null })}
            />
            <Input
              type="date"
              className="h-9 w-auto text-label"
              aria-label={t('wmsTeam.filter.to')}
              value={filters.to ?? ''}
              min={filters.from}
              onChange={(e) => set({ to: e.target.value || null })}
            />
          </>
        ) : null}
        {warehouses.length > 1 ? (
          <FilterSelect
            className={FILTER_CLASS}
            value={filters.warehouseId ?? ''}
            aria-label={t('wmsTeam.filter.warehouse')}
            onValueChange={(v) => set({ wh: v || null })}
          >
            <FilterSelectItem value="">{t('wmsTeam.filter.allWarehouses')}</FilterSelectItem>
            {warehouses.map((w) => (
              <FilterSelectItem key={w.id} value={w.id}>
                {w.name}
              </FilterSelectItem>
            ))}
          </FilterSelect>
        ) : null}
        <FilterSelect
          className={FILTER_CLASS}
          value={filters.shift}
          aria-label={t('wmsTeam.filter.shift')}
          onValueChange={(v) => set({ shift: v === 'all' ? null : v })}
        >
          {SHIFTS.map((k) => (
            <FilterSelectItem key={k} value={k}>
              {shiftLabel(k)}
            </FilterSelectItem>
          ))}
        </FilterSelect>
        <FilterSelect
          className={FILTER_CLASS}
          value={filters.userId ?? ''}
          aria-label={t('wmsTeam.filter.worker')}
          onValueChange={(v) => set({ user: v || null })}
        >
          <FilterSelectItem value="">{t('wmsTeam.filter.allWorkers')}</FilterSelectItem>
          {workerOptions.map(([id, name]) => (
            <FilterSelectItem key={id} value={id}>
              {name}
            </FilterSelectItem>
          ))}
        </FilterSelect>
      </div>

      {boardQ.isError && !board ? (
        <div role="alert" className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-body-md text-red-900 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200">
          {t('wmsTeam.error')}
          <Button size="sm" variant="secondary" onClick={() => void boardQ.refetch()}>
            {t('wmsTeam.retry')}
          </Button>
        </div>
      ) : null}

      <Tabs value={tab} onValueChange={(v) => set({ tab: v === 'team' ? null : v })}>
        <TabsList>
          <TabsTrigger value="team">{t('wmsTeam.tab.team')}</TabsTrigger>
          <TabsTrigger value="handout">{t('wmsTeam.tab.handout')}</TabsTrigger>
        </TabsList>

        <TabsContent value="team" className="flex flex-col gap-3">
          {s && settings ? (
            <>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
                <KpiCard label={t('wmsTeam.kpi.orders')} value={`${s.ordersPicked} / ${s.ordersPacked}`} />
                <KpiCard label={t('wmsTeam.kpi.items')} value={`${s.itemsPicked} / ${s.itemsPacked}`} />
                <KpiCard label={t('wmsTeam.kpi.damaged')} value={s.damaged} />
                <KpiCard label={t('wmsTeam.kpi.missing')} value={s.missing} />
                <KpiCard label={t('wmsTeam.kpi.notFound')} value={s.notFound} />
                <KpiCard label={t('wmsTeam.kpi.returned')} value={s.returned} />
                <KpiCard
                  label={t('wmsTeam.kpi.gap')}
                  value={s.gap}
                  className={cn(s.gap > 0 && 'border-red-300 bg-red-50 dark:border-red-900/60 dark:bg-red-950/30')}
                  hint={
                    <span className="inline-flex items-center gap-1">
                      {t('wmsTeam.kpi.gapHint', { n: s.gapOrders })}
                      <HelpTooltip text={t('wmsTeam.kpi.gapHelp')} />
                    </span>
                  }
                />
                <KpiCard
                  label={t('wmsTeam.kpi.avgTime')}
                  value={`${formatDuration(t, s.avgPickMs)} / ${formatDuration(t, s.avgPackMs)}`}
                  hint={
                    <span className="inline-flex items-center gap-1">
                      {t('wmsTeam.kpi.avgTimeHint')}
                      <HelpTooltip text={t('wmsTeam.timeHelp', { m: settings.idleAfterMinutes })} />
                    </span>
                  }
                />
                <KpiCard
                  label={t('wmsTeam.kpi.cadence')}
                  value={s.ordersPerHour != null ? t('wmsTeam.kpi.cadenceValue', { n: s.ordersPerHour }) : '—'}
                />
                <KpiCard
                  label={t('wmsTeam.kpi.late')}
                  value={s.lateOrders}
                  className={cn(s.lateOrders > 0 && 'border-amber-300 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30')}
                  hint={t('wmsTeam.kpi.lateHint', { h: settings.lateAfterHours })}
                />
                <KpiCard label={t('wmsTeam.kpi.parcels')} value={s.parcelsPrepacked} />
                <KpiCard label={t('wmsTeam.kpi.fromParcels')} value={s.ordersFromParcels} />
                <KpiCard
                  label={t('wmsTeam.kpi.handoutMissing')}
                  value={s.handoutMissing}
                  className={cn(s.handoutMissing > 0 && 'border-red-300 bg-red-50 dark:border-red-900/60 dark:bg-red-950/30')}
                />
              </div>

              {board.late.orders.length > 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-body-sm text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-200">
                  <p className="mb-1 font-medium">{t('wmsTeam.late.title', { h: settings.lateAfterHours })}</p>
                  <ul className="flex flex-wrap gap-1.5">
                    {board.late.orders.map((o) => (
                      <li key={o.orderId}>
                        <Link
                          to={`/app/orders?order=${encodeURIComponent(o.orderId)}`}
                          className="inline-flex items-center gap-1 rounded-md bg-white/70 px-1.5 py-0.5 tabular-nums underline-offset-2 hover:underline dark:bg-white/10"
                        >
                          <span className="font-medium">{formatOrderRef(o.externalNumber, o.orderId)}</span>
                          <span className="opacity-75">{t('wmsTeam.late.since', { time: formatAppTime(o.pickedAt) })}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {board.late.more ? <p className="mt-1 opacity-75">{t('wmsTeam.late.more')}</p> : null}
                </div>
              ) : null}

              {board.workers.length === 0 ? (
                <EmptyState icon={UsersRound} title={t('wmsTeam.empty.title')} description={t('wmsTeam.empty.body')} />
              ) : (
                <WmsTeamWorkersTable
                  workers={board.workers}
                  idleAfterMinutes={settings.idleAfterMinutes}
                  onOpen={setWorkerId}
                />
              )}
            </>
          ) : null}
        </TabsContent>

        <TabsContent value="handout">
          {tab === 'handout' ? <WmsTeamHandout filters={filters} ready={ready} fileBase={fileBase} /> : null}
        </TabsContent>
      </Tabs>

      <WmsTeamWorkerDrawer
        userId={workerId}
        name={board?.workers.find((w) => w.userId === workerId)?.name ?? ''}
        filters={filters}
        onClose={() => setWorkerId(null)}
      />
    </section>
  )
}
