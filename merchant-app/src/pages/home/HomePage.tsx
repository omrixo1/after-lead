import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ArrowDown,
  ArrowDownRight,
  ArrowUp,
  ArrowUpRight,
  CircleHelp,
  Clock,
  Filter,
  Package,
  PhoneCall,
  ShoppingCart,
  Truck,
  Users,
} from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts'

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
  RefreshIcon,
} from '@afterlead/ui'

import { HomePageSkeleton } from '@/components/skeletons/page-skeletons'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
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
import { useDashboardOverviewQuery } from '@/lib/dashboard-queries'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { formatMoney, formatMoneyCompact } from '@/lib/money'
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
const TIER_KEY: Record<'gold' | 'silver' | 'bronze', MessageKey> = {
  gold: 'home.tier.gold',
  silver: 'home.tier.silver',
  bronze: 'home.tier.bronze',
}
const PRESENCE_KEY: Record<string, MessageKey> = {
  ONLINE: 'home.presence.ONLINE',
  PAUSE: 'home.presence.PAUSE',
  OFFLINE: 'home.presence.OFFLINE',
}
const TILE_KEY: Record<string, MessageKey> = {
  confirmed: 'home.calls.confirmed',
  cancelled: 'home.calls.cancelled',
  unreachable: 'home.calls.unreachable',
  recall: 'home.calls.recall',
  other: 'home.calls.other',
}

const CARD =
  'rounded-xl border border-surface-border bg-surface-2 shadow-card p-4'
const SELECT =
  'h-8 w-full rounded-lg border border-neutral-300 bg-surface-2 px-2 text-[13px] text-neutral-800 dark:border-neutral-600 dark:text-neutral-100'

const ATTENTION: Array<{
  key: keyof DashboardAttention
  labelKey: MessageKey
  href: string
}> = [
  { key: 'toConfirm', labelKey: 'home.attention.toConfirm', href: '/app/orders/confirmation' },
  {
    key: 'rescheduledDueToday',
    labelKey: 'home.attention.rescheduled',
    href: '/app/orders?status=rescheduled',
  },
  { key: 'awaitingStock', labelKey: 'home.attention.awaitingStock', href: '/app/orders?status=stock' },
  { key: 'readyToShip', labelKey: 'home.attention.readyToShip', href: '/app/orders?status=ready' },
  { key: 'late', labelKey: 'home.attention.late', href: '/app/orders?status=onHold' },
  {
    key: 'failedDelivery',
    labelKey: 'home.attention.failedDelivery',
    href: '/app/orders?status=deliveryFailed',
  },
]

function DeltaPill({ delta, invert = false }: { delta: number | null; invert?: boolean }) {
  const { t } = useI18n()
  if (delta == null) return null
  const good = invert ? delta <= 0 : delta >= 0
  const Icon = delta >= 0 ? ArrowUpRight : ArrowDownRight
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums',
        good
          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
          : 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
      )}
      title={t('home.delta.vsPrev')}
    >
      <Icon className="size-3" aria-hidden />
      {`${delta > 0 ? '+' : ''}${delta} %`}
    </span>
  )
}

function Sparkline({ values, className }: { values: number[]; className?: string }) {
  const w = 64
  const h = 22
  const max = Math.max(1, ...values)
  const min = Math.min(0, ...values)
  const span = Math.max(1e-6, max - min)
  if (values.length < 2) {
    return <svg viewBox={`0 0 ${w} ${h}`} className={cn('h-[22px] w-16', className)} aria-hidden />
  }
  const step = w / (values.length - 1)
  const pts = values
    .map((v, i) => `${(i * step).toFixed(1)},${(h - 2 - ((v - min) / span) * (h - 4)).toFixed(1)}`)
    .join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={cn('h-[22px] w-16', className)} aria-hidden>
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={pts}
        className="text-brand-orange/80"
      />
    </svg>
  )
}

function ageLabel(hours: number | null, t: (k: MessageKey, p?: Record<string, string | number>) => string) {
  if (hours == null) return null
  if (hours < 24) return t('home.attention.ageHours', { hours })
  return t('home.attention.ageDays', { days: Math.max(1, Math.round(hours / 24)) })
}

function MoneyValue({
  value,
  empty,
  emptyHint,
  compact = true,
}: {
  value: number
  empty?: boolean
  emptyHint?: string
  compact?: boolean
}) {
  if (empty) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="cursor-help tabular-nums">{formatMoney(value)}</span>
        </TooltipTrigger>
        <TooltipContent>{emptyHint}</TooltipContent>
      </Tooltip>
    )
  }
  const full = formatMoney(value)
  const shown = compact ? formatMoneyCompact(value) : full
  if (shown === full) return <span className="tabular-nums">{shown}</span>
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="cursor-help tabular-nums">{shown}</span>
      </TooltipTrigger>
      <TooltipContent>{full}</TooltipContent>
    </Tooltip>
  )
}

function KpiPrimary({
  label,
  value,
  delta,
  spark,
  invertDelta,
  tooltip,
}: {
  label: string
  value: ReactNode
  delta: number | null
  spark: number[]
  invertDelta?: boolean
  tooltip?: string
}) {
  const inner = (
    <div className={cn(CARD, 'flex flex-col gap-2')}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[12px] font-medium text-neutral-500 dark:text-neutral-400">{label}</p>
        <Sparkline values={spark} />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <p className="text-[22px] font-semibold leading-none tabular-nums text-neutral-900 dark:text-neutral-50">
          {value}
        </p>
        <DeltaPill delta={delta} invert={invertDelta} />
      </div>
    </div>
  )
  if (!tooltip) return inner
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="cursor-help">{inner}</div>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">{tooltip}</TooltipContent>
    </Tooltip>
  )
}

function SectionTitle({ children }: { children: string }) {
  return (
    <h2 className="mb-3 text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">{children}</h2>
  )
}

function chartHasData(series: DashboardSeriesPoint[], keys: Array<keyof DashboardSeriesPoint>) {
  return series.some((d) => keys.some((k) => Number(d[k] ?? 0) > 0))
}

function OrdersStackedChart({
  data,
  labels,
}: {
  data: DashboardSeriesPoint[]
  labels: { confirmed: string; pending: string; cancelled: string; delivered: string }
}) {
  const { t } = useI18n()
  if (!chartHasData(data, ['confirmed', 'pending', 'cancelled', 'delivered'])) {
    return (
      <EmptyState
        icon={ShoppingCart}
        title={t('home.chart.emptyTitle')}
        description={t('home.chart.emptyDesc')}
      />
    )
  }
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-neutral-200 dark:stroke-neutral-700" />
          <XAxis
            dataKey="day"
            tickFormatter={(v: string) => v.slice(5)}
            tick={{ fontSize: 11 }}
            className="text-neutral-500"
          />
          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={36} />
          <RechartsTooltip
            contentStyle={{
              borderRadius: 8,
              border: '1px solid var(--border, #e5e5e5)',
              fontSize: 12,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="confirmed" stackId="a" fill="#2563eb" name={labels.confirmed} radius={[0, 0, 0, 0]} />
          <Bar dataKey="pending" stackId="a" fill="#f59e0b" name={labels.pending} />
          <Bar dataKey="cancelled" stackId="a" fill="#ef4444" name={labels.cancelled} />
          <Bar dataKey="delivered" stackId="a" fill="#10b981" name={labels.delivered} radius={[2, 2, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Grouped bars — no spline/interpolation between zero days. */
function CodBarsChart({
  data,
  labels,
}: {
  data: DashboardSeriesPoint[]
  labels: { toCollect: string; collected: string }
}) {
  const { t } = useI18n()
  if (!chartHasData(data, ['toCollect', 'collected'])) {
    return (
      <EmptyState
        icon={Package}
        title={t('home.chart.emptyTitle')}
        description={t('home.chart.emptyDesc')}
      />
    )
  }
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-neutral-200 dark:stroke-neutral-700" />
          <XAxis dataKey="day" tickFormatter={(v: string) => v.slice(5)} tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} width={48} />
          <RechartsTooltip
            formatter={(value) => formatMoney(Number(value ?? 0))}
            contentStyle={{ borderRadius: 8, fontSize: 12 }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="toCollect" name={labels.toCollect} fill="#fc5a31" radius={[2, 2, 0, 0]} />
          <Bar dataKey="collected" name={labels.collected} fill="#10b981" radius={[2, 2, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

function Funnel({
  orders,
  confirmed,
  shipped,
  delivered,
  returnRate,
}: {
  orders: number
  confirmed: number
  shipped: number
  delivered: number
  returnRate: number | null
}) {
  const { t, locale } = useI18n()
  const fmt = useMemo(() => new Intl.NumberFormat(locale), [locale])
  const steps = [
    { label: t('home.funnel.orders'), value: orders },
    { label: t('home.funnel.confirmed'), value: confirmed },
    { label: t('home.funnel.shipped'), value: shipped },
    { label: t('home.funnel.delivered'), value: delivered },
  ]
  return (
    <div className={CARD}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <SectionTitle>{t('home.funnel.title')}</SectionTitle>
        <p className="text-[12px] text-neutral-500 dark:text-neutral-400">
          {t('home.funnel.returnsRate', {
            rate: returnRate == null ? '—' : `${returnRate}`,
          })}
        </p>
      </div>
      <div className="flex flex-wrap items-stretch gap-1 sm:gap-2">
        {steps.map((step, i) => {
          const prev = i === 0 ? null : steps[i - 1]!.value
          const pct = prev && prev > 0 ? Math.round((step.value / prev) * 1000) / 10 : null
          return (
            <div key={step.label} className="flex min-w-0 flex-1 items-center gap-1 sm:gap-2">
              {i > 0 ? (
                <span className="shrink-0 text-[11px] font-semibold tabular-nums text-neutral-400">
                  {pct == null ? '—' : `${pct}%`}
                  <span className="mx-0.5 text-neutral-300 dark:text-neutral-600">→</span>
                </span>
              ) : null}
              <div className="min-w-0 flex-1 rounded-lg bg-neutral-50 px-2.5 py-2 text-center dark:bg-neutral-800/60">
                <p className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">{step.label}</p>
                <p className="text-[18px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-50">
                  {fmt.format(step.value)}
                </p>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

type AgentSortKey =
  | 'name'
  | 'calls'
  | 'confirmed'
  | 'cancelled'
  | 'unreachable'
  | 'recall'
  | 'delivered'
  | 'deliveryRateOfConfirmed'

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
  const [sortKey, setSortKey] = useState<AgentSortKey>('calls')
  const [sortDir, setSortDir] = useState<1 | -1>(-1)
  const [filtersOpen, setFiltersOpen] = useState(false)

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
  const dashQ = useDashboardOverviewQuery(skipDashboard ? null : token, queryScope, dashFilters)
  const data: DashboardOverview | null = dashQ.data ?? null
  const loading = dashQ.isPending && !dashQ.data
  const error = dashQ.isError ? t('home.error') : null
  const refreshing = dashQ.isFetching && !!dashQ.data

  const numFmt = useMemo(() => new Intl.NumberFormat(locale), [locale])

  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])
  const updatedLabel = data
    ? formatRelativeAgo(new Date(data.generatedAt).getTime(), locale, nowMs)
    : ''

  const sortedAgents = useMemo(() => {
    if (!data) return []
    const rows = [...data.agents]
    rows.sort((a, b) => {
      if (sortKey === 'name') return a.name.localeCompare(b.name) * sortDir
      return (Number(a[sortKey] ?? -1) - Number(b[sortKey] ?? -1)) * sortDir
    })
    return rows
  }, [data, sortKey, sortDir])

  const toggleSort = (key: AgentSortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 1 ? -1 : 1))
    else {
      setSortKey(key)
      setSortDir(-1)
    }
  }

  const k = data?.kpis
  const restricted = data?.restricted ?? false
  const series = data?.series ?? []
  const filterCount =
    (shopId ? 1 : 0) + (channel ? 1 : 0) + (memberIds.length ? 1 : 0) + (preset === 'custom' ? 1 : 0)

  const sparkOrders = series.map((d) => d.orders)
  const sparkConfirm = series.map((d) => (d.orders ? (d.confirmed / d.orders) * 100 : 0))
  const sparkDelivery = series.map((d) => (d.confirmed ? (d.delivered / Math.max(1, d.confirmed)) * 100 : 0))
  const sparkToCollect = series.map((d) => d.toCollect)
  const sparkCollected = series.map((d) => d.collected)

  const agentCols: Array<{ key: AgentSortKey; label: string }> = [
    { key: 'name', label: t('home.agents.agent') },
    { key: 'calls', label: t('home.agents.calls') },
    { key: 'confirmed', label: t('home.agents.confirmed') },
    { key: 'cancelled', label: t('home.agents.cancelled') },
    { key: 'unreachable', label: t('home.agents.unreachable') },
    { key: 'recall', label: t('home.agents.recall') },
    { key: 'delivered', label: t('home.agents.delivered') },
    { key: 'deliveryRateOfConfirmed', label: t('home.agents.deliveryRate') },
  ]

  const noDelivered = (k?.delivered.value ?? 0) === 0
  const noOrders = (k?.orders.value ?? 0) === 0

  if (roleLanding === 'packer') return <PackerStationsHome />
  if (roleLanding === 'agent') return <Navigate to="/app/orders/confirmation" replace />
  if (typeof roleLanding === 'string') return <Navigate to={roleLanding} replace />

  return (
    <section className="flex w-full max-w-none flex-col gap-4 p-4 pb-10">
      {/* Compact filter row */}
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
            onClick={() => void dashQ.refetch()}
            disabled={loading || refreshing}
          >
            <RefreshIcon spinning={loading || refreshing} />
          </Button>

          {data ? (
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

      {loading && !data ? (
        <HomePageSkeleton />
      ) : data && k ? (
        <div className="flex flex-col gap-4 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300">
          {/* Needs attention */}
          <div>
            <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              {t('home.attention.title')}
            </h2>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
              {ATTENTION.map((tile) => {
                const row = data.attention?.[tile.key] ?? { count: 0, oldestAgeHours: null }
                const muted = row.count === 0
                const age = ageLabel(row.oldestAgeHours, t)
                return (
                  <Link
                    key={tile.key}
                    to={tile.href}
                    className={cn(
                      CARD,
                      'block transition-opacity hover:border-brand-orange/40',
                      muted && 'opacity-45',
                    )}
                  >
                    <p className="flex items-center gap-1 text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
                      <span>{t(tile.labelKey)}</span>
                      {tile.key === 'late' ? (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span
                              role="img"
                              aria-label={t('home.attention.lateHelp')}
                              className="inline-flex text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                              onClick={(e) => e.preventDefault()}
                            >
                              <CircleHelp className="size-3.5" aria-hidden />
                            </span>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-xs text-[12px] leading-snug">
                            {t('home.attention.lateHelp')}
                          </TooltipContent>
                        </Tooltip>
                      ) : null}
                    </p>
                    <p className="mt-1 text-[22px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-50">
                      {numFmt.format(row.count)}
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
          </div>

          {/* Primary KPIs */}
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
            <KpiPrimary
              label={t('home.kpi.orders')}
              value={numFmt.format(k.orders.value)}
              delta={k.orders.delta}
              spark={sparkOrders}
            />
            <KpiPrimary
              label={t('home.kpi.confirmationRate')}
              value={k.confirmationRate == null ? '—' : `${k.confirmationRate} %`}
              delta={k.confirmed.delta}
              spark={sparkConfirm}
            />
            <KpiPrimary
              label={t('home.kpi.deliveryRate')}
              value={k.deliveryRate == null ? '—' : `${k.deliveryRate} %`}
              delta={k.delivered.delta}
              spark={sparkDelivery}
            />
            <KpiPrimary
              label={t('home.kpi.toCollect')}
              value={
                <MoneyValue
                  value={k.toCollect.value}
                  empty={noDelivered && k.toCollect.value === 0}
                  emptyHint={t('home.money.noDelivered')}
                />
              }
              delta={k.toCollect.delta}
              spark={sparkToCollect}
            />
            <KpiPrimary
              label={t('home.kpi.collected')}
              value={
                <MoneyValue
                  value={k.collected.value}
                  empty={noDelivered && k.collected.value === 0}
                  emptyHint={t('home.money.noDelivered')}
                />
              }
              delta={k.collected.delta}
              spark={sparkCollected}
            />
          </div>

          {/* Secondary stats */}
          <div className="flex flex-wrap gap-x-4 gap-y-2 rounded-xl border border-neutral-200 bg-neutral-50/80 px-3 py-2 text-[12px] dark:border-neutral-700 dark:bg-neutral-800/40">
            <span className="inline-flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
              <span className="text-neutral-400">{t('home.kpi.returns')}</span>
              <strong className="tabular-nums font-semibold">{numFmt.format(k.returned.value)}</strong>
              {k.returnRate != null ? (
                <span className="text-neutral-400">({k.returnRate} %)</span>
              ) : null}
            </span>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex cursor-help items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
                  <span className="text-neutral-400">{t('home.kpi.avgBasket')}</span>
                  <strong className="tabular-nums font-semibold">
                    <MoneyValue value={k.avgBasket.value} empty={noOrders} emptyHint={t('home.money.noOrders')} />
                  </strong>
                </span>
              </TooltipTrigger>
              <TooltipContent>{t('home.kpi.avgBasketFormula')}</TooltipContent>
            </Tooltip>
            <span className="inline-flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
              <span className="text-neutral-400">{t('home.kpi.deliveryCostPerSale')}</span>
              <strong className="tabular-nums font-semibold">
                <MoneyValue value={k.deliveryCostPerSale.value} />
              </strong>
            </span>
            <span className="inline-flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
              <span className="text-neutral-400">{t('home.kpi.duplicatesShort')}</span>
              <strong className="tabular-nums font-semibold">{numFmt.format(k.duplicatesRemoved)}</strong>
            </span>
          </div>

          {noOrders ? (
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
            <>
              <Funnel
                orders={k.orders.value}
                confirmed={k.confirmed.value}
                shipped={k.shipped.value}
                delivered={k.delivered.value}
                returnRate={k.returnRate}
              />

              <div className="grid gap-3 lg:grid-cols-2">
                <div className={CARD}>
                  <SectionTitle>{t('home.chart.ordersTitle')}</SectionTitle>
                  <OrdersStackedChart
                    data={series}
                    labels={{
                      confirmed: t('home.chart.confirmed'),
                      pending: t('home.chart.pending'),
                      cancelled: t('home.chart.cancelled'),
                      delivered: t('home.chart.delivered'),
                    }}
                  />
                </div>
                <div className={CARD}>
                  <SectionTitle>{t('home.chart.revenueCodTitle')}</SectionTitle>
                  <CodBarsChart
                    data={series}
                    labels={{
                      toCollect: t('home.chart.toCollect'),
                      collected: t('home.chart.collected'),
                    }}
                  />
                </div>
              </div>
            </>
          )}

          {/* Call center */}
          <div className={CARD}>
            <SectionTitle>{t('home.calls.title')}</SectionTitle>
            {data.calls.total === 0 ? (
              <EmptyState
                icon={PhoneCall}
                title={t('home.empty.callsTitle')}
                description={t('home.empty.callsDesc')}
                action={
                  <Link
                    to="/app/orders/confirmation"
                    className={buttonVariants({ variant: 'primary' })}
                  >
                    {t('home.empty.callsAction')}
                  </Link>
                }
              />
            ) : (
              <>
                <p className="mb-3 text-[13px] text-neutral-500 dark:text-neutral-400">
                  {t('home.calls.summary', {
                    calls: data.calls.total,
                    orders: data.calls.ordersTreated,
                  })}
                </p>
                <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {data.calls.tiles.map((tile) => (
                    <div
                      key={tile.key}
                      className="rounded-lg bg-neutral-50 px-3 py-2 dark:bg-neutral-800/60"
                    >
                      <p className="text-[12px] text-neutral-500 dark:text-neutral-400">
                        {t(TILE_KEY[tile.key])}
                      </p>
                      <p className="text-[18px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-50">
                        {numFmt.format(tile.count)}{' '}
                        <span className="text-[12px] font-medium text-neutral-400">{`${tile.pct} %`}</span>
                      </p>
                    </div>
                  ))}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-[13px]">
                    <thead>
                      <tr className="border-b border-neutral-200 text-left dark:border-neutral-700">
                        {agentCols.map((col) => (
                          <th
                            key={col.key}
                            className="px-2 py-2 font-medium text-neutral-500 dark:text-neutral-400"
                          >
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => toggleSort(col.key)}
                            >
                              {col.label}
                              {sortKey === col.key ? (
                                sortDir === -1 ? (
                                  <ArrowDown className="size-3" aria-hidden />
                                ) : (
                                  <ArrowUp className="size-3" aria-hidden />
                                )
                              ) : null}
                            </Button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sortedAgents.map((a) => (
                        <tr
                          key={a.userId}
                          className="border-b border-neutral-100 last:border-0 dark:border-neutral-800"
                        >
                          <td className="px-2 py-2">
                            <span className="inline-flex items-center gap-2">
                              <Avatar name={a.name} size="sm" />
                              <span className="font-medium text-neutral-800 dark:text-neutral-100">
                                {a.name}
                              </span>
                              {a.tier ? (
                                <span
                                  className={cn(
                                    'rounded-full px-1.5 py-0.5 text-[11px] font-semibold',
                                    a.tier === 'gold'
                                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200'
                                      : a.tier === 'silver'
                                        ? 'bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200'
                                        : 'bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-200',
                                  )}
                                >
                                  {t(TIER_KEY[a.tier])}
                                </span>
                              ) : null}
                            </span>
                          </td>
                          <td className="px-2 py-2 tabular-nums">{numFmt.format(a.calls)}</td>
                          <td className="px-2 py-2 tabular-nums">{numFmt.format(a.confirmed)}</td>
                          <td className="px-2 py-2 tabular-nums">{numFmt.format(a.cancelled)}</td>
                          <td className="px-2 py-2 tabular-nums">{numFmt.format(a.unreachable)}</td>
                          <td className="px-2 py-2 tabular-nums">{numFmt.format(a.recall)}</td>
                          <td className="px-2 py-2 tabular-nums">{numFmt.format(a.delivered)}</td>
                          <td className="px-2 py-2 tabular-nums">
                            {a.deliveryRateOfConfirmed == null
                              ? '—'
                              : `${a.deliveryRateOfConfirmed} %`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {!restricted ? (
            <>
              <div className={CARD}>
                <SectionTitle>{t('home.logistics.title')}</SectionTitle>
                {data.logistics.length === 0 ? (
                  <EmptyState
                    icon={Truck}
                    title={t('home.empty.logisticsTitle')}
                    description={t('home.empty.logisticsDesc')}
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-[13px]">
                      <thead>
                        <tr className="border-b border-neutral-200 text-left dark:border-neutral-700">
                          {[
                            t('home.logistics.carrier'),
                            t('home.logistics.handed'),
                            t('home.logistics.inProgress'),
                            t('home.logistics.delivered'),
                            t('home.logistics.returned'),
                            t('home.logistics.rate'),
                            t('home.logistics.avgDelay'),
                          ].map((h) => (
                            <th
                              key={h}
                              className="px-2 py-2 font-medium text-neutral-500 dark:text-neutral-400"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {data.logistics.map((row) => (
                          <tr
                            key={row.carrier}
                            className="border-b border-neutral-100 last:border-0 dark:border-neutral-800"
                          >
                            <td className="px-2 py-2 font-medium text-neutral-800 dark:text-neutral-100">
                              {row.carrier === 'internal'
                                ? t('home.logistics.internal')
                                : row.carrier}
                            </td>
                            <td className="px-2 py-2 tabular-nums">{numFmt.format(row.handed)}</td>
                            <td className="px-2 py-2 tabular-nums">{numFmt.format(row.inProgress)}</td>
                            <td className="px-2 py-2 tabular-nums">{numFmt.format(row.delivered)}</td>
                            <td className="px-2 py-2 tabular-nums">{numFmt.format(row.returned)}</td>
                            <td className="px-2 py-2 tabular-nums">
                              {row.deliveryRate == null ? '—' : `${row.deliveryRate} %`}
                            </td>
                            <td className="px-2 py-2 tabular-nums">
                              {row.avgDeliveryHours == null
                                ? '—'
                                : t('home.logistics.hours', { hours: row.avgDeliveryHours })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="grid gap-3 lg:grid-cols-2">
                <div className={CARD}>
                  <SectionTitle>{t('home.products.title')}</SectionTitle>
                  {data.topProducts.length === 0 ? (
                    <EmptyState
                      icon={Package}
                      title={t('home.empty.productsTitle')}
                      description={t('home.empty.productsDesc')}
                    />
                  ) : (
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr className="border-b border-neutral-200 text-left dark:border-neutral-700">
                          <th className="px-2 py-2 font-medium text-neutral-500 dark:text-neutral-400">
                            {t('home.products.title')}
                          </th>
                          <th className="px-2 py-2 font-medium text-neutral-500 dark:text-neutral-400">
                            {t('home.products.qty')}
                          </th>
                          <th className="px-2 py-2 font-medium text-neutral-500 dark:text-neutral-400">
                            {t('home.products.revenue')}
                          </th>
                          <th className="px-2 py-2 font-medium text-neutral-500 dark:text-neutral-400">
                            {t('home.products.returnRate')}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.topProducts.map((p) => (
                          <tr
                            key={`${p.sku ?? p.title}`}
                            className="border-b border-neutral-100 last:border-0 dark:border-neutral-800"
                          >
                            <td className="px-2 py-2 font-medium text-neutral-800 dark:text-neutral-100">
                              {p.title}
                            </td>
                            <td className="px-2 py-2 tabular-nums">{numFmt.format(p.qty)}</td>
                            <td className="px-2 py-2 tabular-nums">{formatMoney(p.revenue)}</td>
                            <td className="px-2 py-2 tabular-nums">
                              {p.returnRate == null ? '—' : `${p.returnRate} %`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
                <div className={CARD}>
                  <SectionTitle>{t('home.govs.title')}</SectionTitle>
                  <div className="flex flex-col gap-2">
                    {data.topGovernorates.map((g) => (
                      <div key={g.name} className="flex items-center gap-2 text-[13px]">
                        <span className="w-32 shrink-0 truncate text-neutral-700 dark:text-neutral-200">
                          {g.name}
                        </span>
                        <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                          <span
                            className="block h-full rounded-full bg-brand-orange"
                            style={{ width: `${Math.min(100, g.pct)}%` }}
                          />
                        </span>
                        <span className="w-24 shrink-0 whitespace-nowrap text-right tabular-nums text-neutral-500 dark:text-neutral-400">
                          {`${numFmt.format(g.count)} · ${g.pct} %`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid gap-3 lg:grid-cols-2">
                <div className={CARD}>
                  <SectionTitle>{t('home.customers.title')}</SectionTitle>
                  <p className="mb-3 text-[13px] text-neutral-500 dark:text-neutral-400">
                    {t('home.customers.total', { count: data.customers.total })}
                  </p>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-neutral-50 px-2 py-3 dark:bg-neutral-800/60">
                      <p className="text-[20px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-50">
                        {numFmt.format(data.customers.new)}
                      </p>
                      <p className="text-[12px] text-neutral-500 dark:text-neutral-400">
                        {t('home.customers.new')}
                      </p>
                    </div>
                    <div className="rounded-lg bg-neutral-50 px-2 py-3 dark:bg-neutral-800/60">
                      <p className="text-[20px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-50">
                        {numFmt.format(data.customers.returning)}
                      </p>
                      <p className="text-[12px] text-neutral-500 dark:text-neutral-400">
                        {t('home.customers.returning')}
                      </p>
                    </div>
                    <div className="rounded-lg bg-neutral-50 px-2 py-3 dark:bg-neutral-800/60">
                      <p className="text-[20px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-50">
                        {data.customers.returnRate == null
                          ? '—'
                          : `${data.customers.returnRate} %`}
                      </p>
                      <p className="text-[12px] text-neutral-500 dark:text-neutral-400">
                        {t('home.customers.returnRate')}
                      </p>
                    </div>
                  </div>
                </div>
                <div className={CARD}>
                  <SectionTitle>{t('home.team.title')}</SectionTitle>
                  {data.team.length === 0 ? (
                    <EmptyState
                      icon={Users}
                      title={t('home.empty.teamTitle')}
                      description={t('home.empty.teamDesc')}
                    />
                  ) : (
                    <ul className="flex flex-col divide-y divide-neutral-100 dark:divide-neutral-800">
                      {data.team.map((m) => (
                        <li key={m.userId} className="flex items-center gap-3 py-2">
                          <Avatar
                            name={m.name}
                            size="sm"
                            presence={
                              m.presence === 'ONLINE'
                                ? 'online'
                                : m.presence === 'PAUSE'
                                  ? 'pause'
                                  : 'offline'
                            }
                          />
                          <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-neutral-800 dark:text-neutral-100">
                            {m.name}
                          </span>
                          <span className="text-[12px] text-neutral-400">
                            {t(PRESENCE_KEY[m.presence] ?? 'home.presence.OFFLINE')}
                          </span>
                          <span className="text-[12px] tabular-nums text-neutral-500 dark:text-neutral-400">
                            {t('home.team.actions', { count: m.actions })}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
