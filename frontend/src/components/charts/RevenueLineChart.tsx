import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from 'recharts'

import { ChartBox } from '@/components/charts/ChartBox'
import { ACADEMY } from '@/lib/academy-ui'
import type { RevenuePoint } from '@/lib/placeholder-data'

const euro = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
})

type RevenueLineChartProps = {
  data: RevenuePoint[]
}

export function RevenueLineChart({ data }: RevenueLineChartProps) {
  return (
    <ChartBox className="h-[320px]">
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={ACADEMY.gridLine} />
          <XAxis
            dataKey="month"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: '#6B7280' }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: '#6B7280' }}
            tickFormatter={(v) => `${Math.round(v / 1000)}k`}
          />
          <Tooltip
            contentStyle={{
              borderRadius: '10px',
              border: `1px solid ${ACADEMY.border}`,
            }}
            formatter={(value) => [
              typeof value === 'number' ? euro.format(value) : '—',
              'Revenue',
            ]}
            labelClassName="text-muted-foreground"
          />
          <Line
            type="monotone"
            dataKey="revenue"
            stroke={ACADEMY.teal}
            strokeWidth={2.5}
            dot={false}
            activeDot={{ r: 4, fill: ACADEMY.teal }}
          />
        </LineChart>
    </ChartBox>
  )
}
