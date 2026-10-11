import { memo, useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  CheckCircle2,
  Clock,
  Percent,
  Phone,
  Target,
  TrendingDown,
  TrendingUp,
  Truck,
  Wallet,
  Zap,
} from 'lucide-react'

import {
  KPI_CARD_HOVER_SHELL,
  KPI_ROW_THEMES,
  type KpiRowTheme,
} from '@/components/analytics/analytics-dashboard-shared'
import {
  KpiMetricSparklineArea,
  KpiMetricSparklineSkeleton,
} from '@/components/analytics/kpi-metric-sparkline-area'
import { ApiError } from '@/lib/api'
import type { AnalyticsFulfillmentBreakdownRow } from '@/lib/analytics-api'
import {
  getConfirmationKpiTrends,
  type DashboardConfirmationKpis,
} from '@/lib/dashboard-confirmation-kpis-api'
import { cn } from '@/lib/utils'

type ConfirmationMetricKey =
  | 'globalConfirmationRate'
  | 'absoluteConfirmationRate'
  | 'globalDeliveryRate'
  | 'absoluteDeliveryRate'
  | 'globalConversionRate'
  | 'avgFirstAttemptMinutes'
  | 'avgLeadToDeliveredHours'
  | 'orderCostsTotal'
  | 'speedUnder15m'
  | 'speedUnder1h'
  | 'speedUnder3h'
  | 'speedOver3h'

type MetricNoticeTone = 'excellent' | 'good' | 'average' | 'poor' | 'critical'

type MetricNotice = { label: string; tone: MetricNoticeTone }

type SpreadsheetMetric = {
  metricKey: ConfirmationMetricKey
  title: string
  subtitle: string
  value: number
  format: (n: number) => string
  unavailable?: boolean
  displayOverride?: string
}

const METRIC_ICONS: Record<ConfirmationMetricKey, ComponentType<{ className?: string }>> = {
  globalConfirmationRate: Percent,
  absoluteConfirmationRate: CheckCircle2,
  globalDeliveryRate: Truck,
  absoluteDeliveryRate: Truck,
  globalConversionRate: Target,
  avgFirstAttemptMinutes: Phone,
  avgLeadToDeliveredHours: Clock,
  orderCostsTotal: Wallet,
  speedUnder15m: Zap,
  speedUnder1h: Zap,
  speedUnder3h: Zap,
  speedOver3h: Zap,
}

function formatPct(rate: number): string {
  return `${(rate * 100).toFixed(1)} %`
}

function formatCount(value: number): string {
  return Math.round(value).toLocaleString('fr-FR')
}

function formatMinutes(m: number): string {
  if (m < 60) return `${Math.round(m)} min`
  const h = Math.floor(m / 60)
  const rest = Math.round(m % 60)
  return rest > 0 ? `${h} h ${rest} min` : `${h} h`
}

function formatHours(h: number): string {
  if (h < 24) return `${h.toFixed(1)} h`
  return `${(h / 24).toFixed(1)} j`
}

function formatTnd(n: number): string {
  return `${n.toLocaleString('fr-FR', { maximumFractionDigits: 3 })} TND`
}

function metricHigherIsBetter(metricKey: ConfirmationMetricKey): boolean {
  return !['avgFirstAttemptMinutes', 'avgLeadToDeliveredHours', 'speedOver3h'].includes(metricKey)
}

function metricValueFromKpis(metricKey: ConfirmationMetricKey, k: DashboardConfirmationKpis): number {
  switch (metricKey) {
    case 'globalConfirmationRate':
      return k.globalConfirmationRate ?? 0
    case 'absoluteConfirmationRate':
      return k.absoluteConfirmationRate ?? 0
    case 'globalDeliveryRate':
      return k.globalDeliveryRate ?? 0
    case 'absoluteDeliveryRate':
      return k.absoluteDeliveryRate ?? 0
    case 'globalConversionRate':
      return k.globalConversionRate ?? 0
    case 'avgFirstAttemptMinutes':
      return k.avgFirstAttemptMinutes ?? 0
    case 'avgLeadToDeliveredHours':
      return k.avgLeadToDeliveredHours ?? 0
    case 'orderCostsTotal':
      return k.orderCosts.totalCostTnd
    case 'speedUnder15m':
      return k.firstAttemptSpeedBuckets.under15m
    case 'speedUnder1h':
      return k.firstAttemptSpeedBuckets.under1h
    case 'speedUnder3h':
      return k.firstAttemptSpeedBuckets.under3h
    case 'speedOver3h':
      return k.firstAttemptSpeedBuckets.over3h
  }
}

function buildConfirmationMetrics(data: DashboardConfirmationKpis): SpreadsheetMetric[] {
  const b = data.firstAttemptSpeedBuckets
  const bucketTotal = b.under15m + b.under1h + b.under3h + b.over3h

  return [
    {
      metricKey: 'globalConfirmationRate',
      title: 'Taux confirmation',
      subtitle: `${data.confirmedCount.toLocaleString('fr-FR')} confirmées / ${data.totalLeads.toLocaleString('fr-FR')} leads`,
      value: data.globalConfirmationRate ?? 0,
      format: formatPct,
      unavailable: data.globalConfirmationRate == null,
      displayOverride: 'N/A',
    },
    {
      metricKey: 'absoluteConfirmationRate',
      title: 'Confirm. absolu',
      subtitle: 'Confirmées / (confirmées + annulées)',
      value: data.absoluteConfirmationRate ?? 0,
      format: formatPct,
      unavailable: data.absoluteConfirmationRate == null,
      displayOverride: 'N/A',
    },
    {
      metricKey: 'globalDeliveryRate',
      title: 'Taux livraison',
      subtitle: `${data.deliveredCount.toLocaleString('fr-FR')} livrées / confirmées`,
      value: data.globalDeliveryRate ?? 0,
      format: formatPct,
      unavailable: data.globalDeliveryRate == null,
      displayOverride: 'N/A',
    },
    {
      metricKey: 'absoluteDeliveryRate',
      title: 'Livraison absolue',
      subtitle: 'Livrées / (livrées + retours)',
      value: data.absoluteDeliveryRate ?? 0,
      format: formatPct,
      unavailable: data.absoluteDeliveryRate == null,
      displayOverride: 'N/A',
    },
    {
      metricKey: 'globalConversionRate',
      title: 'Conversion globale',
      subtitle: 'Livrées / total leads',
      value: data.globalConversionRate ?? 0,
      format: formatPct,
      unavailable: data.globalConversionRate == null,
      displayOverride: 'N/A',
    },
    {
      metricKey: 'avgFirstAttemptMinutes',
      title: '1ʳᵉ tentative',
      subtitle:
        data.firstAttemptSampleSize > 0
          ? `${data.firstAttemptSampleSize.toLocaleString('fr-FR')} appels horodatés`
          : 'Aucun appel sur la période',
      value: data.avgFirstAttemptMinutes ?? 0,
      format: formatMinutes,
      unavailable: data.avgFirstAttemptMinutes == null,
      displayOverride: 'N/A',
    },
    {
      metricKey: 'avgLeadToDeliveredHours',
      title: 'Lead → livré',
      subtitle:
        data.leadToDeliveredSampleSize > 0
          ? `${data.leadToDeliveredSampleSize.toLocaleString('fr-FR')} livraisons clôturées`
          : 'Aucune livraison Pack & Pick',
      value: data.avgLeadToDeliveredHours ?? 0,
      format: formatHours,
      unavailable: data.avgLeadToDeliveredHours == null,
      displayOverride: 'N/A',
    },
    {
      metricKey: 'orderCostsTotal',
      title: 'Coûts commande',
      subtitle: `Logistique · confirm. · retours`,
      value: data.orderCosts.totalCostTnd,
      format: formatTnd,
    },
    {
      metricKey: 'speedUnder15m',
      title: 'Appel < 15 min',
      subtitle: bucketTotal > 0 ? `${((b.under15m / bucketTotal) * 100).toFixed(0)} % des appels` : 'Vitesse 1ʳᵉ tentative',
      value: b.under15m,
      format: formatCount,
    },
    {
      metricKey: 'speedUnder1h',
      title: 'Appel < 1 h',
      subtitle: bucketTotal > 0 ? `${((b.under1h / bucketTotal) * 100).toFixed(0)} % des appels` : '—',
      value: b.under1h,
      format: formatCount,
    },
    {
      metricKey: 'speedUnder3h',
      title: 'Appel < 3 h',
      subtitle: bucketTotal > 0 ? `${((b.under3h / bucketTotal) * 100).toFixed(0)} % des appels` : '—',
      value: b.under3h,
      format: formatCount,
    },
    {
      metricKey: 'speedOver3h',
      title: 'Appel > 3 h',
      subtitle: bucketTotal > 0 ? `${((b.over3h / bucketTotal) * 100).toFixed(0)} % des appels` : '—',
      value: b.over3h,
      format: formatCount,
    },
  ]
}

function noticeFromScore(score: number, higherIsBetter: boolean): MetricNotice {
  const s = higherIsBetter ? score : 1 - score
  if (s >= 0.85) return { label: 'Excellent', tone: 'excellent' }
  if (s >= 0.65) return { label: 'Bon', tone: 'good' }
  if (s >= 0.45) return { label: 'Moyen', tone: 'average' }
  if (s >= 0.25) return { label: 'Faible', tone: 'poor' }
  return { label: 'Critique', tone: 'critical' }
}

function evaluateConfirmationNotice(
  metricKey: ConfirmationMetricKey,
  value: number,
  data: DashboardConfirmationKpis,
): MetricNotice {
  if (
    [
      'globalConfirmationRate',
      'absoluteConfirmationRate',
      'globalDeliveryRate',
      'absoluteDeliveryRate',
      'globalConversionRate',
    ].includes(metricKey)
  ) {
    const raw = metricValueFromKpis(metricKey, data)
    if (metricKey.includes('Rate') && (data.totalLeads === 0 || data.confirmedCount === 0)) {
      return { label: '—', tone: 'average' }
    }
    return noticeFromScore(raw, metricHigherIsBetter(metricKey))
  }
  if (metricKey === 'orderCostsTotal') {
    return value > 0 ? { label: 'Coûts renseignés', tone: 'good' } : { label: '—', tone: 'average' }
  }
  if (metricKey.startsWith('speed')) {
    const total =
      data.firstAttemptSpeedBuckets.under15m +
      data.firstAttemptSpeedBuckets.under1h +
      data.firstAttemptSpeedBuckets.under3h +
      data.firstAttemptSpeedBuckets.over3h
    if (total === 0) return { label: '—', tone: 'average' }
    if (metricKey === 'speedUnder15m') return { label: 'Rapide', tone: 'excellent' }
    if (metricKey === 'speedOver3h') return { label: 'Lent', tone: 'poor' }
    return { label: '—', tone: 'average' }
  }
  return { label: '—', tone: 'average' }
}

const TREND_NA_THRESHOLD_PCT = 300
const TREND_NA_TOOLTIP = 'Données insuffisantes pour la tendance'

type TrendDelta = {
  rawPct: number
  isPositive: boolean
  hasData: boolean
  insufficientData: boolean
  displayText: string
}

function computeTrendDelta(trend: number[], higherIsBetter: boolean): TrendDelta {
  if (trend.length < 2) {
    return { rawPct: 0, isPositive: true, hasData: false, insufficientData: false, displayText: '' }
  }
  const mid = Math.floor(trend.length / 2)
  const first =
    trend.slice(0, mid).reduce((a, b) => a + b, 0) / Math.max(1, mid)
  const last =
    trend.slice(mid).reduce((a, b) => a + b, 0) / Math.max(1, trend.length - mid)
  if (first === 0 && last === 0) {
    return { rawPct: 0, isPositive: true, hasData: false, insufficientData: false, displayText: '' }
  }
  const rawPct = first > 0 ? ((last - first) / first) * 100 : last > 0 ? 100 : 0
  const isPositive = higherIsBetter ? rawPct >= 0 : rawPct <= 0
  const insufficientData = Math.abs(rawPct) > TREND_NA_THRESHOLD_PCT
  const displayText = insufficientData
    ? 'N/A'
    : `${rawPct >= 0 ? '+' : ''}${rawPct.toFixed(1)}%`
  return { rawPct, isPositive, hasData: true, insufficientData, displayText }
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

const ConfirmationKpiCard = memo(function ConfirmationKpiCard({
  metricKey,
  title,
  subtitle,
  value,
  format,
  unavailable,
  displayOverride,
  rowTheme,
  animateReady,
  notice,
  trend,
  trendLoading,
}: SpreadsheetMetric & {
  rowTheme: KpiRowTheme
  animateReady: boolean
  notice: MetricNotice
  trend: number[]
  trendLoading?: boolean
}) {
  const Icon = METRIC_ICONS[metricKey]
  const higherIsBetter = metricHigherIsBetter(metricKey)
  const trendDelta = computeTrendDelta(trend, higherIsBetter)
  const showSparkline = trend.length >= 2 || trendLoading
  const showInsight = notice.label !== '—' && !notice.label.startsWith('Stable')

  return (
    <div className={KPI_CARD_HOVER_SHELL}>
      <article
        aria-label={`${title} — ${subtitle}`}
        className={cn('flex h-full flex-col rounded-2xl border p-4', rowTheme.card)}
      >
        <div className="relative z-[1] flex flex-col">
          <div className="flex items-start justify-between gap-2">
            <p
              className={cn(
                'min-w-0 flex-1 text-[10px] font-semibold uppercase tracking-[0.1em]',
                rowTheme.label,
              )}
            >
              {title}
            </p>
            <div className="flex shrink-0 items-start gap-2">
              {showSparkline ? (
                <div className="w-[4.75rem] pt-0.5">
                  {trend.length >= 2 ? (
                    <KpiMetricSparklineArea
                      data={trend}
                      stroke={rowTheme.chartStroke}
                      positive={trendDelta.isPositive}
                    />
                  ) : (
                    <KpiMetricSparklineSkeleton />
                  )}
                </div>
              ) : null}
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-lg',
                  rowTheme.iconWrap,
                )}
              >
                <Icon className={cn('size-4', rowTheme.iconColor)} aria-hidden />
              </span>
            </div>
          </div>

          {unavailable && displayOverride ? (
            <p className="mt-3 text-left text-[1.65rem] font-bold leading-none tabular-nums tracking-tight text-muted-foreground">
              {displayOverride}
            </p>
          ) : (
            <AnimatedNumber
              value={value}
              format={format}
              enabled={animateReady}
              className="mt-3 block text-left text-[1.65rem] font-bold leading-none tabular-nums tracking-tight text-[var(--brand-black)] dark:text-[var(--brand-white)]"
            />
          )}

          <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">{subtitle}</p>

          {trendDelta.hasData ? (
            <div className="mt-2 flex flex-wrap items-center gap-1 text-xs">
              {!trendDelta.insufficientData ? (
                trendDelta.isPositive ? (
                  <TrendingUp className="size-3.5 shrink-0 text-emerald-500" aria-hidden />
                ) : (
                  <TrendingDown className="size-3.5 shrink-0 text-red-500" aria-hidden />
                )
              ) : null}
              <span
                className={cn(
                  'font-semibold tabular-nums',
                  trendDelta.insufficientData
                    ? 'text-muted-foreground'
                    : trendDelta.isPositive
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400',
                )}
                title={trendDelta.insufficientData ? TREND_NA_TOOLTIP : undefined}
              >
                {trendDelta.displayText}
              </span>
              <span className="text-[#94A3B8] dark:text-muted-foreground">vs début période</span>
            </div>
          ) : null}

          {showInsight ? (
            <p className={cn('mt-1.5 flex items-center gap-1 text-[11px] font-medium', rowTheme.insight)}>
              <CheckCircle2 className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{notice.label}</span>
            </p>
          ) : null}
        </div>
      </article>
    </div>
  )
})

export type ConfirmationKpisMetricsGridProps = {
  data: DashboardConfirmationKpis
  animateReady: boolean
  token: string
  fromIso?: string
  toIso?: string
  scope: 'interne' | 'externe'
  channelIntegrationId?: string
  agentUserId?: string
  fulfillmentType?: AnalyticsFulfillmentBreakdownRow['type']
}

export function ConfirmationKpisMetricsGrid({
  data,
  animateReady,
  token,
  fromIso,
  toIso,
  scope,
  channelIntegrationId,
  agentUserId,
  fulfillmentType,
}: ConfirmationKpisMetricsGridProps) {
  const metrics = useMemo(() => buildConfirmationMetrics(data), [data])

  const trendQ = useQuery({
    queryKey: [
      'confirmation-kpi-trends',
      scope,
      fromIso,
      toIso,
      channelIntegrationId,
      agentUserId,
      fulfillmentType,
    ],
    queryFn: () =>
      getConfirmationKpiTrends(token, {
        scope,
        from: fromIso,
        to: toIso,
        buckets: 6,
        channelIntegrationId,
        agentUserId,
        fulfillmentType,
      }),
    enabled: Boolean(token && fromIso && toIso),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: (failureCount, error) => {
      if (error instanceof ApiError && error.status === 429) return false
      return failureCount < 1
    },
  })

  const trendByKey = useMemo(() => {
    const rows = trendQ.data?.buckets ?? []
    const map = new Map<ConfirmationMetricKey, number[]>()
    for (const metric of metrics) {
      map.set(
        metric.metricKey,
        rows.map((row) => metricValueFromKpis(metric.metricKey, row)),
      )
    }
    return map
  }, [metrics, trendQ.data])

  const noticesByKey = useMemo(() => {
    const map = new Map<ConfirmationMetricKey, MetricNotice>()
    for (const metric of metrics) {
      map.set(metric.metricKey, evaluateConfirmationNotice(metric.metricKey, metric.value, data))
    }
    return map
  }, [metrics, data])

  const rowCount = Math.ceil(metrics.length / 4)
  const sparklinesUnavailable =
    trendQ.error instanceof ApiError && trendQ.error.status === 429

  return (
    <div className="space-y-3 md:space-y-4">
      {sparklinesUnavailable ? (
        <p className="text-xs text-muted-foreground" role="status">
          Tendances temporairement indisponibles. Les indicateurs restent à jour.
        </p>
      ) : null}
      {data.totalLeads === 0 ? (
        <div
          className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-6 text-center dark:border-border dark:bg-muted/20"
          role="status"
        >
          <p className="text-sm font-medium text-[#1F2937] dark:text-foreground">
            Aucun lead sur cette période
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Élargissez la plage de dates ou changez de boutique / filtres.
          </p>
        </div>
      ) : null}
      {Array.from({ length: rowCount }, (_, rowIndex) => {
        const rowTheme = KPI_ROW_THEMES[rowIndex % KPI_ROW_THEMES.length]!
        return (
          <div
            key={rowIndex}
            className="grid grid-cols-2 gap-3 py-1.5 md:grid-cols-4 md:gap-4"
          >
            {metrics.slice(rowIndex * 4, rowIndex * 4 + 4).map((metric) => (
              <ConfirmationKpiCard
                key={metric.metricKey}
                {...metric}
                rowTheme={rowTheme}
                animateReady={animateReady}
                notice={noticesByKey.get(metric.metricKey) ?? { label: '—', tone: 'average' }}
                trend={trendByKey.get(metric.metricKey) ?? []}
                trendLoading={trendQ.isLoading && !sparklinesUnavailable}
              />
            ))}
          </div>
        )
      })}
    </div>
  )
}
