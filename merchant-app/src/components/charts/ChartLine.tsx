import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import { memo, useId, useMemo, type CSSProperties } from 'react'
import type { ChartSeriesDef } from '@/components/charts/chart-export'
import {
  chartXTickIndices,
  formatChartCompact,
  formatChartXLabel,
} from '@/components/charts/chart-format'
import { aggregateChartSeries } from '@/components/charts/chart-series-aggregate'
import { ChartTooltipContent } from '@/components/charts/ChartTooltip'
import { CHART_CSS_VARS, CHART_MOTION, CHART_THEME } from '@/components/charts/chart-tokens'
import { foldOpenPayload, splitUnfinishedPeriod, OPEN_SUFFIX } from '@/components/charts/chart-unfinished'
import { ChartRevealClip } from '@/components/charts/ChartRevealClip'
import { chartDatasetKey, svgSafeId, useChartReveal } from '@/components/charts/use-chart-reveal'

function yDomainMax(data: Array<Record<string, unknown>>, keys: string[]): number {
  let max = 0
  for (const row of data) {
    for (const k of keys) {
      const v = Number(row[k])
      if (Number.isFinite(v)) max = Math.max(max, v)
    }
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

function ChartLineView({
  data,
  xKey = 'day',
  series,
  money = false,
  locale = 'fr-TN',
  rangeDays,
  height = 240,
  hiddenKeys,
  plotWidth,
  lightTooltip = false,
  showArea = true,
}: {
  data: Array<Record<string, unknown>>
  xKey?: string
  series: ChartSeriesDef[]
  money?: boolean
  locale?: string
  rangeDays?: number
  height?: number
  hiddenKeys?: Set<string>
  /** Measured plot width — fewer x ticks when narrow. */
  plotWidth?: number
  /** Analytique light white card tooltip (default stays Accueil dark). */
  lightTooltip?: boolean
  /** Soft gradient under the first non-comparison series. */
  showArea?: boolean
}) {
  const visible = useMemo(
    () => series.filter((s) => !hiddenKeys?.has(s.key)),
    [series, hiddenKeys],
  )
  const primary = visible.find((s) => !s.comparison)
  const valueKeys = useMemo(() => visible.map((s) => s.key), [visible])
  const aggregated = useMemo(
    () => aggregateChartSeries(data, xKey, valueKeys, { money }),
    [data, xKey, valueKeys, money],
  )
  const clipId = `chart-reveal-${svgSafeId(useId())}`
  const gradientId = `chart-fill-${svgSafeId(useId())}`
  const uidBase = svgSafeId(useId())
  const { run, revealing, morphing, hostRef } = useChartReveal(
    chartDatasetKey(aggregated.data, xKey, series.map((s) => s.key)),
    CHART_MOTION.lineMs,
    CHART_MOTION.morphMs,
  )
  const split = useMemo(
    () =>
      aggregated.preferBars
        ? null
        : splitUnfinishedPeriod(
            aggregated.data,
            xKey,
            series.filter((s) => !s.comparison).map((s) => s.key),
          ),
    [aggregated.data, aggregated.preferBars, xKey, series],
  )
  const rows = split?.data ?? aggregated.data
  const ticks = chartXTickIndices(rows.length, rangeDays, plotWidth).map(
    (i) => String(rows[i]?.[xKey] ?? ''),
  )
  const yWidth = yAxisWidth(rows, valueKeys, money, locale)
  const yMax = yDomainMax(rows, valueKeys)
  const barSeries = visible.filter((s) => !s.comparison)
  const lines = [...visible]
    .sort((a, b) => Number(Boolean(b.comparison)) - Number(Boolean(a.comparison)))
    .flatMap((s): Array<{ def: ChartSeriesDef; dataKey: string; dash?: string }> =>
      split && !s.comparison
        ? [
            { def: s, dataKey: s.key, dash: undefined },
            { def: s, dataKey: `${s.key}${OPEN_SUFFIX}`, dash: CHART_THEME.unfinishedDash },
          ]
        : [{ def: s, dataKey: s.key, dash: s.comparison ? CHART_THEME.compareDash : undefined }],
    )

  const singlePointValue =
    aggregated.singlePoint && primary
      ? Number(aggregated.data.find((r) => Number.isFinite(Number(r[primary.key])))?.[primary.key])
      : null
  /** Per-series mid-period fade: first finite index → soft stroke opacity ramp. */
  const seriesFade = useMemo(() => {
    if (aggregated.preferBars || rows.length < 2) return new Map<string, { start: number; end: number }>()
    const map = new Map<string, { start: number; end: number }>()
    for (const s of visible) {
      if (s.comparison) continue
      let first = -1
      for (let i = 0; i < rows.length; i++) {
        const raw = rows[i]?.[s.key]
        // null/undefined = gap (mid-period start), not a real 0.
        if (raw == null || raw === '') continue
        if (Number.isFinite(Number(raw))) {
          first = i
          break
        }
      }
      if (first <= 0) continue
      const start = (first / (rows.length - 1)) * 100
      const end = Math.min(100, start + Math.max(6, (100 - start) * 0.12))
      map.set(s.key, { start, end })
    }
    return map
  }, [aggregated.preferBars, rows, visible])

  const tooltipEl = revealing ? null : (
    <Tooltip
      offset={CHART_THEME.tooltipOffset}
      cursor={
        aggregated.preferBars
          ? { fill: CHART_CSS_VARS.crosshair, fillOpacity: 0.12 }
          : { stroke: CHART_CSS_VARS.crosshair, strokeWidth: 1 }
      }
      content={({ active, label, payload }) => (
        <ChartTooltipContent
          active={active}
          label={label as string}
          payload={foldOpenPayload(
            (payload ?? []) as unknown as Array<{
              dataKey?: string | number
              value?: number | string
              color?: string
            }>,
          )}
          series={visible}
          money={money}
          locale={locale}
          light={lightTooltip}
          showTotal={!visible.some((s) => s.comparison)}
        />
      )}
    />
  )

  const frameStyle = {
    height,
    '--chart-reveal-clip': `url(#${clipId})`,
  } as CSSProperties
  const morphDuration = CHART_MOTION.morphMs
  /** Recharts types only list named easings; runtime accepts cubic-bezier (see recharts easing.js). */
  const morphEase = CHART_MOTION.ease as 'ease-out'

  if (aggregated.preferBars) {
    return (
      <div ref={hostRef} className={revealing ? 'chart-revealing w-full' : 'w-full'} style={frameStyle}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="18%">
            <ChartRevealClip id={clipId} run={run} />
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
              allowDecimals={!money}
              tickCount={4}
              domain={[0, yMax]}
            />
            {tooltipEl}
            {barSeries.map((s) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                fill={s.color}
                radius={0}
                maxBarSize={28}
                isAnimationActive={morphing}
                animationDuration={morphDuration}
                animationEasing={morphEase}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    )
  }

  return (
    <div ref={hostRef} className={revealing ? 'chart-revealing w-full' : 'w-full'} style={frameStyle}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={rows}
          margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
          style={{ shapeRendering: 'geometricPrecision' }}
        >
          <defs>
            {showArea && primary ? (
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={primary.color} stopOpacity={0.14} />
                <stop offset="100%" stopColor={primary.color} stopOpacity={0} />
              </linearGradient>
            ) : null}
            {[...seriesFade.entries()].map(([key, fade]) => {
              const s = visible.find((v) => v.key === key)
              if (!s) return null
              return (
                <linearGradient key={key} id={`chart-stroke-fade-${uidBase}-${key}`} x1="0%" y1="0" x2="100%" y2="0">
                  <stop offset={`${fade.start}%`} stopColor={s.color} stopOpacity={0} />
                  <stop offset={`${fade.end}%`} stopColor={s.color} stopOpacity={1} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={1} />
                </linearGradient>
              )
            })}
          </defs>
          <ChartRevealClip id={clipId} run={run} />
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
            allowDecimals={!money}
            tickCount={4}
            domain={[0, yMax]}
          />
          {tooltipEl}
          {showArea && primary && !aggregated.singlePoint ? (
            <Area
              type="monotoneX"
              dataKey={primary.key}
              stroke="none"
              fill={`url(#${gradientId})`}
              isAnimationActive={morphing}
              animationDuration={morphDuration}
              animationEasing={morphEase}
              connectNulls={false}
            />
          ) : null}
          {aggregated.singlePoint &&
          primary &&
          singlePointValue != null &&
          Number.isFinite(singlePointValue) ? (
            <ReferenceLine
              y={singlePointValue}
              stroke={primary.color}
              strokeWidth={CHART_THEME.strokeWidth}
              strokeOpacity={0.4}
              strokeLinecap="round"
              ifOverflow="extendDomain"
            />
          ) : null}
          {lines.map(({ def: s, dataKey, dash }) => {
            const fade = !dash ? seriesFade.get(s.key) : undefined
            const stroke = fade ? `url(#chart-stroke-fade-${uidBase}-${s.key})` : s.color
            return (
              <Line
                key={dataKey}
                type="monotoneX"
                dataKey={dataKey}
                name={s.label}
                stroke={stroke}
                strokeWidth={s.comparison ? 1.5 : CHART_THEME.strokeWidth}
                strokeDasharray={dash}
                strokeLinecap="round"
                strokeLinejoin="round"
                dot={
                  aggregated.singlePoint && !s.comparison
                    ? { r: 4, strokeWidth: 0, fill: s.color }
                    : false
                }
                activeDot={
                  s.comparison || revealing
                    ? false
                    : {
                        r: CHART_THEME.activeDotR,
                        strokeWidth: CHART_THEME.activeDotStrokeWidth,
                        stroke: CHART_THEME.activeDotStroke,
                        fill: s.color,
                      }
                }
                isAnimationActive={morphing}
                animationDuration={morphDuration}
                animationEasing={morphEase}
                connectNulls={false}
              />
            )
          })}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Memoised: a parent re-render with the same data does not re-render Recharts. */
export const ChartLine = memo(ChartLineView)
