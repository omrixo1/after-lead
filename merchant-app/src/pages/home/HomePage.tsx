import { useMemo, useState } from 'react'
import { formatMoney } from '@afterlead/shared'
import { CalendarDays, Clock, Filter, ShoppingCart } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'

import {
  Avatar,
  Button,
  buttonVariants,
  Banner,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  EmptyState,
  formatBadgeCount,
  InfoTip,
  LinkButton,
  LoadingCrossfade,
  RefreshIcon,
  RollingNumber,
  SkeletonBar,
} from '@afterlead/ui'

import { HomePageSkeleton } from '@/components/skeletons/page-skeletons'

import { PeriodPicker, type PeriodPresetKey, type PeriodValue } from '@/components/ui/period-picker'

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
import { ResponsiveHeaderActions } from '@/components/layout/responsive-header-actions'
import { useBelowMd } from '@/components/layout/use-breakpoint'
import { HomeAttentionSkeleton } from '@/components/skeletons/page-skeletons'
import { OverdueHandoutsBanner } from '@/components/wms/OverdueHandoutsBanner'
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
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
import {
  HOME_DEFAULT_DASH_FILTERS,
  useDashboardAttentionQuery,
  useDashboardOverviewQuery,
} from '@/lib/dashboard-queries'
import {
  useConfirmationSettingsQuery,
  useInventorySettingsQuery,
  useWorkflowQuery,
} from '@/lib/config-queries'
import { buildStageFlow, flowStepTotal, type FlowStep } from '@/lib/order-flow-stages'
import { useStageLabel } from '@/lib/stage-label'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { RelativeTime } from '@/components/shared/relative-time'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { FilterSelect, FilterSelectItem } from '@afterlead/ui'

const HOME_PERIOD_PRESETS: PeriodPresetKey[] = ['today', '7d', '30d', 'month', 'lastMonth']

/** Inner KPI tile inside one Card — never a bordered card-in-card. */
const TILE = 'rounded-xl border-0 bg-surface-secondary p-3 shadow-none'
const SELECT =
  'h-8 w-full rounded-lg border border-surface-border bg-surface-2 px-2 text-body-md text-content'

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
  const belowMd = useBelowMd()
  const queryScope = useQueryScope()
  const [preset, setPreset] = useState<DashboardPreset>(HOME_DEFAULT_DASH_FILTERS.preset)
  const [dateBase, setDateBase] = useState<DashboardDateBase>(HOME_DEFAULT_DASH_FILTERS.dateBase)
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [memberIds, setMemberIds] = useState<string[]>(HOME_DEFAULT_DASH_FILTERS.memberIds)
  const [shopId, setShopId] = useState<string | null>(HOME_DEFAULT_DASH_FILTERS.connectionId)
  const [channel, setChannel] = useState<string | null>(HOME_DEFAULT_DASH_FILTERS.provider)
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
              scheduled: t('orders.flow.scheduled'),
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

  const stamp = attentionQ.data?.generatedAt ?? data?.generatedAt

  const seriesData = data?.series
  const series = useMemo(() => seriesData ?? [], [seriesData])
  const chartRangeDays = rangeDaysOf(series)
  const ordersFlat = useMemo(
    () =>
      series.map((d) => ({
        day: d.day,
        orders: d.confirmed + d.pending + (d.awaitingStock ?? 0) + d.cancelled + d.delivered,
      })),
    [series],
  )
  const ordersFlatSeries: ChartSeriesDef[] = useMemo(
    () => [{ key: 'orders', label: t('home.chart.ordersTitle'), color: 'var(--chart-blue)' }],
    [t],
  )
  const seriesRows = series as unknown as Array<Record<string, unknown>>
  const orderSeriesDefs: ChartSeriesDef[] = useMemo(
    () =>
      (['confirmed', 'delivered', 'pending', 'awaitingStock', 'cancelled'] as const).map((key) => ({
        key,
        label: t(
          key === 'confirmed'
            ? 'home.chart.confirmed'
            : key === 'delivered'
              ? 'home.chart.delivered'
              : key === 'pending'
                ? 'home.chart.pending'
                : key === 'awaitingStock'
                  ? 'home.chart.awaitingStock'
                  : 'home.chart.cancelled',
        ),
        color: chartStatusColor(ORDER_SERIES_STATUS[key]),
      })),
    [t],
  )
  const revenueSeriesDefs: ChartSeriesDef[] = useMemo(
    () => [
      {
        key: 'revenue',
        label: t('home.chart.delivered'),
        color: 'var(--chart-green)',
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
        // « Programmées » has its own tile (this week) above.
        ...(flowModel?.filters ?? []).filter((step) => !step.flow?.scheduled).map((step) => ({
          key: step.id,
          label: step.label,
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

  // One first-paint skeleton (sticky + body) until attention + charts resolve — avoids shell CLS
  // when real PeriodPicker / banners mount at different heights than the route skeleton.
  const firstPaintPending =
    !skipDashboard && cardsLoading && chartLoading && !attention && !data && !error
  if (firstPaintPending) {
    return (
      <section className="flex h-full min-h-0 flex-1 w-full max-w-none flex-col gap-4 overflow-x-hidden">
        <div className="sticky top-0 z-20 -mx-4 border-b border-surface-border bg-surface-1/95 px-4 py-2 backdrop-blur min-[768px]:-mx-5 min-[768px]:px-5 min-[1280px]:-mx-6 min-[1280px]:px-6 min-[1920px]:-mx-8 min-[1920px]:px-8">
          <div className="flex h-8 flex-nowrap items-center gap-2 overflow-hidden">
            <div className="flex shrink-0 items-center gap-6 px-3">
              {[72, 48, 56, 64, 80, 72].map((w, i) => (
                <SkeletonBar key={i} width={w} />
              ))}
            </div>
            <div className="h-8 w-28 shrink-0 rounded-full border border-input" />
            <div className="h-8 w-20 shrink-0 rounded-full border border-input" />
            <div className="size-8 shrink-0 rounded-full border border-input" />
          </div>
        </div>
        <HomePageSkeleton />
      </section>
    )
  }

  return (
    <section className="flex h-full min-h-0 flex-1 w-full max-w-none flex-col gap-4 overflow-x-hidden">
      <div className="sticky top-0 z-20 -mx-4 border-b border-surface-border bg-surface-1/95 px-4 py-2 backdrop-blur min-[768px]:-mx-5 min-[768px]:px-5 min-[1280px]:-mx-6 min-[1280px]:px-6 min-[1920px]:-mx-8 min-[1920px]:px-8">
        <div className="flex items-center gap-2">
          <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-2 overflow-x-auto scroll-smooth snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden max-md:[mask-image:linear-gradient(to_right,black_calc(100%-1.25rem),transparent)] max-md:rtl:[mask-image:linear-gradient(to_left,black_calc(100%-1.25rem),transparent)]">
            <PeriodPicker
              className="shrink-0 snap-start"
              presets={HOME_PERIOD_PRESETS}
              allowCustom
              size="sm"
              ariaLabel={t('home.period')}
              value={
                {
                  preset,
                  from: customFrom || undefined,
                  to: customTo || undefined,
                } satisfies PeriodValue
              }
              onChange={(next) => {
                setPreset(next.preset as DashboardPreset)
                if (next.preset === 'custom') {
                  setCustomFrom(next.from ?? '')
                  setCustomTo(next.to ?? '')
                } else {
                  setCustomFrom('')
                  setCustomTo('')
                }
              }}
            />

            {!belowMd ? (
              <>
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
                        <span className="ms-1 rounded-full bg-brand-orange/15 px-1.5 text-body-xs text-brand-orange">
                          {filterCount}
                        </span>
                      ) : null}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-72 gap-3 p-3">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-label-sm text-content-secondary">{t('home.shop')}</label>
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
                      <label className="text-label-sm text-content-secondary">{t('home.channel')}</label>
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
                        <p className="text-body-sm text-content-secondary">{t('home.members')}</p>
                        <div className="max-h-40 overflow-auto rounded-lg border border-surface-border">
                          {(data?.filtersData.members ?? []).map((m) => {
                            const checked = memberIds.includes(m.id)
                            return (
                              <label
                                key={m.id}
                                className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-body-md text-content hover:bg-surface-hover"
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
                    void attentionQ.refetch({ cancelRefetch: false })
                    void dashQ.refetch({ cancelRefetch: false })
                  }}
                >
                  <RefreshIcon spinning={cardsLoading || refreshing} />
                </Button>
              </>
            ) : null}
          </div>

          {belowMd ? (
            <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
              <PopoverAnchor asChild>
                <div className="shrink-0">
                  <ResponsiveHeaderActions
                    overflow={[
                      {
                        id: 'date-created',
                        label: t('home.dateBase.created'),
                        onSelect: () => setDateBase('created'),
                      },
                      {
                        id: 'date-action',
                        label: t('home.dateBase.action'),
                        onSelect: () => setDateBase('action'),
                      },
                      {
                        id: 'filters',
                        label:
                          filterCount > 0 ? `${t('home.filters')} (${filterCount})` : t('home.filters'),
                        icon: <Filter className="size-3.5" />,
                        onSelect: () => setFiltersOpen(true),
                      },
                      {
                        id: 'refresh',
                        label: t('home.refresh'),
                        onSelect: () => {
                          void attentionQ.refetch({ cancelRefetch: false })
                          void dashQ.refetch({ cancelRefetch: false })
                        },
                      },
                    ]}
                  />
                </div>
              </PopoverAnchor>
              <PopoverContent align="end" className="w-72 gap-3 p-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-label-sm text-content-secondary">{t('home.shop')}</label>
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
                  <label className="text-label-sm text-content-secondary">{t('home.channel')}</label>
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
                    <p className="text-body-sm text-content-secondary">{t('home.members')}</p>
                    <div className="max-h-40 overflow-auto rounded-lg border border-surface-border">
                      {(data?.filtersData.members ?? []).map((m) => {
                        const checked = memberIds.includes(m.id)
                        return (
                          <label
                            key={m.id}
                            className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-body-md text-content hover:bg-surface-hover"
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
          ) : stamp && !cardsLoading ? (
            <p className="ms-auto shrink-0 text-body-sm tabular-nums text-content-secondary">
              <RelativeTime since={new Date(stamp).getTime()}>
                {(ago) => t('home.updatedAgo', { ago })}
              </RelativeTime>
            </p>
          ) : (
            <span className="ms-auto" />
          )}
        </div>
      </div>

      {restricted ? (
        <p className="rounded-xl border-0 bg-warning-soft px-3 py-2 text-body-md text-warning-strong">
          {t('home.restrictedNote')}
        </p>
      ) : null}

      {error ? <p className="text-body-md text-critical-strong">{error}</p> : null}

      <OverdueHandoutsBanner inline />

      {attention?.negativeStock && attention.negativeStock.count > 0 ? (
        <Banner
          tone="critical"
          title={t('home.attention.negativeStock')}
          description={t('home.attention.negativeStockHelp', { count: attention.negativeStock.count })}
          actions={
            <Link to="/app/products/inventory" className="text-body-sm font-medium underline-offset-2 hover:underline">
              {t('home.attention.negativeStock')}
            </Link>
          }
        />
      ) : null}

      <LoadingCrossfade loading={cardsLoading} skeleton={<HomeAttentionSkeleton />}>
        {attention ? (
          <Card>
            <h2 className="mb-3 text-kpi-label text-content-secondary">
              {t('home.attention.title')}
            </h2>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
              {cardSteps.map((step) => {
                const count = flowStepTotal(attention.counts, step)
                const muted = count === 0
                const age = ageLabel(stepAgeHours(attention, step), t)
                return (
                  <Link
                    key={step.id}
                    to={stepHref(step)}
                    className={cn(
                      TILE,
                      'block transition-opacity hover:bg-fill-hover',
                      muted && 'opacity-45',
                    )}
                  >
                    <p className="flex items-center gap-1 text-body-sm text-content-secondary">
                      <span>{step.label}</span>
                    </p>
                    <p className="mt-1 text-display-sm tabular-nums text-content">
                      <RollingNumber value={numFmt.format(count)} />
                    </p>
                    {age ? (
                      <p className="mt-1 inline-flex items-center gap-1 text-body-xs text-content-secondary">
                        <Clock className="size-3" aria-hidden />
                        {age}
                      </p>
                    ) : (
                      <span className="mt-1 block h-4" aria-hidden />
                    )}
                  </Link>
                )
              })}
              {(() => {
                // Only for workspaces that schedule deliveries (some held order, this week or later).
                if (!attention.counts.scheduled) return null
                const count = attention.counts.scheduledThisWeek ?? 0
                return (
                  <Link
                    to="/app/orders?status=scheduled"
                    data-testid="home-scheduled-week"
                    className={cn(
                      TILE,
                      'block transition-opacity hover:bg-fill-hover',
                      count === 0 && 'opacity-45',
                    )}
                  >
                    <p className="flex items-center gap-1 text-body-sm text-content-secondary">
                      <span>{t('home.attention.scheduledWeek')}</span>
                    </p>
                    <p className="mt-1 text-display-sm tabular-nums text-content">
                      <RollingNumber value={numFmt.format(count)} />
                    </p>
                    <p className="mt-1 inline-flex items-center gap-1 text-body-xs text-content-secondary">
                      <CalendarDays className="size-3" aria-hidden />
                      {t('home.attention.scheduledWeekHint')}
                    </p>
                  </Link>
                )
              })()}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1 text-body-sm text-content-secondary">
                <Filter className="size-3.5" aria-hidden />
                {t('home.filters.title')}
                <InfoTip text={t('home.filters.tip')} />
              </span>
              {filterChips.map((chip) => {
                const badge = formatBadgeCount(chip.count)
                const exact = chip.count > 0 ? numFmt.format(chip.count) : null
                return (
                <Link
                  key={chip.key}
                  to={chip.href}
                  title={exact ?? undefined}
                  aria-label={exact ? `${chip.label} · ${exact}` : chip.label}
                  className={cn(
                    'inline-flex h-8 items-center gap-2 rounded-full border-0 bg-fill px-2.5 text-body-sm text-content-secondary transition-opacity hover:bg-fill-hover',
                    chip.count === 0 && 'opacity-45',
                  )}
                >
                  <span aria-hidden>{chip.label}</span>
                  {badge ? (
                    <RollingNumber value={badge} className="tabular-nums text-content" />
                  ) : null}
                  {chip.tip ? <InfoTip text={chip.tip} /> : null}
                </Link>
                )
              })}
            </div>
          </Card>
        ) : null}
      </LoadingCrossfade>

      {noOrders && !chartLoading ? (
        <Card>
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
        </Card>
      ) : (
        <ChartGrid>
          {(() => {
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
                data={ordersByStatus ? seriesRows : ordersFlat}
                loading={chartLoading}
                error={dashQ.isError && !data ? t('home.error') : null}
                onRetry={() => void dashQ.refetch()}
                groupBy={ordersGroupBy}
                groupByOptions={['status', 'none']}
                onGroupByChange={setOrdersGroupBy}
                exportName="home-orders"
              >
                {({ hiddenKeys, plotWidth }) =>
                  ordersByStatus ? (
                    <ChartStackedBar
                      data={seriesRows}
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
                      hiddenKeys={hiddenKeys} plotWidth={plotWidth}
                    />
                  )
                }
              </ChartCard>
            )
          })()}

          <ChartCard
            title={t('home.chart.revenueTitle')}
            subtitle={t('home.chart.revenueSubtitle')}
            headline={
              data?.kpis.revenue.value != null
                ? formatMoney(data.kpis.revenue.value, 'TND')
                : undefined
            }
            delta={data?.kpis.revenue.delta ?? null}
            series={revenueSeriesDefs}
            data={seriesRows}
            money
            loading={chartLoading}
            error={dashQ.isError && !data ? t('home.error') : null}
            onRetry={() => void dashQ.refetch()}
            emptyMessage={t('home.chart.revenueEmpty')}
            exportName="home-revenue"
          >
            {({ hiddenKeys, plotWidth }) => (
              <ChartLine
                data={seriesRows}
                series={revenueSeriesDefs}
                money
                locale={locale}
                rangeDays={chartRangeDays}
                hiddenKeys={hiddenKeys} plotWidth={plotWidth}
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
            data={seriesRows}
            money
            loading={chartLoading}
            error={dashQ.isError && !data ? t('home.error') : null}
            onRetry={() => void dashQ.refetch()}
            exportName="home-cod"
            className="xl:col-span-2"
          >
            {({ hiddenKeys, plotWidth }) => (
              <ChartLine
                data={seriesRows}
                series={codSeriesDefs}
                money
                locale={locale}
                rangeDays={chartRangeDays}
                hiddenKeys={hiddenKeys} plotWidth={plotWidth}
              />
            )}
          </ChartCard>
        </ChartGrid>
      )}

      <p className="text-body-sm text-content-secondary">
        <LinkButton asChild className="font-medium text-content">
          <Link to="/app/analytics">{t('home.moreInAnalytics')}</Link>
        </LinkButton>
      </p>
    </section>
  )
}
