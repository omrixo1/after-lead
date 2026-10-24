import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowDownRight,
  ArrowUp,
  ArrowUpRight,
  Package,
  PhoneCall,
  RefreshCw,
  ShoppingCart,
  Truck,
  Users,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import {
  Avatar,
  Button,
  buttonVariants,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
  EmptyState,
  KpiCard,
} from '@afterlead/ui'

import { HomePageSkeleton } from '@/components/skeletons/page-skeletons'
import { useAuth } from '@/auth/auth-context'
import {
  fetchDashboardOverview,
  type DashboardDateBase,
  type DashboardOverview,
  type DashboardPreset,
} from '@/lib/dashboard-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { moneyLabel } from '@/lib/orders-api'
import { formatRelativeAgo } from '@/lib/relative-ago'
import { cn } from '@/lib/utils'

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
const SELECT_CLASS =
  'h-8 rounded-lg border border-neutral-300 bg-white px-2 text-[13px] text-neutral-800 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100'
const CARD_CLASS =
  'rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-900'

function DeltaPill({ delta, invert = false }: { delta: number | null; invert?: boolean }) {
  const { t, locale } = useI18n()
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

function RateRing({
  label,
  value,
  num,
  den,
  ofLabel,
  color,
}: {
  label: string
  value: number | null
  num: number
  den: number
  ofLabel: string
  color: string
}) {
  const pct = value ?? 0
  const r = 34
  const c = 2 * Math.PI * r
  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <div className="relative size-[92px]">
        <svg viewBox="0 0 84 84" className="size-full -rotate-90">
          <circle cx="42" cy="42" r={r} fill="none" strokeWidth="8" className="stroke-neutral-200 dark:stroke-neutral-700" />
          <circle
            cx="42"
            cy="42"
            r={r}
            fill="none"
            strokeWidth="8"
            strokeLinecap="round"
            stroke={color}
            strokeDasharray={c}
            strokeDashoffset={c - (Math.min(100, Math.max(0, pct)) / 100) * c}
            className="transition-[stroke-dashoffset] duration-500 motion-reduce:transition-none"
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-[17px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-50">
          {value == null ? '—' : `${pct} %`}
        </span>
      </div>
      <p className="text-[13px] font-medium text-neutral-800 dark:text-neutral-100">{label}</p>
      <p className="text-[12px] tabular-nums text-neutral-500 dark:text-neutral-400">{ofLabel}</p>
      <span className="sr-only">{`${num}/${den}`}</span>
    </div>
  )
}

function RevenueChart({ data }: { data: DashboardOverview['series'] }) {
  const w = 720
  const h = 200
  const max = Math.max(1, ...data.map((d) => d.revenue))
  const stepX = data.length > 1 ? w / (data.length - 1) : w
  const points = data.map((d, i) => `${(i * stepX).toFixed(1)},${(h - 8 - (d.revenue / max) * (h - 24)).toFixed(1)}`)
  const line = `M ${points.join(' L ')}`
  const area = `${line} L ${w},${h} L 0,${h} Z`
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-[200px] w-full" role="img" preserveAspectRatio="none">
      <path d={area} fill="#fc5a31" opacity="0.12" />
      <path d={line} fill="none" stroke="#fc5a31" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {data.map((d, i) => (
        <circle key={d.day} cx={i * stepX} cy={h - 8 - (d.revenue / max) * (h - 24)} r="3" fill="#fc5a31" opacity="0">
          <title>{`${d.day} : ${d.revenue}`}</title>
        </circle>
      ))}
    </svg>
  )
}

function OrdersBars({ data, labels }: { data: DashboardOverview['series']; labels: { delivered: string; cancelled: string; other: string } }) {
  const w = 720
  const h = 200
  const max = Math.max(1, ...data.map((d) => d.orders))
  const bw = Math.max(2, Math.min(18, (w / Math.max(1, data.length)) * 0.62))
  const step = w / Math.max(1, data.length)
  const y = (v: number) => h - (v / max) * (h - 12)
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-[200px] w-full" role="img" preserveAspectRatio="none">
        {data.map((d, i) => {
          const x = i * step + (step - bw) / 2
          const deliveredH = h - y(d.delivered)
          const cancelledH = (d.cancelled / max) * (h - 12)
          const otherH = (d.other / max) * (h - 12)
          const yDelivered = y(d.delivered)
          const yCancelled = yDelivered - cancelledH
          const yOther = yCancelled - otherH
          return (
            <g key={d.day}>
              <rect x={x} y={yOther} width={bw} height={Math.max(0, otherH)} fill="#a3a3a3" />
              <rect x={x} y={yCancelled} width={bw} height={Math.max(0, cancelledH)} fill="#ef4444" />
              <rect x={x} y={yDelivered} width={bw} height={Math.max(0, deliveredH)} fill="#10b981" rx="1" />
              <title>{`${d.day} : ${d.orders}`}</title>
            </g>
          )
        })}
      </svg>
      <div className="mt-2 flex flex-wrap gap-4 text-[12px] text-neutral-500 dark:text-neutral-400">
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-emerald-500" />{labels.delivered}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-red-500" />{labels.cancelled}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-neutral-400" />{labels.other}</span>
      </div>
    </div>
  )
}

function SectionTitle({ children }: { children: string }) {
  return (
    <h2 className="mb-3 text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">{children}</h2>
  )
}

type AgentSortKey = 'name' | 'calls' | 'confirmed' | 'cancelled' | 'unreachable' | 'recall' | 'delivered' | 'deliveryRateOfConfirmed'

export function HomePage() {
  const { token } = useAuth()
  const { t, locale } = useI18n()
  const [preset, setPreset] = useState<DashboardPreset>('30d')
  const [dateBase, setDateBase] = useState<DashboardDateBase>('created')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [shopId, setShopId] = useState<string | null>(null)
  const [channel, setChannel] = useState<string | null>(null)
  const [data, setData] = useState<DashboardOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<AgentSortKey>('calls')
  const [sortDir, setSortDir] = useState<1 | -1>(-1)

  const numFmt = useMemo(() => new Intl.NumberFormat(locale), [locale])
  const fmtMoney = useMemo(() => (n: number) => moneyLabel(n), [])

  const reload = useMemo(
    () => async () => {
      if (!token) return
      setLoading(true)
      try {
        const out = await fetchDashboardOverview(token, {
          preset,
          from: customFrom || undefined,
          to: customTo || undefined,
          dateBase,
          memberIds,
          connectionId: shopId,
          provider: channel,
        })
        setData(out)
        setError(null)
      } catch {
        setError(t('home.error'))
      } finally {
        setLoading(false)
      }
    },
    [token, preset, customFrom, customTo, dateBase, memberIds, shopId, channel, t],
  )

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement initial + à chaque changement de filtres
    void reload()
  }, [reload])

  // « Mis à jour il y a Xs » : horloge re-rendue chaque seconde.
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

  return (
    <section className="mx-auto flex max-w-[1200px] flex-col gap-4 p-4 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-semibold leading-7 text-neutral-900 dark:text-neutral-50">{t('home.title')}</h1>
        </div>
        {data ? (
          <p className="text-[12px] tabular-nums text-neutral-400">
            {t('home.updatedAgo', { ago: updatedLabel })}
          </p>
        ) : null}
      </div>

      {/* Filtres sticky */}
      <div className="sticky top-0 z-20 -mx-4 border-b border-neutral-200 bg-white/95 px-4 py-2 backdrop-blur dark:border-neutral-700 dark:bg-neutral-900/95">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1" role="group" aria-label={t('home.period')}>
            {PRESETS.map((p) => (
              <Button
                key={p}
                type="button"
                size="sm"
                variant={preset === p ? 'primary' : 'secondary'}
                onClick={() => setPreset(p)}
              >
                {t(PRESET_KEY[p])}
              </Button>
            ))}
          </div>
          {preset === 'custom' ? (
            <span className="inline-flex items-center gap-1 text-[12px] text-neutral-500">
              {t('home.customFrom')}
              <input type="date" className={SELECT_CLASS} value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} aria-label={t('home.customFrom')} />
              {t('home.customTo')}
              <input type="date" className={SELECT_CLASS} value={customTo} onChange={(e) => setCustomTo(e.target.value)} aria-label={t('home.customTo')} />
            </span>
          ) : null}
          <div className="flex gap-1" role="group" aria-label={t('home.dateBase')}>
            <Button type="button" size="sm" variant={dateBase === 'created' ? 'primary' : 'secondary'} onClick={() => setDateBase('created')}>
              {t('home.dateBase.created')}
            </Button>
            <Button type="button" size="sm" variant={dateBase === 'action' ? 'primary' : 'secondary'} onClick={() => setDateBase('action')}>
              {t('home.dateBase.action')}
            </Button>
          </div>
          {!restricted ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" size="sm" variant="secondary">
                  {t('home.members')} : {memberIds.length === 0 ? t('home.members.all') : t('home.members.selected', { count: memberIds.length })}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-64 overflow-auto">
                {(data?.filtersData.members ?? []).map((m) => (
                  <DropdownMenuCheckboxItem
                    key={m.id}
                    checked={memberIds.includes(m.id)}
                    onCheckedChange={(checked) =>
                      setMemberIds((prev) => (checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)))
                    }
                    onSelect={(e) => e.preventDefault()}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Avatar name={m.name} size="sm" />
                      {m.name}
                    </span>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          <select className={SELECT_CLASS} value={shopId ?? ''} onChange={(e) => setShopId(e.target.value || null)} aria-label={t('home.shop')}>
            <option value="">{t('home.shop.all')}</option>
            {(data?.filtersData.shops ?? []).map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select className={SELECT_CLASS} value={channel ?? ''} onChange={(e) => setChannel(e.target.value || null)} aria-label={t('home.channel')}>
            <option value="">{t('home.channel.all')}</option>
            {(data?.filtersData.channels ?? []).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <Button type="button" size="sm" variant="secondary" onClick={() => void reload()} disabled={loading}>
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} aria-hidden />
            {t('home.refresh')}
          </Button>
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
        <>
          {/* 1. KPI */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <KpiCard label={t('home.kpi.orders')} value={k.orders.value} format={(n) => numFmt.format(Math.round(n))} hint={<span className="inline-flex items-center gap-2">{t('home.kpi.ordersAmount', { amount: moneyLabel(k.ordersAmount.value) })}<DeltaPill delta={k.orders.delta} /></span>} />
            <KpiCard label={t('home.kpi.realOrders')} value={k.realOrders.value} format={(n) => numFmt.format(Math.round(n))} hint={<span className="inline-flex items-center gap-2">{t('home.kpi.duplicatesRemoved', { count: k.duplicatesRemoved })}<DeltaPill delta={k.realOrders.delta} /></span>} />
            <KpiCard label={t('home.kpi.confirmed')} value={k.confirmed.value} format={(n) => numFmt.format(Math.round(n))} hint={<span className="inline-flex items-center gap-2">{t('home.kpi.rateHint', { rate: k.confirmationRate ?? '—' })}<DeltaPill delta={k.confirmed.delta} /></span>} />
            <KpiCard label={t('home.kpi.shipped')} value={k.shipped.value} format={(n) => numFmt.format(Math.round(n))} hint={<DeltaPill delta={k.shipped.delta} />} />
            <KpiCard label={t('home.kpi.delivered')} value={k.delivered.value} format={(n) => numFmt.format(Math.round(n))} hint={<span className="inline-flex items-center gap-2">{t('home.kpi.rateHint', { rate: k.deliveryRate ?? '—' })}<DeltaPill delta={k.delivered.delta} /></span>} />
            <KpiCard label={t('home.kpi.returns')} value={k.returned.value} format={(n) => numFmt.format(Math.round(n))} hint={<span className="inline-flex items-center gap-2">{t('home.kpi.rateHint', { rate: k.returnRate ?? '—' })}<DeltaPill delta={k.returned.delta} invert /></span>} />
            <KpiCard label={t('home.kpi.revenue')} value={k.revenue.value} format={fmtMoney} hint={<DeltaPill delta={k.revenue.delta} />} />
            <KpiCard label={t('home.kpi.collected')} value={k.collected.value} format={fmtMoney} hint={<DeltaPill delta={k.collected.delta} />} />
            <KpiCard label={t('home.kpi.avgBasket')} value={k.avgBasket.value} format={fmtMoney} hint={<DeltaPill delta={k.avgBasket.delta} />} />
            <KpiCard
              label={t('home.kpi.deliveryCostPerSale')}
              value={k.deliveryCostPerSale.value}
              format={fmtMoney}
              hint={
                <span className="inline-flex items-center gap-2">
                  {t('home.kpi.deliveryCostKnown', { count: k.deliveryCostKnown })}
                  {k.deliveryCostEstimated != null && k.deliveryCostEstimated > 0
                    ? ` · ${t('home.kpi.deliveryCostEstimated', { count: k.deliveryCostEstimated })}`
                    : ''}
                  <DeltaPill delta={k.deliveryCostPerSale.delta} invert />
                </span>
              }
            />
          </div>
          <div className="flex flex-wrap gap-2 text-[12px] text-neutral-500 dark:text-neutral-400">
            <span className="rounded-full bg-neutral-100 px-2.5 py-1 dark:bg-neutral-800">{`${t('home.kpi.pending')} : ${numFmt.format(k.pending)} (${t('home.kpi.pendingHint')})`}</span>
            <span className="rounded-full bg-neutral-100 px-2.5 py-1 dark:bg-neutral-800">{`${t('home.kpi.cancelled')} : ${numFmt.format(k.cancelled.value)}`}</span>
          </div>

          {k.orders.value === 0 ? (
            <div className={CARD_CLASS}>
              <EmptyState
                icon={ShoppingCart}
                title={t('home.empty.ordersTitle')}
                description={t('home.empty.ordersDesc')}
                action={<Link to="/app/orders" className={buttonVariants({ variant: 'primary' })}>{t('home.empty.ordersAction')}</Link>}
              />
            </div>
          ) : (
            <>
              {/* 2. Graphiques */}
              <div className="grid gap-3 lg:grid-cols-5">
                <div className={cn(CARD_CLASS, 'lg:col-span-3')}>
                  <SectionTitle>{t('home.chart.revenueTitle')}</SectionTitle>
                  <RevenueChart data={data.series} />
                </div>
                <div className={cn(CARD_CLASS, 'lg:col-span-2')}>
                  <SectionTitle>{t('home.chart.ordersTitle')}</SectionTitle>
                  <OrdersBars data={data.series} labels={{ delivered: t('home.chart.delivered'), cancelled: t('home.chart.cancelled'), other: t('home.chart.other') }} />
                </div>
              </div>

              {/* 3. Taux */}
              <div className={CARD_CLASS}>
                <SectionTitle>{t('home.rates.title')}</SectionTitle>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <RateRing label={t('home.rate.confirmation')} value={data.rates.confirmation.value} num={data.rates.confirmation.num} den={data.rates.confirmation.den} ofLabel={t('home.rate.of.confirmation', { num: data.rates.confirmation.num, den: data.rates.confirmation.den })} color="#fc5a31" />
                  <RateRing label={t('home.rate.delivery')} value={data.rates.delivery.value} num={data.rates.delivery.num} den={data.rates.delivery.den} ofLabel={t('home.rate.of.delivery', { num: data.rates.delivery.num, den: data.rates.delivery.den })} color="#10b981" />
                  <RateRing label={t('home.rate.conversion')} value={data.rates.conversion?.value ?? null} num={data.rates.conversion?.num ?? 0} den={data.rates.conversion?.den ?? 0} ofLabel={t('home.rate.of.conversion', { num: data.rates.conversion?.num ?? 0, den: data.rates.conversion?.den ?? 0 })} color="#2563eb" />
                  <RateRing label={t('home.rate.returns')} value={data.rates.returns.value} num={data.rates.returns.num} den={data.rates.returns.den} ofLabel={t('home.rate.of.returns', { num: data.rates.returns.num, den: data.rates.returns.den })} color="#ef4444" />
                </div>
              </div>
            </>
          )}

          {/* 4. Centre d'appels */}
          <div className={CARD_CLASS}>
            <SectionTitle>{t('home.calls.title')}</SectionTitle>
            {data.calls.total === 0 ? (
              <EmptyState
                icon={PhoneCall}
                title={t('home.empty.callsTitle')}
                description={t('home.empty.callsDesc')}
                action={<Link to="/app/orders/confirmation" className={buttonVariants({ variant: 'primary' })}>{t('home.empty.callsAction')}</Link>}
              />
            ) : (
              <>
                <p className="mb-3 text-[13px] text-neutral-500 dark:text-neutral-400">
                  {t('home.calls.summary', { calls: data.calls.total, orders: data.calls.ordersTreated })}
                </p>
                <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {data.calls.tiles.map((tile) => (
                    <div key={tile.key} className="rounded-lg bg-neutral-50 px-3 py-2 dark:bg-neutral-800/60">
                      <p className="text-[12px] text-neutral-500 dark:text-neutral-400">{t(TILE_KEY[tile.key])}</p>
                      <p className="text-[18px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-50">
                        {numFmt.format(tile.count)} <span className="text-[12px] font-medium text-neutral-400">{`${tile.pct} %`}</span>
                      </p>
                    </div>
                  ))}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-[13px]">
                    <thead>
                      <tr className="border-b border-neutral-200 text-left dark:border-neutral-700">
                        {agentCols.map((col) => (
                          <th key={col.key} className="px-2 py-2 font-medium text-neutral-500 dark:text-neutral-400">
                            <Button type="button" size="sm" variant="ghost" onClick={() => toggleSort(col.key)}>
                              {col.label}
                              {sortKey === col.key ? (
                                sortDir === -1 ? <ArrowDown className="size-3" aria-hidden /> : <ArrowUp className="size-3" aria-hidden />
                              ) : null}
                            </Button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sortedAgents.map((a) => (
                        <tr key={a.userId} className="border-b border-neutral-100 last:border-0 dark:border-neutral-800">
                          <td className="px-2 py-2">
                            <span className="inline-flex items-center gap-2">
                              <Avatar name={a.name} size="sm" />
                              <span className="font-medium text-neutral-800 dark:text-neutral-100">{a.name}</span>
                              {a.tier ? (
                                <span className={cn('rounded-full px-1.5 py-0.5 text-[11px] font-semibold', a.tier === 'gold' ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200' : a.tier === 'silver' ? 'bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-200' : 'bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-200')}>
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
                          <td className="px-2 py-2 tabular-nums">{a.deliveryRateOfConfirmed == null ? '—' : `${a.deliveryRateOfConfirmed} %`}</td>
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
              {/* 5. Logistique */}
              <div className={CARD_CLASS}>
                <SectionTitle>{t('home.logistics.title')}</SectionTitle>
                {data.logistics.length === 0 ? (
                  <EmptyState icon={Truck} title={t('home.empty.logisticsTitle')} description={t('home.empty.logisticsDesc')} />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-[13px]">
                      <thead>
                        <tr className="border-b border-neutral-200 text-left dark:border-neutral-700">
                          {[t('home.logistics.carrier'), t('home.logistics.handed'), t('home.logistics.inProgress'), t('home.logistics.delivered'), t('home.logistics.returned'), t('home.logistics.rate'), t('home.logistics.avgDelay')].map((h) => (
                            <th key={h} className="px-2 py-2 font-medium text-neutral-500 dark:text-neutral-400">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {data.logistics.map((row) => (
                          <tr key={row.carrier} className="border-b border-neutral-100 last:border-0 dark:border-neutral-800">
                            <td className="px-2 py-2 font-medium text-neutral-800 dark:text-neutral-100">
                              {row.carrier === 'internal' ? t('home.logistics.internal') : row.carrier}
                            </td>
                            <td className="px-2 py-2 tabular-nums">{numFmt.format(row.handed)}</td>
                            <td className="px-2 py-2 tabular-nums">{numFmt.format(row.inProgress)}</td>
                            <td className="px-2 py-2 tabular-nums">{numFmt.format(row.delivered)}</td>
                            <td className="px-2 py-2 tabular-nums">{numFmt.format(row.returned)}</td>
                            <td className="px-2 py-2 tabular-nums">{row.deliveryRate == null ? '—' : `${row.deliveryRate} %`}</td>
                            <td className="px-2 py-2 tabular-nums">{row.avgDeliveryHours == null ? '—' : t('home.logistics.hours', { hours: row.avgDeliveryHours })}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* 6. Tops */}
              <div className="grid gap-3 lg:grid-cols-2">
                <div className={CARD_CLASS}>
                  <SectionTitle>{t('home.products.title')}</SectionTitle>
                  {data.topProducts.length === 0 ? (
                    <EmptyState icon={Package} title={t('home.empty.productsTitle')} description={t('home.empty.productsDesc')} />
                  ) : (
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr className="border-b border-neutral-200 text-left dark:border-neutral-700">
                          <th className="px-2 py-2 font-medium text-neutral-500 dark:text-neutral-400">{t('home.products.title')}</th>
                          <th className="px-2 py-2 font-medium text-neutral-500 dark:text-neutral-400">{t('home.products.qty')}</th>
                          <th className="px-2 py-2 font-medium text-neutral-500 dark:text-neutral-400">{t('home.products.revenue')}</th>
                          <th className="px-2 py-2 font-medium text-neutral-500 dark:text-neutral-400">{t('home.products.returnRate')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.topProducts.map((p) => (
                          <tr key={`${p.sku ?? p.title}`} className="border-b border-neutral-100 last:border-0 dark:border-neutral-800">
                            <td className="px-2 py-2 font-medium text-neutral-800 dark:text-neutral-100">{p.title}</td>
                            <td className="px-2 py-2 tabular-nums">{numFmt.format(p.qty)}</td>
                            <td className="px-2 py-2 tabular-nums">{moneyLabel(p.revenue)}</td>
                            <td className="px-2 py-2 tabular-nums">{p.returnRate == null ? '—' : `${p.returnRate} %`}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
                <div className={CARD_CLASS}>
                  <SectionTitle>{t('home.govs.title')}</SectionTitle>
                  <div className="flex flex-col gap-2">
                    {data.topGovernorates.map((g) => (
                      <div key={g.name} className="flex items-center gap-2 text-[13px]">
                        <span className="w-32 shrink-0 truncate text-neutral-700 dark:text-neutral-200">{g.name}</span>
                        <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                          <span className="block h-full rounded-full bg-brand-orange" style={{ width: `${Math.min(100, g.pct)}%` }} />
                        </span>
                        <span className="w-24 shrink-0 whitespace-nowrap text-right tabular-nums text-neutral-500 dark:text-neutral-400">{`${numFmt.format(g.count)} · ${g.pct} %`}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* 7. Clients + équipe */}
              <div className="grid gap-3 lg:grid-cols-2">
                <div className={CARD_CLASS}>
                  <SectionTitle>{t('home.customers.title')}</SectionTitle>
                  <p className="mb-3 text-[13px] text-neutral-500 dark:text-neutral-400">{t('home.customers.total', { count: data.customers.total })}</p>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-neutral-50 px-2 py-3 dark:bg-neutral-800/60">
                      <p className="text-[20px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-50">{numFmt.format(data.customers.new)}</p>
                      <p className="text-[12px] text-neutral-500 dark:text-neutral-400">{t('home.customers.new')}</p>
                    </div>
                    <div className="rounded-lg bg-neutral-50 px-2 py-3 dark:bg-neutral-800/60">
                      <p className="text-[20px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-50">{numFmt.format(data.customers.returning)}</p>
                      <p className="text-[12px] text-neutral-500 dark:text-neutral-400">{t('home.customers.returning')}</p>
                    </div>
                    <div className="rounded-lg bg-neutral-50 px-2 py-3 dark:bg-neutral-800/60">
                      <p className="text-[20px] font-semibold tabular-nums text-neutral-900 dark:text-neutral-50">{data.customers.returnRate == null ? '—' : `${data.customers.returnRate} %`}</p>
                      <p className="text-[12px] text-neutral-500 dark:text-neutral-400">{t('home.customers.returnRate')}</p>
                    </div>
                  </div>
                </div>
                <div className={CARD_CLASS}>
                  <SectionTitle>{t('home.team.title')}</SectionTitle>
                  {data.team.length === 0 ? (
                    <EmptyState icon={Users} title={t('home.empty.teamTitle')} description={t('home.empty.teamDesc')} />
                  ) : (
                    <ul className="flex flex-col divide-y divide-neutral-100 dark:divide-neutral-800">
                      {data.team.map((m) => (
                        <li key={m.userId} className="flex items-center gap-3 py-2">
                          <Avatar
                            name={m.name}
                            size="sm"
                            presence={m.presence === 'ONLINE' ? 'online' : m.presence === 'PAUSE' ? 'pause' : 'offline'}
                          />
                          <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-neutral-800 dark:text-neutral-100">{m.name}</span>
                          <span className="text-[12px] text-neutral-400">
                            {t(PRESENCE_KEY[m.presence] ?? 'home.presence.OFFLINE')}
                          </span>
                          <span className="text-[12px] tabular-nums text-neutral-500 dark:text-neutral-400">{t('home.team.actions', { count: m.actions })}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </section>
  )
}
