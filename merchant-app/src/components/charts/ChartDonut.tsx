import { memo } from 'react'
import { RollingNumber } from '@afterlead/ui'
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts'

import { CHART_CATEGORICAL, CHART_CSS_VARS, CHART_MOTION, CHART_THEME } from '@/components/charts/chart-tokens'
import { formatChartCount } from '@/components/charts/chart-format'
import { clearWillChangeOnEnd, useChartReveal } from '@/components/charts/use-chart-reveal'
import { cn } from '@/lib/utils'

export type DonutSlice = {
  key: string
  label: string
  value: number
  color?: string
}

/**
 * Donut §8: 14px thickness, center total 20px/650 + optional delta. Load reveal: clockwise sweep.
 */
function ChartDonutView({
  slices,
  totalLabel,
  delta,
  size = 140,
  className,
}: {
  slices: DonutSlice[]
  totalLabel?: string
  delta?: { value: number; label?: string } | null
  size?: number
  className?: string
}) {
  const data = slices.filter((s) => s.value > 0)
  const total = data.reduce((sum, s) => sum + s.value, 0)
  const inner = Math.max(0, size / 2 - CHART_THEME.donutThickness)
  const outer = size / 2
  const { run, revealing, hostRef } = useChartReveal(
    data.map((s) => s.key).join(','),
    CHART_MOTION.donutMs,
    CHART_MOTION.morphMs,
  )

  return (
    <div
      ref={hostRef}
      className={cn('relative inline-flex items-center justify-center', className)}
      style={{ width: size, height: size }}
    >
      <div
        key={run}
        className={cn('absolute inset-0', revealing && 'chart-donut-sweep')}
        onAnimationEnd={(e) => clearWillChangeOnEnd(e.currentTarget)}
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={inner}
              outerRadius={outer}
              strokeWidth={0}
              startAngle={90}
              endAngle={-270}
              isAnimationActive={false}
            >
              {data.map((s, i) => (
                <Cell key={s.key} fill={s.color ?? CHART_CATEGORICAL[i % CHART_CATEGORICAL.length]} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <p className="text-chart-value leading-6 tabular-nums text-foreground">
          <RollingNumber value={formatChartCount(total)} />
        </p>
        {totalLabel ? (
          <p className="text-label-sm text-muted-foreground">{totalLabel}</p>
        ) : null}
        {delta != null ? (
          <p
            className="mt-0.5 text-body-sm font-semibold tabular-nums"
            style={{ color: delta.value >= 0 ? CHART_CSS_VARS.deltaUp : CHART_CSS_VARS.deltaDown }}
          >
            {delta.value >= 0 ? '↗' : '↘'} {Math.abs(delta.value)}
            {delta.label ? `% ${delta.label}` : '%'}
          </p>
        ) : null}
      </div>
    </div>
  )
}

/** Memoised: a parent re-render with the same data does not re-render Recharts. */
export const ChartDonut = memo(ChartDonutView)
