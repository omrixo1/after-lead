import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { useId } from 'react'
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import { ACADEMY } from '@/lib/academy-ui'
import type { FunnelMetric } from '@/lib/placeholder-data'

type SparkRow = { d: string; rate: number }

type FulfillmentAreaCardProps = {
  sparkline: SparkRow[]
  metrics: FunnelMetric[]
  headline: string
  sublabel?: string
}

export function FulfillmentAreaCard({
  sparkline,
  metrics,
  headline,
  sublabel,
}: FulfillmentAreaCardProps) {
  const uid = useId().replace(/:/g, '')
  const gradId = `academy-area-${uid}`

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[28px] font-bold leading-none tracking-tight tabular-nums text-[#1F2937] dark:text-foreground">
              {headline}
            </p>
            <span
              className="inline-flex items-center gap-0.5 text-sm font-semibold"
              style={{ color: ACADEMY.positive }}
            >
              <ArrowUpRight className="size-4" aria-hidden />
              +6.3%
            </span>
          </div>
          {sublabel ? (
            <p className="text-sm text-[#6B7280] dark:text-muted-foreground">{sublabel}</p>
          ) : null}
        </div>
        <div className="h-[84px] w-[168px] min-w-[150px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={sparkline} margin={{ top: 6, right: 0, left: -32, bottom: 0 }}>
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={ACADEMY.teal} stopOpacity={0.38} />
                  <stop offset="100%" stopColor={ACADEMY.teal} stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="d" hide />
              <YAxis hide domain={[78, 'auto']} />
              <Tooltip
                contentStyle={{
                  borderRadius: '10px',
                  border: `1px solid ${ACADEMY.border}`,
                  fontSize: '12px',
                }}
              />
              <Area
                type="monotone"
                dataKey="rate"
                stroke={ACADEMY.teal}
                strokeWidth={2}
                fill={`url(#${gradId})`}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
      <ul className="flex flex-col gap-3.5 border-t border-[#E5E7EB] pt-4 dark:border-border">
        {metrics.map((m) => (
          <li
            key={m.label}
            className="flex items-center justify-between gap-3 text-sm"
          >
            <div className="min-w-0">
              <p className="font-medium text-[#1F2937] dark:text-foreground">{m.label}</p>
              <p className="text-xs text-[#6B7280] dark:text-muted-foreground">{m.subvalue}</p>
            </div>
            <span
              className="inline-flex shrink-0 items-center gap-0.5 text-sm font-semibold tabular-nums"
              style={{ color: m.positive ? ACADEMY.positive : ACADEMY.negative }}
            >
              {m.positive ? (
                <ArrowUpRight className="size-4" aria-hidden />
              ) : (
                <ArrowDownRight className="size-4" aria-hidden />
              )}
              {m.change}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
