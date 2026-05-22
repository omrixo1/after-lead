import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import { ACADEMY } from '@/lib/academy-ui'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs'
import type { PerfPoint } from '@/lib/placeholder-data'

type PerformanceTabsPanelProps = {
  series: Record<'orders' | 'revenue' | 'warehouse', PerfPoint[]>
}

type PerfTab = 'orders' | 'revenue' | 'warehouse'

function MiniPerfBars({ data }: { data: PerfPoint[] }) {
  return (
    <div className="h-[172px] w-full min-w-0 pt-1">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={ACADEMY.gridLine} />
          <XAxis
            dataKey="x"
            tick={{ fontSize: 11, fill: '#6B7280' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis hide domain={[0, 'dataMax + 10']} />
          <Tooltip
            contentStyle={{
              borderRadius: '10px',
              border: `1px solid ${ACADEMY.border}`,
              fontSize: '12px',
            }}
          />
          <Bar
            dataKey="y"
            fill={ACADEMY.teal}
            radius={[10, 10, 0, 0]}
            maxBarSize={42}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function PerformanceTabsPanel({ series }: PerformanceTabsPanelProps) {
  /** Évite Recharts dans des panneaux `hidden` (largeur/hauteur -1). */
  const [active, setActive] = useState<PerfTab>('orders')

  return (
    <Tabs
      value={active}
      onValueChange={(v) => setActive(v as PerfTab)}
      className="w-full gap-0"
    >
      <div className="border-b border-[#E5E7EB] dark:border-border">
        <TabsList
          variant="line"
          className="h-auto w-full justify-start gap-8 rounded-none bg-transparent p-0"
        >
          <TabsTrigger
            value="orders"
            className="flex-none rounded-none px-0 pb-3 text-sm font-medium text-[#6B7280] data-active:text-[#1F2937] dark:data-active:text-foreground"
          >
            New Users
          </TabsTrigger>
          <TabsTrigger
            value="revenue"
            className="flex-none rounded-none px-0 pb-3 text-sm font-medium text-[#6B7280] data-active:text-[#1F2937] dark:data-active:text-foreground"
          >
            Online Sales
          </TabsTrigger>
          <TabsTrigger
            value="warehouse"
            className="flex-none rounded-none px-0 pb-3 text-sm font-medium text-[#6B7280] data-active:text-[#1F2937] dark:data-active:text-foreground"
          >
            Daily Sales
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="orders" className="mt-5">
        {active === 'orders' ? <MiniPerfBars data={series.orders} /> : null}
      </TabsContent>
      <TabsContent value="revenue" className="mt-5">
        {active === 'revenue' ? <MiniPerfBars data={series.revenue} /> : null}
      </TabsContent>
      <TabsContent value="warehouse" className="mt-5">
        {active === 'warehouse' ? <MiniPerfBars data={series.warehouse} /> : null}
      </TabsContent>
    </Tabs>
  )
}
