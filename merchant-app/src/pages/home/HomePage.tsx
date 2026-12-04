import { useEffect, useMemo, useState } from 'react'
import { formatMoney } from '@afterlead/shared'
import { Clock, Filter, ShoppingCart } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'

import {
  Avatar,
  Button,
  buttonVariants,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  EmptyState,
  InfoTip,
  RefreshIcon,
} from '@afterlead/ui'

import {
  ChartCard,
  ChartGrid,
  ChartLine,
  ChartStackedBar,
  chartStatusColor,
  ORDER_SERIES_STATUS,
  type ChartGroupBy,
  type ChartSeriesDef,
} from '@/components/charts'
import { ContentFade } from '@/components/ui/content-fade'
import { HomePageSkeleton } from '@/components/skeletons/page-skeletons'
import { OverdueHandoutsBanner } from '@/components/wms/OverdueHandoutsBanner'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useAuth } from '@/auth/auth-context'
import { shouldRedirectAwayFromHome } from '@/lib/app-landing'
import { useMyAccess } from '@/lib/use-my-access'
import { PackerStationsHome } from '@/pages/home/PackerStationsHome'
import {
  type DashboardAttention,
  type DashboardDateBase,
  type DashboardOverview,
  type DashboardPreset,
  type DashboardSeriesPoint,
} from '@/lib/dashboard-api'
import { useDashboardAttentionQuery, useDashboardOverviewQuery } from '@/lib/dashboard-queries'
import {
  useConfirmationSettingsQuery,
  useInventorySettingsQuery,
  useWorkflowQuery,
} from '@/lib/config-queries'
import { buildStageFlow, flowStepTotal, type FlowStep } from '@/lib/order-flow-stages'
import { useStageLabel } from '@/lib/stage-label'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { formatRelativeAgo } from '@/lib/relative-ago'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { FilterSelect, FilterSelectItem } from '@afterlead/ui'

const PRESETS: DashboardPreset[] = ['today', '7d', '30d', 'month', 'lastMonth', 'custom']
const PRESET_KEY: Record<DashboardPreset, MessageKey> = {
  today: 'home.preset.today',
  '7d': 'home.preset.7d',
  '30d': 'home.preset.30d',
  month: 'home.preset.month',
  lastMonth: 'home.preset.lastMonth',
  custom: 'home.preset.custom',
}

const CARD = 'rounded-xl border border-surface-border bg-surface-2 shadow-card p-4'
const SELECT =
  'h-8 w-full rounded-lg border border-neutral-300 bg-surface-2 px-2 text-[13px] text-neutral-800 dark:border-neutral-600 dark:text-neutral-100'

/** Oldest-order age (hours) of a card, from the per-status ages the attention endpoint returns. */
function stepAgeHours(attention: DashboardAttention, step: FlowStep): number | null {
  const ages = (step.flow?.statuses ?? [])
    .map((status) => attention.counts.oldestAgeHoursByStatus[status])
    .filter((hours): hours is number => typeof hours === 'number')
  return ages.length ? Math.max(...ages) : null
}

/** Where a card leads: the confirmation queue for Pending, otherwise the Orders list on that tab. */
function stepHref(step: FlowStep): string {
  if (step.id === 'pending') return '/app/orders/confirmation'
  const params = new URLSearchParams({ status: step.ui })
  if (step.stageId) params.set('stageId', step.stageId)
  return `/app/orders?${params.toString()}`
}

function ageLabel(hours: number | null, t: (k: MessageKey, p?: Record<string, string | number>) => string) {
  if (hours == null) return null
  if (hours < 24) return t('home.attention.ageHours', { hours })
  return t('home.attention.ageDays', { days: Math.max(1, Math.round(hours / 24)) })
}

function rangeDaysOf(series: DashboardSeriesPoint[]): number {
  if (series.length < 2) return series.length
  const a = new Date(series[0]!.day).getTime()
  const b = new Date(series[series.length - 1]!.day).getTime()
  if (!Number.isFinite(a) || !Number.isFinite(b)) return series.length
  return Math.max(1, Math.round((b - a) / 86_400_000) + 1)
}

export function HomePage() {
  const { token, user } = useAuth()
  const { access, loaded: accessLoaded } = useMyAccess(token)
  const { t, locale } = useI18n()
  const queryScope = useQueryScope()
  const [preset, setPreset] = useState<DashboardPreset>('30d')
  const [dateBase, setDateBase] = useState<DashboardDateBase>('created')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [shopId, setShopId] = useState<string | null>(null)
  const [channel, setChannel] = useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [ordersGroupBy, setOrdersGroupBy] = useState<ChartGroupBy>('status')

  const roleLanding =
    user?.membershipRole === 'PREPARATEUR'
      ? 'packer'
      : user?.membershipRole === 'AGENT'
        ? 'agent'
        : accessLoaded
          ? shouldRedirectAwayFromHome(user, access)
          : null

  const dashFilters = useMemo(
    () => ({
      preset,
      from: customFrom || undefined,
      to: customTo || undefined,
      dateBase,
      memberIds,
      connectionId: shopId,
      provider: channel,
    }),
    [preset, customFrom, customTo, dateBase, memberIds, shopId, channel],
  )
  const skipDashboard = roleLanding === 'packer' || roleLanding === 'agent' || Boolean(roleLanding)
  const attentionQ = useDashboardAttentionQuery(skipDashboard ? null : token, queryScope, dashFilters)
  const dashQ = useDashboardOverviewQuery(skipDashboard ? null : token, queryScope, dashFilters)
  const invQ = useInventorySettingsQuery(skipDashboard ? null : token, queryScope)
  const workflowQ = useWorkflowQuery(skipDashboard ? null : token, queryScope)
  const confSettingsQ = useConfirmationSettingsQuery(skipDashboard ? null : token, queryScope)
  const stageLabel = useStageLabel()
  const parcelOnly = invQ.data?.reservationMode === 'PARCEL_ONLY'
  const releaseMode =
    invQ.data?.warehouseReleaseMode === 'AUTO_ON_CONFIRM' || invQ.data?.warehouseReleaseMode === 'BATCH_SCHEDULE'
      ? invQ.data.warehouseReleaseMode
      : 'MANUAL'
  // Cards are generated from the stage list (same model as the Orders tabs): shown flag + flow order.
  const flowModel = useMemo(
    () =>
      workflowQ.data
        ? buildStageFlow({
            stages: workflowQ.data.stages,
            parcelOnly,
            releaseMode,
            showUnreachable: (confSettingsQ.data?.callOutcomeRules ?? []).some(
              (r) => r.countsAsNoContact && r.failureStatus !== 'CANCELLED',
            ),
            labelOf: stageLabel,
            labels: {
              inDelivery: t('orders.flow.inDelivery'),
              notReleased: t('orders.flow.notReleased'),
              releaseBlocked: t('home.filters.blocked'),
            },
          })
        : null,
    [workflowQ.data, parcelOnly, releaseMode, confSettingsQ.data, stageLabel, t],
  )
  const data: DashboardOverview | null = dashQ.data ?? null
  const attention = attentionQ.data?.attention ?? data?.attention ?? null
  const cardsLoading = (attentionQ.isPending && !attention) || (workflowQ.isPending && !workflowQ.data)
  const chartLoading = dashQ.isPending && !dashQ.data
  const error =
    attentionQ.isError && !attention
      ? t('home.error')
      : dashQ.isError && !data
        ? t('home.error')
        : null
  const refreshing = (attentionQ.isFetching || dashQ.isFetching) && Boolean(attention || data)

  const numFmt = useMemo(() => new Intl.NumberFormat(locale), [locale])

  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])
  const stamp = attentionQ.data?.generatedAt ?? data?.generatedAt
  const updatedLabel = stamp ? formatRelativeAgo(new Date(stamp).getTime(), locale, nowMs) : ''

  const series = data?.series ?? []
  const chartRangeDays = rangeDaysOf(series)
  const orderSeriesDefs: ChartSeriesDef[] = useMemo(
    () => [
      {
        key: 'confirmed',
        label: t('home.chart.confirmed'),
        color: chartStatusColor(ORDER_SERIES_STATUS.confirmed),
      },
      {
        key: 'pending',
        label: t('home.chart.pending'),
        color: chartStatusColor(ORDER_SERIES_STATUS.pending),
      },
      {
        key: 'cancelled',
        label: t('home.chart.cancelled'),
        color: chartStatusColor(ORDER_SERIES_STATUS.cancelled),
      },
      {
        key: 'delivered',
        label: t('home.chart.delivered'),
        color: chartStatusColor(ORDER_SERIES_STATUS.delivered),
      },
    ],
    [t],
  )
  const revenueSeriesDefs: ChartSeriesDef[] = useMemo(
    () => [
      {
        key: 'revenue',
        label: t('home.chart.revenueTitle'),
        color: chartStatusColor('DELIVERED'),
      },
    ],
    [t],
  )
  const codSeriesDefs: ChartSeriesDef[] = useMemo(
    () => [
      {
        key: 'toCollect',
        label: t('home.chart.toCollect'),
        color: 'var(--chart-blue)',
      },
      {
        key: 'collected',
        label: t('home.chart.collected'),
        color: chartStatusColor('DELIVERED'),
      },
    ],
    [t],
  )
  const filterCount =
    (shopId ? 1 : 0) + (channel ? 1 : 0) + (memberIds.length ? 1 : 0) + (preset === 'custom' ? 1 : 0)
  const noOrders = data ? (data.kpis.orders.value ?? 0) === 0 : false
  const restricted = attentionQ.data?.restricted ?? data?.restricted ?? false

  const cardSteps = (flowModel?.strip ?? []).filter((step) => !step.isFilter)
  const filterChips: Array<{ key: string; label: string; count: number; href: string; tip?: string }> = attention
    ? [
        ...(flowModel?.strip ?? [])
          .filter((step) => step.isFilter)
          .map((step) => ({
            key: step.id,
            label: step.label,
            count: flowStepTotal(attention.counts, step),
            href: stepHref(step),
          })),
        ...(flowModel?.filters ?? []).map((step) => ({
          key: step.id,
          label: t('home.filters.blocked'),
          count: flowStepTotal(attention.counts, step),
          href: stepHref(step),
        })),
        {
          key: 'late',
          label: t('home.filters.late'),
          count: attention.late.count,
          href: '/app/orders?status=onHold',
          tip: t('home.attention.lateHelp'),
        },
      ]
    : []

  if (roleLanding === 'packer') return <PackerStationsHome />
  if (roleLanding === 'agent') return <Navigate to="/app/orders/confirmation" replace />
  if (typeof roleLanding === 'string') return <Navigate to={roleLanding} replace />

  return (
    <section className="flex w-full max-w-none flex-col gap-4 p-4 pb-10">
      <div className="sticky top-0 z-20 -mx-4 border-b border-surface-border bg-surface-1/95 px-4 py-2 backdrop-blur">
        <div className="flex flex-nowrap items-center gap-2 overflow-x-auto">
          <div
            className="inline-flex shrink-0 rounded-lg border border-neutral-200 p-0.5 dark:border-neutral-700"
            role="group"
            aria-label={t('home.period')}
          >
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPreset(p)}
                className={cn(
                  'h-7 shrink-0 rounded-md px-2.5 text-[12px] font-medium whitespace-nowrap transition-colors',
                  preset === p
                    ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                    : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
                )}
              >
                {t(PRESET_KEY[p])}
              </button>
            ))}
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="secondary" className="shrink-0">
                {t('home.dateBase.short', {
                  value:
                    dateBase === 'created'
                      ? t('home.dateBase.createdShort')
                      : t('home.dateBase.actionShort'),
                })}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuRadioGroup
                value={dateBase}
                onValueChange={(v) => setDateBase(v as DashboardDateBase)}
              >
                <DropdownMenuRadioItem value="created">{t('home.dateBase.created')}</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="action">{t('home.dateBase.action')}</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
            <PopoverTrigger asChild>
              <Button type="button" size="sm" variant="secondary" className="shrink-0">
                <Filter className="size-3.5" aria-hidden />
                {t('home.filters')}
                {filterCount > 0 ? (
                  <span className="ms-1 rounded-full bg-brand-orange/15 px-1.5 text-[11px] font-semibold text-brand-orange">
                    {filterCount}
                  </span>
                ) : null}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 gap-3 p-3">
              {preset === 'custom' ? (
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12px] text-neutral-500">{t('home.customFrom')}</label>
                  <input
                    type="date"
                    className={SELECT}
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                  />
                  <label className="text-[12px] text-neutral-500">{t('home.customTo')}</label>
                  <input
                    type="date"
                    className={SELECT}
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                  />
                </div>
              ) : null}
              <div className="flex flex-col gap-1.5">
                <label className="text-[12px] text-neutral-500">{t('home.shop')}</label>
                <FilterSelect
                  className={SELECT}
                  value={shopId ?? ''}
                  onValueChange={(next) => setShopId(next || null)}
                >
                  <FilterSelectItem value="">{t('home.shop.all')}</FilterSelectItem>
                  {(data?.filtersData.shops ?? []).map((s) => (
                    <FilterSelectItem key={s.id} value={s.id}>
                      {s.name}
                    </FilterSelectItem>
                  ))}
                </FilterSelect>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[12px] text-neutral-500">{t('home.channel')}</label>
                <FilterSelect
                  className={SELECT}
                  value={channel ?? ''}
                  onValueChange={(next) => setChannel(next || null)}
                >
                  <FilterSelectItem value="">{t('home.channel.all')}</FilterSelectItem>
                  {(data?.filtersData.channels ?? []).map((c) => (
                    <FilterSelectItem key={c} value={c}>
                      {c}
                    </FilterSelectItem>
                  ))}
                </FilterSelect>
              </div>
              {!restricted ? (
                <div className="flex flex-col gap-1.5">
                  <p className="text-[12px] text-neutral-500">{t('home.members')}</p>
                  <div className="max-h-40 overflow-auto rounded-lg border border-neutral-200 dark:border-neutral-700">
                    {(data?.filtersData.members ?? []).map((m) => {
                      const checked = memberIds.includes(m.id)
                      return (
                        <label
                          key={m.id}
                          className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-[13px] hover:bg-neutral-50 dark:hover:bg-neutral-800"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setMemberIds((prev) =>
                                checked ? prev.filter((id) => id !== m.id) : [...prev, m.id],
                              )
                            }
                          />
                          <Avatar name={m.name} size="sm" />
                          <span className="truncate">{m.name}</span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              ) : null}
            </PopoverContent>
          </Popover>

          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="shrink-0"
            aria-label={t('home.refresh')}
            onClick={() => {
              void attentionQ.refetch()
              void dashQ.refetch()
            }}
            disabled={cardsLoading || refreshing}
          >
            <RefreshIcon spinning={cardsLoading || refreshing} />
          </Button>

          {stamp && !cardsLoading ? (
            <p className="ms-auto shrink-0 text-[12px] tabular-nums text-neutral-400">
              {t('home.updatedAgo', { ago: updatedLabel })}
            </p>
          ) : (
            <span className="ms-auto" />
          )}
        </div>
      </div>

      {restricted ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
          {t('home.restrictedNote')}
        </p>
      ) : null}

      {error ? <p className="text-[13px] text-red-600 dark:text-red-400">{error}</p> : null}

      <OverdueHandoutsBanner inline />

      {cardsLoading ? (
        <HomePageSkeleton />
      ) : attention ? (
        <ContentFade className="flex flex-col gap-4">
          <div>
            <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              {t('home.attention.title')}
            </h2>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4">
              {cardSteps.map((step) => {
                const count = flowStepTotal(attention.counts, step)
                const muted = count === 0
                const age = ageLabel(stepAgeHours(attention, step), t)
                return (
                  <Link
                    key={step.id}
                    to={stepHref(step)}
                    className={cn(
                      CARD,
                      'block transition-opacity hover:border-brand-orange/40',
                      muted && 'opacity-45',
                    )}
                  >
                    <p className="flex items-center gap-1 text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
                      <span>{step.label}</span>
                    </p>
                    <p className="mt-1 text-[22px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-50">
                      {numFmt.format(count)}
                    </p>
                    {age ? (
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-neutral-400">
                        <Clock className="size-3" aria-hidden />
                        {age}
                      </p>
                    ) : (
                      <p className="mt-1 text-[11px] text-transparent">—</p>
                    )}
                  </Link>
                )
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1 text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
                <Filter className="size-3.5" aria-hidden />
                {t('home.filters.title')}
                <InfoTip text={t('home.filters.tip')} />
              </span>
              {filterChips.map((chip) => (
                <Link
                  key={chip.key}
                  to={chip.href}
                  className={cn(
                    'inline-flex h-8 items-center gap-2 rounded-lg border border-dashed border-surface-border bg-surface-2 px-2.5 text-[12px] font-medium text-neutral-600 transition-opacity hover:border-brand-orange/40 dark:text-neutral-300',
                    chip.count === 0 && 'opacity-45',
                  )}
                >
                  <span>{chip.label}</span>
                  <span className="tabular-nums text-neutral-900 dark:text-neutral-50">{numFmt.format(chip.count)}</span>
                  {chip.tip ? <InfoTip text={chip.tip} /> : null}
                </Link>
              ))}
            </div>
          </div>

          {noOrders && !chartLoading ? (
            <div className={CARD}>
              <EmptyState
                icon={ShoppingCart}
                title={t('home.empty.ordersTitle')}
                description={t('home.empty.ordersDesc')}
                action={
                  <Link to="/app/orders" className={buttonVariants({ variant: 'primary' })}>
                    {t('home.empty.ordersAction')}
                  </Link>
                }
              />
            </div>
          ) : (
            <ChartGrid>
              {(() => {
                const ordersFlat = series.map((d) => ({
                  day: d.day,
                  orders: d.confirmed + d.pending + d.cancelled + d.delivered,
                }))
                const ordersFlatSeries: ChartSeriesDef[] = [
                  {
                    key: 'orders',
                    label: t('home.chart.ordersTitle'),
                    color: 'var(--chart-blue)',
                  },
                ]
                const ordersByStatus = ordersGroupBy === 'status'
                return (
                  <ChartCard
                    title={t('home.chart.ordersTitle')}
                    headline={
                      data?.kpis.orders.value != null
                        ? numFmt.format(data.kpis.orders.value)
                        : undefined
                    }
                    delta={data?.kpis.orders.delta ?? null}
                    series={ordersByStatus ? orderSeriesDefs : ordersFlatSeries}
                    data={
                      (ordersByStatus ? series : ordersFlat) as unknown as Array<
                        Record<string, unknown>
                      >
                    }
                    loading={chartLoading}
                    error={dashQ.isError && !data ? t('home.error') : null}
                    onRetry={() => void dashQ.refetch()}
                    groupBy={ordersGroupBy}
                    groupByOptions={['status', 'none']}
                    onGroupByChange={setOrdersGroupBy}
                    exportName="home-orders"
                  >
                    {({ hiddenKeys }) =>
                      ordersByStatus ? (
                        <ChartStackedBar
                          data={series as unknown as Array<Record<string, unknown>>}
                          series={orderSeriesDefs}
                          locale={locale}
                          rangeDays={chartRangeDays}
                          hiddenKeys={hiddenKeys}
                        />
                      ) : (
                        <ChartLine
                          data={ordersFlat}
                          series={ordersFlatSeries}
                          locale={locale}
                          rangeDays={chartRangeDays}
                          hiddenKeys={hiddenKeys}
                        />
                      )
                    }
                  </ChartCard>
                )
              })()}

              <ChartCard
                title={t('home.chart.revenueTitle')}
                headline={
                  data?.kpis.ordersAmount.value != null
                    ? formatMoney(data.kpis.ordersAmount.value, 'TND')
                    : undefined
                }
                delta={data?.kpis.ordersAmount.delta ?? null}
                series={revenueSeriesDefs}
                data={series as unknown as Array<Record<string, unknown>>}
                money
                loading={chartLoading}
                error={dashQ.isError && !data ? t('home.error') : null}
                onRetry={() => void dashQ.refetch()}
                emptyMessage={t('home.chart.revenueEmpty')}
                exportName="home-revenue"
              >
                {({ hiddenKeys }) => (
                  <ChartLine
                    data={series as unknown as Array<Record<string, unknown>>}
                    series={revenueSeriesDefs}
                    money
                    locale={locale}
                    rangeDays={chartRangeDays}
                    hiddenKeys={hiddenKeys}
                  />
                )}
              </ChartCard>

              <ChartCard
                title={t('home.chart.revenueCodTitle')}
                headline={
                  data?.kpis.toCollect.value != null
                    ? formatMoney(data.kpis.toCollect.value, 'TND')
                    : undefined
                }
                delta={data?.kpis.toCollect.delta ?? null}
                series={codSeriesDefs}
                data={series as unknown as Array<Record<string, unknown>>}
                money
                loading={chartLoading}
                error={dashQ.isError && !data ? t('home.error') : null}
                onRetry={() => void dashQ.refetch()}
                exportName="home-cod"
                className="xl:col-span-2"
              >
                {({ hiddenKeys }) => (
                  <ChartLine
                    data={series as unknown as Array<Record<string, unknown>>}
                    series={codSeriesDefs}
                    money
                    locale={locale}
                    rangeDays={chartRangeDays}
                    hiddenKeys={hiddenKeys}
                  />
                )}
              </ChartCard>
            </ChartGrid>
          )}

          <p className="text-[12px] text-neutral-500 dark:text-neutral-400">
            <Link
              to="/app/analytics"
              className="font-medium text-neutral-700 underline-offset-2 hover:underline dark:text-neutral-200"
            >
              {t('home.moreInAnalytics')}
            </Link>
          </p>
        </ContentFade>
      ) : null}
    </section>
  )
}
