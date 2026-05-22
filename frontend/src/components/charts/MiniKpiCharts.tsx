import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import { ChartBox } from '@/components/charts/ChartBox'
import { ACADEMY } from '@/lib/academy-ui'

type DualBarRow = { week: string; actual: number; plan: number }
type SparkRow = { i: number; v: number }
type SingleBarRow = { w: string; v: number }

export function MiniRevenueDualBars({ data }: { data: DualBarRow[] }) {
  return (
    <ChartBox className="h-[80px] shrink-0">
      <BarChart
          data={data}
          barGap={2}
          margin={{ top: 6, right: 2, left: -28, bottom: 0 }}
        >
          <CartesianGrid
            vertical={false}
            strokeDasharray="3 3"
            stroke={ACADEMY.gridLine}
          />
          <XAxis dataKey="week" hide />
          <YAxis hide domain={[0, 48]} />
          <Tooltip
            cursor={{ fill: ACADEMY.canvas, opacity: 0.85 }}
            contentStyle={{
              borderRadius: '10px',
              border: `1px solid ${ACADEMY.border}`,
              fontSize: '12px',
            }}
          />
          <Bar
            dataKey="actual"
            fill={ACADEMY.teal}
            radius={[4, 4, 0, 0]}
            maxBarSize={10}
          />
          <Bar
            dataKey="plan"
            fill={ACADEMY.yellow}
            radius={[4, 4, 0, 0]}
            maxBarSize={10}
          />
        </BarChart>
    </ChartBox>
  )
}

export function MiniTealBars({ data }: { data: SingleBarRow[] }) {
  return (
    <ChartBox className="h-[80px] shrink-0">
      <BarChart data={data} margin={{ top: 6, right: 2, left: -28, bottom: 0 }}>
          <CartesianGrid
            vertical={false}
            strokeDasharray="3 3"
            stroke={ACADEMY.gridLine}
          />
          <XAxis dataKey="w" hide />
          <YAxis hide domain={[0, 40]} />
          <Tooltip
            cursor={{ fill: ACADEMY.canvas, opacity: 0.85 }}
            contentStyle={{
              borderRadius: '10px',
              border: `1px solid ${ACADEMY.border}`,
              fontSize: '12px',
            }}
          />
          <Bar
            dataKey="v"
            fill={ACADEMY.teal}
            radius={[4, 4, 0, 0]}
            maxBarSize={11}
          />
        </BarChart>
    </ChartBox>
  )
}

export function MiniOrangeSparkline({ data }: { data: SparkRow[] }) {
  return (
    <ChartBox className="h-[92px] shrink-0">
      <LineChart data={data} margin={{ top: 10, right: 4, left: -28, bottom: 0 }}>
          <XAxis dataKey="i" hide />
          <YAxis hide domain={['auto', 'auto']} />
          <Tooltip
            contentStyle={{
              borderRadius: '10px',
              border: `1px solid ${ACADEMY.border}`,
              fontSize: '12px',
            }}
          />
          <Line
            type="monotone"
            dataKey="v"
            stroke={ACADEMY.orange}
            strokeWidth={2.5}
            dot={false}
            activeDot={{ r: 3, fill: ACADEMY.orange }}
          />
        </LineChart>
    </ChartBox>
  )
}
