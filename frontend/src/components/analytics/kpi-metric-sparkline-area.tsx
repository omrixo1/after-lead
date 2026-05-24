import { useId, useMemo } from 'react'
import { Area, AreaChart, YAxis } from 'recharts'

import { ChartBox } from '@/components/charts/ChartBox'
import { cn } from '@/lib/utils'

type KpiMetricSparklineAreaProps = {
  data: number[]
  stroke: string
  positive?: boolean
  className?: string
  heightClass?: string
}

function buildChartModel(data: number[]) {
  const values = data.map((v) => (Number.isFinite(v) ? v : 0))
  if (values.length < 2) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min
  const pad = span > 0 ? span * 0.14 : Math.max(Math.abs(max) * 0.08, 1)
  return {
    points: values.map((value, i) => ({ i, value })),
    yMin: min - pad,
    yMax: max + pad,
  }
}

/** Mini area chart (style shadcn/ui) — sparkline KPI compact et lisible. */
export function KpiMetricSparklineArea({
  data,
  stroke,
  positive = true,
  className,
  heightClass = 'h-[30px]',
}: KpiMetricSparklineAreaProps) {
  const uid = useId().replace(/:/g, '')
  const fillGradId = `kpi-fill-${uid}`
  const strokeGradId = `kpi-stroke-${uid}`

  const model = useMemo(() => buildChartModel(data), [data])
  if (!model) return null

  const lineStroke = positive ? stroke : '#EF4444'
  const lastIndex = model.points.length - 1

  return (
    <div
      className={cn(
        'relative w-full overflow-hidden',
        '[mask-image:linear-gradient(to_right,transparent_0%,black_12%,black_88%,transparent_100%)]',
        className,
      )}
      aria-hidden
    >
      <ChartBox className={cn('pointer-events-none w-full select-none', heightClass)}>
        <AreaChart data={model.points} margin={{ top: 4, right: 3, left: 3, bottom: 2 }}>
          <defs>
            <linearGradient id={fillGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={lineStroke} stopOpacity={0.28} />
              <stop offset="55%" stopColor={lineStroke} stopOpacity={0.1} />
              <stop offset="100%" stopColor={lineStroke} stopOpacity={0} />
            </linearGradient>
            <linearGradient id={strokeGradId} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={lineStroke} stopOpacity={0.35} />
              <stop offset="50%" stopColor={lineStroke} stopOpacity={0.95} />
              <stop offset="100%" stopColor={lineStroke} stopOpacity={1} />
            </linearGradient>
          </defs>
          <YAxis hide domain={[model.yMin, model.yMax]} />
          <Area
            type="monotone"
            dataKey="value"
            stroke={`url(#${strokeGradId})`}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill={`url(#${fillGradId})`}
            isAnimationActive={false}
            dot={(props) => {
              if (props.index !== lastIndex || props.cx == null || props.cy == null) return null
              return (
                <circle
                  cx={props.cx}
                  cy={props.cy}
                  r={2.25}
                  fill={lineStroke}
                  stroke="var(--brand-white, #fff)"
                  strokeWidth={1.25}
                  className="dark:stroke-[var(--brand-black,#0a0a0a)]"
                />
              )
            }}
            activeDot={false}
          />
        </AreaChart>
      </ChartBox>
    </div>
  )
}

/** Placeholder courbe pour le skeleton de chargement. */
export function KpiMetricSparklineSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'relative h-[30px] w-full overflow-hidden',
        '[mask-image:linear-gradient(to_right,transparent_0%,black_12%,black_88%,transparent_100%)]',
        className,
      )}
      aria-hidden
    >
      <svg viewBox="0 0 120 30" preserveAspectRatio="none" className="h-full w-full">
        <defs>
          <linearGradient id="kpi-sk-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity={0.18} />
            <stop offset="100%" stopColor="currentColor" stopOpacity={0} />
          </linearGradient>
        </defs>
        <path
          d="M0,20 C18,10 32,24 52,13 S88,22 120,9 L120,30 L0,30 Z"
          fill="url(#kpi-sk-fill)"
          className="text-muted-foreground/30"
        />
        <path
          d="M0,20 C18,10 32,24 52,13 S88,22 120,9"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          className="text-muted-foreground/45"
        />
        <circle cx="120" cy="9" r="2.25" className="fill-muted-foreground/45" />
      </svg>
    </div>
  )
}
