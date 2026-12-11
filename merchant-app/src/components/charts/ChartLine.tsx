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

import { memo, useId, useMemo, type CSSProperties } from 'react'
import type { ChartSeriesDef } from '@/components/charts/chart-export'
import {
  chartXTickIndices,
  formatChartCompact,
  formatChartXLabel,
} from '@/components/charts/chart-format'
import { ChartTooltipContent } from '@/components/charts/ChartTooltip'
import { CHART_CSS_VARS, CHART_THEME } from '@/components/charts/chart-tokens'
import { foldOpenPayload, splitUnfinishedPeriod, OPEN_SUFFIX } from '@/components/charts/chart-unfinished'
import { ChartRevealClip } from '@/components/charts/ChartRevealClip'
import { chartDatasetKey, svgSafeId, useChartReveal } from '@/components/charts/use-chart-reveal'

function ChartLineView({
  data,
  xKey = 'day',
  series,
  money = false,
  locale = 'fr-TN',
  rangeDays,
  height = 240,
  hiddenKeys,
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
  /** Analytique light white card tooltip (default stays Accueil dark). */
  lightTooltip?: boolean
  /** Soft gradient under the first non-comparison series. */
  showArea?: boolean
}) {
  const visible = series.filter((s) => !hiddenKeys?.has(s.key))
  const primary = visible.find((s) => !s.comparison)
  const clipId = `chart-reveal-${svgSafeId(useId())}`
  const gradientId = `chart-fill-${svgSafeId(useId())}`
  const { run, revealing, morphing } = useChartReveal(
    chartDatasetKey(data, xKey, series.map((s) => s.key)),
    CHART_THEME.revealLineMs,
  )
  const split = useMemo(
    () =>
      splitUnfinishedPeriod(
        data,
        xKey,
        series.filter((s) => !s.comparison).map((s) => s.key),
      ),
    [data, xKey, series],
  )
  const rows = split?.data ?? data
  const ticks = chartXTickIndices(rows.length, rangeDays).map((i) => String(rows[i]?.[xKey] ?? ''))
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

  return (
    <div
      className={revealing ? 'chart-revealing w-full' : 'w-full'}
      style={{ height, '--chart-reveal-clip': `url(#${clipId})` } as CSSProperties}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            {showArea && primary ? (
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={primary.color} stopOpacity={0.14} />
                <stop offset="100%" stopColor={primary.color} stopOpacity={0} />
              </linearGradient>
            ) : null}
          </defs>
          <ChartRevealClip id={clipId} run={run} durationMs={CHART_THEME.revealLineMs} />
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
            width={48}
            allowDecimals={!money}
            tickCount={4}
          />
          {revealing ? null : (
            <Tooltip
              offset={CHART_THEME.tooltipOffset}
              cursor={{ stroke: CHART_CSS_VARS.crosshair, strokeWidth: 1 }}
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
          )}
          {showArea && primary ? (
            <Area
              type="monotoneX"
              dataKey={primary.key}
              stroke="none"
              fill={`url(#${gradientId})`}
              isAnimationActive={morphing}
              animationDuration={400}
              connectNulls
            />
          ) : null}
          {lines.map(({ def: s, dataKey, dash }) => (
            <Line
              key={dataKey}
              type="monotoneX"
              dataKey={dataKey}
              name={s.label}
              stroke={s.color}
              strokeWidth={s.comparison ? 1.5 : CHART_THEME.strokeWidth}
              strokeDasharray={dash}
              strokeLinecap="round"
              strokeLinejoin="round"
              dot={false}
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
              animationDuration={400}
              connectNulls
            />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Memoised: a parent re-render with the same data does not re-render Recharts. */
export const ChartLine = memo(ChartLineView)
