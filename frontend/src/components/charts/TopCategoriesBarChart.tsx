import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import { ACADEMY } from '@/lib/academy-ui'
import type { CategoryBarRow } from '@/lib/placeholder-data'

/** Ordre capture : UI, UX, Music, Animation, React, SEO */
const BAR_PALETTE = [
  ACADEMY.orange,
  ACADEMY.teal,
  ACADEMY.navy,
  ACADEMY.yellow,
  ACADEMY.salmon,
  ACADEMY.navyDark,
]

type TopCategoriesBarChartProps = {
  data: CategoryBarRow[]
}

export function TopCategoriesBarChart({ data }: TopCategoriesBarChartProps) {
  return (
    <div className="flex min-h-[248px] flex-col gap-6 lg:flex-row lg:items-stretch">
      {/* Hauteur explicite : % sur ResponsiveContainer ne se résout pas avec min-height seul */}
      <div className="h-[228px] min-h-[228px] w-full min-w-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            layout="vertical"
            data={data}
            margin={{ top: 8, right: 16, bottom: 8, left: 4 }}
          >
            <XAxis type="number" domain={[0, 100]} hide />
            <YAxis type="category" dataKey="name" width={0} tick={false} axisLine={false} />
            <Tooltip
              formatter={(v) => [
                typeof v === 'number' ? `${v}%` : '—',
                'Share',
              ]}
              contentStyle={{
                borderRadius: '10px',
                border: `1px solid ${ACADEMY.border}`,
                fontSize: '12px',
              }}
            />
            <Bar dataKey="pct" barSize={28} radius={[0, 99, 99, 0]}>
              {data.map((_, i) => (
                <Cell key={`c-${i}`} fill={BAR_PALETTE[i % BAR_PALETTE.length]} />
              ))}
              <LabelList
                dataKey="inside"
                position="insideLeft"
                fill="#ffffff"
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  textShadow: '0 1px 2px rgba(0,0,0,0.35)',
                }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="grid shrink-0 grid-cols-2 gap-x-10 gap-y-4 border-t border-[#E5E7EB] pt-6 lg:w-[300px] lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0 dark:border-border">
        {data.map((row, i) => (
          <div key={row.name} className="flex items-start gap-2.5">
            <span
              className="mt-1 size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: BAR_PALETTE[i % BAR_PALETTE.length] }}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-[#6B7280] dark:text-muted-foreground">
                {row.name}
              </p>
              <p className="text-xl font-bold tabular-nums leading-tight text-[#1F2937] dark:text-foreground">
                {row.pct}%
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
