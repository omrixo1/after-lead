import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import type { ChartSeriesDef } from '@/components/charts/chart-export'
import {
  formatChartCompact,
  formatChartXLabel,
  sparseTickIndices,
} from '@/components/charts/chart-format'
import { ChartTooltipContent } from '@/components/charts/ChartTooltip'
import { CHART_CSS_VARS, CHART_THEME } from '@/components/charts/chart-tokens'
import { useChartIntro } from '@/components/charts/use-chart-intro'

export function ChartLine({
  data,
  xKey = 'day',
  series,
  money = false,
  locale = 'fr-TN',
  rangeDays,
  height = 240,
  hiddenKeys,
}: {
  data: Array<Record<string, unknown>>
  xKey?: string
  series: ChartSeriesDef[]
  money?: boolean
  locale?: string
  rangeDays?: number
  height?: number
  hiddenKeys?: Set<string>
}) {
  const visible = series.filter((s) => !hiddenKeys?.has(s.key))
  const intro = useChartIntro(500)
  const ticks = sparseTickIndices(data.length).map((i) => String(data[i]?.[xKey] ?? ''))

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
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
            tickCount={5}
          />
          <Tooltip
            offset={CHART_THEME.tooltipOffset}
            cursor={{ stroke: CHART_CSS_VARS.crosshair, strokeWidth: 1 }}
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
          {/* Comparison series first so they sit under the primary stroke */}
          {[...visible]
            .sort((a, b) => Number(Boolean(b.comparison)) - Number(Boolean(a.comparison)))
            .map((s) => (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stroke={s.color}
                strokeWidth={CHART_THEME.strokeWidth}
                strokeDasharray={s.comparison ? CHART_THEME.compareDash : undefined}
                dot={false}
                activeDot={
                  s.comparison
                    ? false
                    : {
                        r: CHART_THEME.activeDotR,
                        strokeWidth: CHART_THEME.activeDotStrokeWidth,
                        stroke: CHART_THEME.activeDotStroke,
                        fill: s.color,
                      }
                }
                {...intro}
              />
            ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
