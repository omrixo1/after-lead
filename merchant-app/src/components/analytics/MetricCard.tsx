import { useId, useMemo, useState, type CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IconButton,
  RollingNumber,
  surface,
} from '@afterlead/ui'
import { MoreHorizontal } from 'lucide-react'

import type { ChartSeriesDef } from '@/components/charts/chart-export'
import { ChartTooltipContent } from '@/components/charts/ChartTooltip'
import { CHART_COMPARE, CHART_CSS_VARS, CHART_THEME } from '@/components/charts/chart-tokens'
import { ChartRevealClip } from '@/components/charts/ChartRevealClip'
import { chartDatasetKey, svgSafeId, useChartReveal } from '@/components/charts/use-chart-reveal'
import { Tooltip as UiTooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatAnalyticsDeltaChip, resolveAnalyticsDelta } from '@/lib/analytics-delta'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export type MetricSparkPoint = {
  day: string
  value: number | null
  compare?: number | null
}

export type MetricCardProps = {
  title: string
  definition?: string
  value: string | number | null | undefined
  /** Relative delta % from (current − previous) ÷ previous; null → Nouveau / — */
  delta?: number | null
  deltaInvert?: boolean
  /** Numeric current used only for Nouveau vs — when delta is null. */
  deltaBase?: number | null
  /** e.g. « vs 1–30 nov. » */
  compareLabel?: string | null
  series?: MetricSparkPoint[]
  href?: string
  onExport?: () => void
  onHide?: () => void
  loading?: boolean
  className?: string
  rolling?: boolean
}

const CHART_H = 72

function deltaTone(
  delta: number | null | undefined,
  current: number,
  invert: boolean,
  newLabel: string,
): { text: string; className: string } {
  const chip = formatAnalyticsDeltaChip(resolveAnalyticsDelta(delta, current), newLabel)
  if (chip.tone === 'neutral') return { text: chip.text, className: 'text-content-secondary' }
  const good = invert ? chip.tone === 'down' : chip.tone === 'up'
  return {
    text: chip.text,
    className: good ? 'text-[color:var(--chart-delta-up)]' : 'text-[color:var(--chart-delta-down)]',
  }
}

/**
 * Shopify MetricCard — dotted title, 24/500 value + delta + vs-range,
 * fixed 72 px area chart (solid + soft fill / dashed compare), ⋯ menu.
 */
export function MetricCard({
  title,
  definition,
  value,
  delta,
  deltaInvert = false,
  deltaBase,
  compareLabel,
  series,
  href,
  onExport,
  onHide,
  loading,
  className,
  rolling = true,
}: MetricCardProps) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const base =
    deltaBase != null && Number.isFinite(deltaBase)
      ? deltaBase
      : typeof value === 'number' && Number.isFinite(value)
        ? value
        : value != null && value !== '' && value !== '—'
          ? 1
          : 0
  const tone = deltaTone(delta, base, deltaInvert, t('home.delta.new'))
  const empty = value == null || value === ''
  const [hidden, setHidden] = useState(false)
  const clipId = `metric-reveal-${svgSafeId(useId())}`
  const gradientId = `metric-fill-${svgSafeId(useId())}`

  const chartRows = useMemo(() => {
    if (!series?.length) return []
    return series.map((p) => ({
      day: p.day,
      value: p.value,
      compare: p.compare ?? null,
    }))
  }, [series])

  const hasValues = chartRows.some((r) => r.value != null && Number.isFinite(r.value))
  const { run, revealing, morphing } = useChartReveal(
    chartDatasetKey(chartRows, 'day', ['value', 'compare']),
    CHART_THEME.revealSparklineMs,
  )

  const tipSeries: ChartSeriesDef[] = [
    { key: 'value', label: title, color: 'var(--chart-blue)' },
    ...(chartRows.some((p) => p.compare != null)
      ? [{ key: 'compare', label: t('analyticsUi.compare.previous'), color: CHART_COMPARE, comparison: true }]
      : []),
  ]

  if (hidden) return null

  const titleInner = (
    <span
      className={cn(
        'text-label text-content',
        definition && 'cursor-help border-b border-dotted border-content-secondary',
      )}
    >
      {title}
    </span>
  )

  return (
    <div className={cn(surface.card, 'flex h-full flex-col gap-2 p-4', className)}>
      <div className="flex items-start justify-between gap-2">
        {definition ? (
          <UiTooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex max-w-[calc(100%-2rem)]">{titleInner}</span>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-64">
              {definition}
            </TooltipContent>
          </UiTooltip>
        ) : (
          titleInner
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton
              type="button"
              variant="tertiary"
              size="icon-sm"
              label={t('analyticsUi.menu.report')}
              icon={<MoreHorizontal className="size-4" aria-hidden />}
              className="size-7 shrink-0"
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-[11rem]">
            {href ? (
              <DropdownMenuItem onSelect={() => navigate(href)}>
                {t('analyticsUi.menu.report')}
              </DropdownMenuItem>
            ) : null}
            {onExport ? (
              <DropdownMenuItem onSelect={() => onExport()}>{t('analyticsUi.menu.export')}</DropdownMenuItem>
            ) : null}
            <DropdownMenuItem
              onSelect={() => {
                setHidden(true)
                onHide?.()
              }}
            >
              {t('analyticsUi.menu.hide')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        {/* typography-ignore — Shopify MetricCard value 24/500 */}
        <div className="min-h-[28px] text-[24px] font-medium leading-7 tracking-[-0.1px] tabular-nums text-content">
          {loading ? (
            <span className="skeleton-bar inline-block h-5 w-20" aria-hidden />
          ) : empty ? (
            <span className="text-content-secondary">—</span>
          ) : rolling ? (
            <RollingNumber value={value as string | number} />
          ) : (
            value
          )}
        </div>
        {!loading ? (
          <span className={cn('text-delta tabular-nums', tone.className)}>{tone.text}</span>
        ) : null}
        {compareLabel && !loading ? (
          <span className="text-details text-content-secondary">{compareLabel}</span>
        ) : null}
      </div>

      <div
        className={cn('mt-auto w-full', revealing && 'chart-revealing')}
        style={{ height: CHART_H, '--chart-reveal-clip': `url(#${clipId})` } as CSSProperties}
        dir="ltr"
      >
        {loading ? (
          <div className="skeleton-bar h-full w-full rounded-lg" aria-hidden />
        ) : hasValues ? (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartRows} margin={{ top: 4, right: 2, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--chart-blue)" stopOpacity={0.08} />
                  <stop offset="100%" stopColor="var(--chart-blue)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <ChartRevealClip id={clipId} run={run} durationMs={CHART_THEME.revealSparklineMs} />
              <CartesianGrid vertical={false} stroke={CHART_CSS_VARS.grid} strokeWidth={1} />
              <XAxis dataKey="day" hide />
              <YAxis hide domain={['auto', 'auto']} />
              {!revealing ? (
                <Tooltip
                  cursor={{ stroke: CHART_CSS_VARS.crosshair, strokeWidth: 1 }}
                  content={<ChartTooltipContent series={tipSeries} showTotal={false} light />}
                />
              ) : null}
              <Area
                type="monotoneX"
                dataKey="value"
                stroke="none"
                fill={`url(#${gradientId})`}
                isAnimationActive={morphing}
                animationDuration={400}
                connectNulls
              />
              {chartRows.some((p) => p.compare != null) ? (
                <Line
                  type="monotoneX"
                  dataKey="compare"
                  stroke={CHART_COMPARE}
                  strokeWidth={1.5}
                  strokeDasharray={CHART_THEME.compareDash}
                  dot={false}
                  isAnimationActive={morphing}
                  animationDuration={400}
                  connectNulls
                />
              ) : null}
              <Line
                type="monotoneX"
                dataKey="value"
                stroke="var(--chart-blue)"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff', fill: 'var(--chart-blue)' }}
                isAnimationActive={morphing}
                animationDuration={400}
                connectNulls
              />
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-full flex-col justify-end gap-1">
            <div className="h-px w-full bg-surface-border" aria-hidden />
            <p className="text-details text-content-secondary">{t('analyticsUi.noSpark')}</p>
          </div>
        )}
      </div>

      {href ? (
        <Link
          to={href}
          className="text-label mt-1 inline-flex items-center gap-1 text-content-secondary transition-colors hover:text-content"
        >
          {t('analyticsUi.seeReport')}
          <span aria-hidden>→</span>
        </Link>
      ) : null}
    </div>
  )
}
