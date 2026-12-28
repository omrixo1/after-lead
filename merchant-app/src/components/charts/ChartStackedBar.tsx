import { memo, useMemo, type CSSProperties } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Rectangle,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  usePlotArea,
  type BarShapeProps,
} from 'recharts'

import type { ChartSeriesDef } from '@/components/charts/chart-export'
import {
  formatChartCompact,
  formatChartXLabel,
  sparseTickIndices,
} from '@/components/charts/chart-format'
import { ChartTooltipContent } from '@/components/charts/ChartTooltip'
import {
  CHART_CSS_VARS,
  CHART_MOTION,
  CHART_THEME,
  chartBarStaggerMs,
} from '@/components/charts/chart-tokens'
import { chartDatasetKey, clearWillChangeOnEnd, useChartReveal } from '@/components/charts/use-chart-reveal'

function yDomainMax(data: Array<Record<string, unknown>>, keys: string[]): number {
  let max = 0
  for (const row of data) {
    let sum = 0
    for (const k of keys) {
      const v = Number(row[k])
      if (Number.isFinite(v)) sum += v
    }
    max = Math.max(max, sum)
  }
  return max > 0 ? max * 1.15 : 1
}

function yAxisWidth(data: Array<Record<string, unknown>>, keys: string[], money: boolean, locale: string): number {
  let maxLen = 2
  for (const row of data) {
    for (const k of keys) {
      const v = Number(row[k])
      if (!Number.isFinite(v)) continue
      const s = formatChartCompact(v, { money, locale })
      if (s.length > maxLen) maxLen = s.length
    }
  }
  return Math.min(72, Math.max(36, Math.ceil(maxLen * 7.2) + 8))
}

/** Bar segment that grows from the plot baseline while revealing. */
function RevealBar({
  revealing,
  run,
  barCount,
  ...props
}: BarShapeProps & { revealing: boolean; run: number; barCount: number }) {
  const plot = usePlotArea()
  const rect = (
    <Rectangle x={props.x} y={props.y} width={props.width} height={props.height} fill={props.fill} radius={0} />
  )
  if (!revealing || !plot) return rect
  return (
    <g
      key={run}
      className="chart-bar-grow"
      style={
        {
          transformOrigin: `0px ${plot.y + plot.height}px`,
          animationDelay: `${chartBarStaggerMs(props.index ?? 0, barCount)}ms`,
        } as CSSProperties
      }
      onAnimationEnd={(e) => clearWillChangeOnEnd(e.currentTarget)}
    >
      {rect}
    </g>
  )
}

function ChartStackedBarView({
  data,
  xKey = 'day',
  series,
  money = false,
  locale = 'fr-TN',
  rangeDays,
  height = 240,
  hiddenKeys,
  stackId = 'stack',
  /** Side-by-side bars (Équipes) instead of stacked. */
  grouped = false,
}: {
  data: Array<Record<string, unknown>>
  xKey?: string
  series: ChartSeriesDef[]
  money?: boolean
  locale?: string
  rangeDays?: number
  height?: number
  hiddenKeys?: Set<string>
  /** Fixed stack order = `series` array order. */
  stackId?: string
  grouped?: boolean
}) {
  const visible = useMemo(
    () => series.filter((s) => !hiddenKeys?.has(s.key)),
    [series, hiddenKeys],
  )
  const valueKeys = useMemo(() => visible.map((s) => s.key), [visible])
  const barCount = Math.max(1, data.length)
  const revealMs =
    chartBarStaggerMs(Math.max(0, barCount - 1), barCount) + CHART_MOTION.barMs
  const { run, revealing, hostRef } = useChartReveal(
    chartDatasetKey(data, xKey, series.map((s) => s.key)),
    revealMs,
    CHART_MOTION.morphMs,
  )
  const ticks = sparseTickIndices(data.length).map((i) => String(data[i]?.[xKey] ?? ''))
  const yWidth = yAxisWidth(data, valueKeys, money, locale)
  const yMax = yDomainMax(data, valueKeys)

  return (
    <div ref={hostRef} className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
          barCategoryGap="18%"
          barGap={2}
        >
          <CartesianGrid vertical={false} stroke={CHART_CSS_VARS.grid} strokeWidth={1} />
          <XAxis
            dataKey={xKey}
            ticks={ticks}
            tickFormatter={(v: string) => formatChartXLabel(v, { locale, rangeDays })}
            tick={{ fontSize: CHART_THEME.tickFontSize, fill: CHART_CSS_VARS.tick }}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={28}
          />
          <YAxis
            tickFormatter={(v: number) => formatChartCompact(v, { money, locale })}
            tick={{ fontSize: CHART_THEME.tickFontSize, fill: CHART_CSS_VARS.tick }}
            tickLine={false}
            axisLine={false}
            width={yWidth}
            allowDecimals={false}
            tickCount={4}
            domain={[0, yMax]}
          />
          {revealing ? null : (
            <Tooltip
              offset={CHART_THEME.tooltipOffset}
              cursor={{ fill: CHART_CSS_VARS.crosshair, fillOpacity: 0.12 }}
              content={({ active, label, payload }) => (
                <ChartTooltipContent
                  active={active}
                  label={label as string}
                  payload={
                    payload as unknown as Array<{
                      dataKey?: string | number
                      value?: number | string
                      color?: string
                    }>
                  }
                  series={visible}
                  money={money}
                  locale={locale}
                />
              )}
            />
          )}
          {visible.map((s, i) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              stackId={grouped ? `g${i}` : stackId}
              fill={s.color}
              radius={0}
              maxBarSize={grouped ? 18 : 28}
              shape={(props: BarShapeProps) => (
                <RevealBar {...props} revealing={revealing} run={run} barCount={barCount} />
              )}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Memoised: a parent re-render with the same data does not re-render Recharts. */
export const ChartStackedBar = memo(ChartStackedBarView)
