import { Link } from 'react-router-dom'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { RollingNumber, surface } from '@afterlead/ui'

import type { ChartSeriesDef } from '@/components/charts/chart-export'
import { ChartTooltipContent } from '@/components/charts/ChartTooltip'
import { CHART_COMPARE, CHART_CSS_VARS, CHART_THEME } from '@/components/charts/chart-tokens'
import { Tooltip as UiTooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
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
  /** Displayed value; `null` / undefined → muted em dash (never a fake 0). */
  value: string | number | null | undefined
  delta?: number | null
  /** When true, ↑ is red (gap, returns…). */
  deltaInvert?: boolean
  series?: MetricSparkPoint[]
  href?: string
  linkLabel?: string
  loading?: boolean
  className?: string
  /** Money / count formatting is left to the caller (value already formatted or numeric for RollingNumber). */
  rolling?: boolean
}

function deltaTone(delta: number | null | undefined, invert: boolean): { text: string; className: string } {
  if (delta == null || !Number.isFinite(delta)) {
    return { text: '—', className: 'text-content-secondary' }
  }
  if (delta === 0) return { text: '0 %', className: 'text-content-secondary' }
  const up = delta > 0
  const good = invert ? !up : up
  return {
    text: `${up ? '↑' : '↓'} ${Math.abs(delta)} %`,
    className: good ? 'text-[color:var(--chart-delta-up)]' : 'text-[color:var(--chart-delta-down)]',
  }
}

/**
 * Shopify-style metric tile: dotted title + definition, 24/500 value, delta chip,
 * mini line (current solid / compare dashed) with hover tooltip, optional report link.
 */
export function MetricCard({
  title,
  definition,
  value,
  delta,
  deltaInvert = false,
  series,
  href,
  linkLabel,
  loading,
  className,
  rolling = true,
}: MetricCardProps) {
  const { t } = useI18n()
  const tone = deltaTone(delta, deltaInvert)
  const empty = value == null || value === ''
  const tipSeries: ChartSeriesDef[] = [
    { key: 'value', label: title, color: 'var(--chart-blue)' },
    ...(series?.some((p) => p.compare != null)
      ? [{ key: 'compare', label: t('analyticsUi.compare.previous'), color: CHART_COMPARE, comparison: true }]
      : []),
  ]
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
    <div className={cn(surface.card, 'flex flex-col gap-3 p-4', className)}>
      <div className="flex items-start justify-between gap-2">
        {definition ? (
          <UiTooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex max-w-full">{titleInner}</span>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-64">
              {definition}
            </TooltipContent>
          </UiTooltip>
        ) : (
          titleInner
        )}
        {!loading ? (
          <span
            className={cn(
              'text-delta shrink-0 rounded-md px-1.5 py-0.5 tabular-nums',
              tone.className,
            )}
          >
            {tone.text}
          </span>
        ) : null}
      </div>

      {/* typography-ignore — Shopify MetricCard value 24/500 (closest token is display-sm 22) */}
      <div className="min-h-[28px] text-[24px] font-medium leading-7 tracking-[-0.1px] tabular-nums text-content">
        {loading ? (
          <span className="skeleton-bar inline-block h-5 w-20" aria-hidden />
        ) : empty ? (
          <span className="text-content-secondary">—</span>
        ) : rolling && typeof value === 'number' ? (
          <RollingNumber value={value} />
        ) : rolling && typeof value === 'string' ? (
          <RollingNumber value={value} />
        ) : (
          value
        )}
      </div>

      {series && series.length > 1 ? (
        <div className="h-14 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={CHART_CSS_VARS.grid} strokeDasharray="0" />
              <XAxis dataKey="day" hide />
              <YAxis hide domain={['auto', 'auto']} />
              <Tooltip
                cursor={{ stroke: CHART_CSS_VARS.crosshair, strokeWidth: 1 }}
                content={<ChartTooltipContent series={tipSeries} showTotal={false} />}
              />
              {series.some((p) => p.compare != null) ? (
                <Line
                  type="monotone"
                  dataKey="compare"
                  name={t('analyticsUi.compare.previous')}
                  stroke={CHART_COMPARE}
                  strokeWidth={CHART_THEME.sparklineStroke}
                  strokeDasharray={CHART_THEME.compareDash}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
              ) : null}
              <Line
                type="monotone"
                dataKey="value"
                name={title}
                stroke="var(--chart-blue)"
                strokeWidth={CHART_THEME.sparklineStroke}
                dot={false}
                isAnimationActive={false}
                connectNulls
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="h-14" aria-hidden />
      )}

      {href ? (
        <Link
          to={href}
          className="text-label mt-auto inline-flex items-center gap-1 text-content-secondary transition-colors hover:text-content"
        >
          {linkLabel ?? t('analyticsUi.seeReport')}
          <span aria-hidden>→</span>
        </Link>
      ) : null}
    </div>
  )
}
