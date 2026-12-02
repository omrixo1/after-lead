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
import { CHART_CSS_VARS } from '@/components/charts/chart-tokens'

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
  const ticks = sparseTickIndices(data.length).map((i) => String(data[i]?.[xKey] ?? ''))

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid
            vertical={false}
            strokeDasharray="3 3"
            stroke={CHART_CSS_VARS.grid}
          />
          <XAxis
            dataKey={xKey}
            ticks={ticks}
            tickFormatter={(v: string) => formatChartXLabel(v, { locale, rangeDays })}
            tick={{ fontSize: 11, fill: CHART_CSS_VARS.tick }}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={28}
          />
          <YAxis
            tickFormatter={(v: number) => formatChartCompact(v, { money, locale })}
            tick={{ fontSize: 11, fill: CHART_CSS_VARS.tick }}
            tickLine={{ stroke: CHART_CSS_VARS.grid, width: 4 }}
            axisLine={false}
            width={44}
            allowDecimals={!money}
          />
          <Tooltip
            cursor={{ stroke: CHART_CSS_VARS.crosshair, strokeWidth: 1 }}
            content={({ active, label, payload }) => (
              <ChartTooltipContent
                active={active}
                label={label as string}
                payload={payload as unknown as Array<{ dataKey?: string | number; value?: number | string; color?: string }>}
                series={visible}
                money={money}
                locale={locale}
              />
            )}
          />
          {visible.map((s) => (
            <Line
              key={s.key}
              type="linear"
              dataKey={s.key}
              name={s.label}
              stroke={s.color}
              strokeWidth={1.5}
              dot={false}
              activeDot={{ r: 3.5, strokeWidth: 0, fill: s.color }}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
