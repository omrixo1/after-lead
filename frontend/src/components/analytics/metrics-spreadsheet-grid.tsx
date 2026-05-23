import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Banknote,
  CheckCircle2,
  CircleDollarSign,
  Package,
  Percent,
  PieChart,
  RotateCcw,
  ShoppingCart,
  Target,
  TrendingDown,
  TrendingUp,
  Truck,
  UserPlus,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react'

import { getAnalyticsSummary, type AnalyticsSummaryResponse } from '@/lib/analytics-api'
import { cn } from '@/lib/utils'

import { PASTEL } from '@/components/analytics/analytics-dashboard-shared'

function formatPct(rate: number): string {
  return `${(rate * 100).toFixed(1)} %`
}

function formatRoas(v: number): string {
  if (!v) return '—'
  return `×${v.toFixed(2)}`
}

function formatTndSpreadsheet(value: number): string {
  const n = Math.round(value)
  const formatted = Math.abs(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `TND ${n < 0 ? '-' : ''}${formatted}`
}

function formatCountSpreadsheet(value: number): string {
  return Math.round(value).toLocaleString('fr-FR')
}

function formatYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function toIsoRange(fromYmd: string, toYmd: string) {
  const from = new Date(fromYmd + 'T00:00:00')
  const to = new Date(toYmd + 'T23:59:59.999')
  return {
    fromIso: Number.isNaN(from.getTime()) ? undefined : from.toISOString(),
    toIso: Number.isNaN(to.getTime()) ? undefined : to.toISOString(),
  }
}

function useCountUp(value: number, durationMs = 800, enabled = true) {
  const [display, setDisplay] = useState(enabled ? 0 : value)
  const prev = useRef(value)

  useEffect(() => {
    if (!enabled) {
      setDisplay(value)
      return
    }
    const from = prev.current
    const to = value
    prev.current = value
    if (from === to) {
      setDisplay(to)
      return
    }
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs)
      const eased = 1 - (1 - t) ** 3
      setDisplay(from + (to - from) * eased)
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, durationMs, enabled])

  return display
}

type MetricKey =
  | 'totalLeads'
  | 'leadsValue'
  | 'unitsSold'
  | 'cogs'
  | 'confirmedLeads'
  | 'confirmationRate'
  | 'cancellationRate'
  | 'confirmedRevenue'
  | 'deliveredOrders'
  | 'deliveryRate'
  | 'returnRate'
  | 'deliveredRevenue'
  | 'roas'
  | 'aov'
  | 'cac'
  | 'grossMarginPct'

type MetricPastel = keyof typeof PASTEL

type MetricNoticeTone = 'excellent' | 'good' | 'average' | 'poor' | 'critical'

type MetricNotice = { label: string; tone: MetricNoticeTone }

const CARD_ACCENT: Record<MetricPastel, { iconWrap: string; iconColor: string }> = {
  sky: {
    iconWrap: 'bg-indigo-50 dark:bg-indigo-950/40',
    iconColor: 'text-indigo-500 dark:text-indigo-400',
  },
  violet: {
    iconWrap: 'bg-violet-50 dark:bg-violet-950/40',
    iconColor: 'text-violet-500 dark:text-violet-400',
  },
  mint: {
    iconWrap: 'bg-emerald-50 dark:bg-emerald-950/40',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
  },
  amber: {
    iconWrap: 'bg-orange-50 dark:bg-orange-950/40',
    iconColor: 'text-orange-500 dark:text-orange-400',
  },
  rose: {
    iconWrap: 'bg-red-50 dark:bg-red-950/40',
    iconColor: 'text-red-500 dark:text-red-400',
  },
  indigo: {
    iconWrap: 'bg-blue-50 dark:bg-blue-950/40',
    iconColor: 'text-blue-500 dark:text-blue-400',
  },
  peach: {
    iconWrap: 'bg-rose-50 dark:bg-rose-950/40',
    iconColor: 'text-rose-500 dark:text-rose-400',
  },
}

const METRIC_ICONS: Record<MetricKey, ComponentType<{ className?: string }>> = {
  totalLeads: Users,
  leadsValue: CircleDollarSign,
  unitsSold: Package,
  cogs: Wallet,
  confirmedLeads: CheckCircle2,
  confirmationRate: Percent,
  cancellationRate: XCircle,
  confirmedRevenue: Banknote,
  deliveredOrders: Truck,
  deliveryRate: Percent,
  returnRate: RotateCcw,
  deliveredRevenue: TrendingUp,
  roas: Target,
  aov: ShoppingCart,
  cac: UserPlus,
  grossMarginPct: PieChart,
}

function metricHigherIsBetter(metricKey: MetricKey): boolean {
  return !['cancellationRate', 'returnRate', 'cac', 'cogs'].includes(metricKey)
}

function computeTrendDelta(
  trend: number[],
  higherIsBetter: boolean,
): { rawPct: number; isPositive: boolean; hasData: boolean } {
  if (trend.length < 2) return { rawPct: 0, isPositive: true, hasData: false }
  const mid = Math.floor(trend.length / 2)
  const first =
    trend.slice(0, mid).reduce((a, b) => a + b, 0) / Math.max(1, mid)
  const last =
    trend.slice(mid).reduce((a, b) => a + b, 0) / Math.max(1, trend.length - mid)
  if (first === 0 && last === 0) return { rawPct: 0, isPositive: true, hasData: false }
  const rawPct = first > 0 ? ((last - first) / first) * 100 : last > 0 ? 100 : 0
  const isPositive = higherIsBetter ? rawPct >= 0 : rawPct <= 0
  return { rawPct, isPositive, hasData: true }
}

function metricInsight(
  metricKey: MetricKey,
  value: number,
  summary: AnalyticsSummaryResponse,
  notice: MetricNotice,
): string | null {
  if (notice.label === '—' || notice.label.startsWith('Stable')) return null
  switch (metricKey) {
    case 'roas':
      return summary.beRoas > 0
        ? `${formatRoas(value)} · objectif ${formatRoas(summary.beRoas)}`
        : null
    case 'grossMarginPct':
      return `${formatPct(value)} marge · ${notice.label}`
    case 'confirmationRate':
    case 'deliveryRate':
      return `${formatPct(value)} · ${notice.label}`
    default:
      return notice.tone === 'excellent' || notice.tone === 'good' ? notice.label : null
  }
}

function metricValueFromSummary(metricKey: MetricKey, s: AnalyticsSummaryResponse): number {
  switch (metricKey) {
    case 'totalLeads':
      return s.totalLeads
    case 'leadsValue':
      return s.leadsValue
    case 'unitsSold':
      return s.unitsSold
    case 'cogs':
      return s.cogs
    case 'confirmedLeads':
      return s.confirmedLeads
    case 'confirmationRate':
      return s.confirmationRate
    case 'cancellationRate':
      return s.cancellationRate
    case 'confirmedRevenue':
      return s.confirmedRevenue
    case 'deliveredOrders':
      return s.deliveredOrders
    case 'deliveryRate':
      return s.deliveryRate
    case 'returnRate':
      return s.returnRate
    case 'deliveredRevenue':
      return s.deliveredRevenue
    case 'roas':
      return s.roas
    case 'aov':
      return s.aov
    case 'cac':
      return s.cac
    case 'grossMarginPct':
      return s.grossMarginPct
  }
}

function noticeFromScore(score: number, higherIsBetter: boolean): MetricNotice {
  const s = higherIsBetter ? score : 1 - score
  if (s >= 0.85) return { label: 'Excellent', tone: 'excellent' }
  if (s >= 0.65) return { label: 'Bon', tone: 'good' }
  if (s >= 0.45) return { label: 'Moyen', tone: 'average' }
  if (s >= 0.25) return { label: 'Faible', tone: 'poor' }
  return { label: 'Critique', tone: 'critical' }
}

function evaluateMetricNotice(
  metricKey: MetricKey,
  value: number,
  summary: AnalyticsSummaryResponse,
  trend: number[],
): MetricNotice {
  switch (metricKey) {
    case 'confirmationRate':
      return noticeFromScore(value, true)
    case 'deliveryRate':
      return noticeFromScore(value, true)
    case 'returnRate':
      return noticeFromScore(1 - value, true)
    case 'cancellationRate':
      return noticeFromScore(1 - value, true)
    case 'grossMarginPct':
      return noticeFromScore(Math.min(1, value / 0.5), true)
    case 'roas': {
      if (value >= summary.beRoas * 1.2) return { label: 'Excellent', tone: 'excellent' }
      if (value >= summary.beRoas) return { label: 'Bon', tone: 'good' }
      if (value >= summary.beRoas * 0.7) return { label: 'Moyen', tone: 'average' }
      if (value >= summary.beRoas * 0.4) return { label: 'Faible', tone: 'poor' }
      return { label: 'Critique', tone: 'critical' }
    }
    case 'cac': {
      const ratio = summary.aov > 0 ? value / summary.aov : 1
      return noticeFromScore(1 - Math.min(1, ratio), true)
    }
    case 'cogs': {
      const ratio = summary.deliveredRevenue > 0 ? value / summary.deliveredRevenue : 0.5
      return noticeFromScore(1 - Math.min(1, ratio), true)
    }
    default:
      break
  }

  if (trend.length >= 2) {
    const first = trend.slice(0, Math.ceil(trend.length / 2)).reduce((a, b) => a + b, 0)
    const last = trend.slice(Math.floor(trend.length / 2)).reduce((a, b) => a + b, 0)
    const delta = first > 0 ? (last - first) / first : last > 0 ? 1 : 0
    const higherIsBetter = !['cancellationRate', 'returnRate', 'cac', 'cogs'].includes(metricKey)
    const signed = higherIsBetter ? delta : -delta
    if (signed >= 0.15) return { label: 'En hausse', tone: 'excellent' }
    if (signed >= 0.03) return { label: 'Stable +', tone: 'good' }
    if (signed >= -0.03) return { label: 'Stable', tone: 'average' }
    if (signed >= -0.15) return { label: 'En baisse', tone: 'poor' }
    return { label: 'Critique', tone: 'critical' }
  }

  return { label: '—', tone: 'average' }
}

function periodBuckets(fromYmd: string, toYmd: string, count = 6): { from: string; to: string }[] {
  const from = new Date(fromYmd + 'T00:00:00')
  const to = new Date(toYmd + 'T23:59:59.999')
  const totalMs = to.getTime() - from.getTime()
  if (totalMs <= 0 || Number.isNaN(totalMs)) return [{ from: fromYmd, to: toYmd }]
  const buckets: { from: string; to: string }[] = []
  const step = totalMs / count
  for (let i = 0; i < count; i++) {
    const bStart = new Date(from.getTime() + step * i)
    const bEnd = i === count - 1 ? to : new Date(from.getTime() + step * (i + 1) - 1)
    buckets.push({ from: formatYmd(bStart), to: formatYmd(bEnd) })
  }
  return buckets
}

type SpreadsheetMetric = {
  metricKey: MetricKey
  title: string
  subtitle: string
  value: number
  format: (n: number) => string
  pastel: MetricPastel
}

function AnimatedNumber({
  value,
  format,
  className,
  enabled = true,
}: {
  value: number
  format: (n: number) => string
  className?: string
  enabled?: boolean
}) {
  const n = useCountUp(value, 800, enabled)
  return <span className={className}>{format(n)}</span>
}

function SpreadsheetMetricCard({
  title,
  subtitle,
  value,
  format,
  pastel,
  animateReady,
  notice,
  trend,
  metricKey,
  summary,
}: SpreadsheetMetric & {
  animateReady: boolean
  notice: MetricNotice
  trend: number[]
  summary: AnalyticsSummaryResponse
}) {
  const theme = CARD_ACCENT[pastel]
  const Icon = METRIC_ICONS[metricKey]
  const higherIsBetter = metricHigherIsBetter(metricKey)
  const trendDelta = computeTrendDelta(trend, higherIsBetter)
  const insight = metricInsight(metricKey, value, summary, notice)

  return (
    <article
      aria-label={`${title} — ${subtitle}`}
      className={cn(
        'flex flex-col overflow-hidden rounded-2xl border border-[#E8ECF0] bg-white p-4',
        'shadow-[0_1px_4px_rgba(15,23,42,0.06)] transition-shadow hover:shadow-[0_4px_14px_rgba(15,23,42,0.08)]',
        'dark:border-border dark:bg-card',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#94A3B8] dark:text-muted-foreground">
          {title}
        </p>
        <span
          className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-lg',
            theme.iconWrap,
          )}
        >
          <Icon className={cn('size-4', theme.iconColor)} aria-hidden />
        </span>
      </div>

      <AnimatedNumber
        value={value}
        format={format}
        enabled={animateReady}
        className="mt-3 text-left text-[1.65rem] font-bold leading-none tabular-nums tracking-tight text-[var(--brand-black)] dark:text-[var(--brand-white)]"
      />

      {trendDelta.hasData ? (
        <div className="mt-2 flex flex-wrap items-center gap-1 text-xs">
          {trendDelta.isPositive ? (
            <TrendingUp className="size-3.5 shrink-0 text-emerald-500" aria-hidden />
          ) : (
            <TrendingDown className="size-3.5 shrink-0 text-red-500" aria-hidden />
          )}
          <span
            className={cn(
              'font-semibold tabular-nums',
              trendDelta.isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400',
            )}
          >
            {trendDelta.rawPct >= 0 ? '+' : ''}
            {trendDelta.rawPct.toFixed(1)}%
          </span>
          <span className="text-[#94A3B8] dark:text-muted-foreground">vs début période</span>
        </div>
      ) : null}

      {insight ? (
        <p className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{insight}</span>
        </p>
      ) : null}
    </article>
  )
}

function buildSpreadsheetMetrics(summary: AnalyticsSummaryResponse): SpreadsheetMetric[] {
  return [
    {
      metricKey: 'totalLeads',
      title: 'Total leads',
      subtitle: 'Commandes créées sur la période',
      value: summary.totalLeads,
      format: formatCountSpreadsheet,
      pastel: 'sky',
    },
    {
      metricKey: 'leadsValue',
      title: 'Valeur leads',
      subtitle: 'Valeur totale des leads',
      value: summary.leadsValue,
      format: formatTndSpreadsheet,
      pastel: 'violet',
    },
    {
      metricKey: 'unitsSold',
      title: 'Unités vendues',
      subtitle: 'Quantité totale vendue',
      value: summary.unitsSold,
      format: formatCountSpreadsheet,
      pastel: 'peach',
    },
    {
      metricKey: 'cogs',
      title: 'COGS',
      subtitle: 'Coût des unités vendues',
      value: summary.cogs,
      format: formatTndSpreadsheet,
      pastel: 'rose',
    },
    {
      metricKey: 'confirmedLeads',
      title: 'Leads confirmés',
      subtitle: 'Commandes confirmées',
      value: summary.confirmedLeads,
      format: formatCountSpreadsheet,
      pastel: 'mint',
    },
    {
      metricKey: 'confirmationRate',
      title: 'Taux confirmation',
      subtitle: 'Confirmés / total',
      value: summary.confirmationRate,
      format: (n) => formatPct(n),
      pastel: 'mint',
    },
    {
      metricKey: 'cancellationRate',
      title: 'Taux annulation',
      subtitle: 'Annulés / total',
      value: summary.cancellationRate,
      format: (n) => formatPct(n),
      pastel: 'rose',
    },
    {
      metricKey: 'confirmedRevenue',
      title: 'Revenu confirmé',
      subtitle: 'Valeur des leads confirmés',
      value: summary.confirmedRevenue,
      format: formatTndSpreadsheet,
      pastel: 'amber',
    },
    {
      metricKey: 'deliveredOrders',
      title: 'Commandes livrées',
      subtitle: 'Total livré sur la période',
      value: summary.deliveredOrders,
      format: formatCountSpreadsheet,
      pastel: 'mint',
    },
    {
      metricKey: 'deliveryRate',
      title: 'Taux livraison',
      subtitle: 'Livrés / confirmés',
      value: summary.deliveryRate,
      format: (n) => formatPct(n),
      pastel: 'mint',
    },
    {
      metricKey: 'returnRate',
      title: 'Taux retour',
      subtitle: 'Retours / confirmés',
      value: summary.returnRate,
      format: (n) => formatPct(n),
      pastel: 'rose',
    },
    {
      metricKey: 'deliveredRevenue',
      title: 'Revenu livré',
      subtitle: 'Valeur des commandes livrées',
      value: summary.deliveredRevenue,
      format: formatTndSpreadsheet,
      pastel: 'amber',
    },
    {
      metricKey: 'roas',
      title: 'ROAS',
      subtitle: 'Retour sur dépenses pub',
      value: summary.roas,
      format: formatRoas,
      pastel: 'indigo',
    },
    {
      metricKey: 'aov',
      title: 'AOV',
      subtitle: 'Panier moyen',
      value: summary.aov,
      format: formatTndSpreadsheet,
      pastel: 'peach',
    },
    {
      metricKey: 'cac',
      title: 'CAC',
      subtitle: 'Coût d’acquisition client',
      value: summary.cac,
      format: formatTndSpreadsheet,
      pastel: 'rose',
    },
    {
      metricKey: 'grossMarginPct',
      title: 'Marge brute %',
      subtitle: 'Marge sur revenu livré',
      value: summary.grossMarginPct,
      format: (n) => formatPct(n),
      pastel: 'indigo',
    },
  ]
}

export function MetricsSpreadsheetGrid({
  summary,
  animateReady,
  token,
  periodFrom,
  periodTo,
  channelIntegrationId,
  adSpend,
}: {
  summary: AnalyticsSummaryResponse
  animateReady: boolean
  token: string
  periodFrom: string
  periodTo: string
  channelIntegrationId: string
  adSpend: number
}) {
  const metrics = buildSpreadsheetMetrics(summary)

  const trendQ = useQuery({
    queryKey: ['analytics', 'metric-trends', periodFrom, periodTo, channelIntegrationId, adSpend],
    queryFn: async () => {
      const buckets = periodBuckets(periodFrom, periodTo, 6)
      return Promise.all(
        buckets.map((b) => {
          const range = toIsoRange(b.from, b.to)
          return getAnalyticsSummary(token, {
            channelIntegrationId: channelIntegrationId || undefined,
            from: range.fromIso,
            to: range.toIso,
            adSpend,
          })
        }),
      )
    },
    staleTime: 60_000,
  })

  const trendByKey = useMemo(() => {
    const rows = trendQ.data ?? []
    const map = new Map<MetricKey, number[]>()
    for (const metric of metrics) {
      map.set(
        metric.metricKey,
        rows.map((row) => metricValueFromSummary(metric.metricKey, row)),
      )
    }
    return map
  }, [trendQ.data, metrics])

  return (
    <div className="space-y-3 md:space-y-4">
      {[0, 1, 2, 3].map((rowIndex) => (
        <div key={rowIndex} className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          {metrics.slice(rowIndex * 4, rowIndex * 4 + 4).map((metric) => {
            const trend = trendByKey.get(metric.metricKey) ?? []
            const notice = evaluateMetricNotice(metric.metricKey, metric.value, summary, trend)
            return (
              <SpreadsheetMetricCard
                key={metric.metricKey}
                {...metric}
                animateReady={animateReady}
                notice={notice}
                trend={trend}
                summary={summary}
              />
            )
          })}
        </div>
      ))}
    </div>
  )
}
