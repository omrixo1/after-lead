import { memo, useId } from 'react'

import { cn } from '@/lib/utils'

type KpiMetricSparklineAreaProps = {
  data: number[]
  stroke: string
  positive?: boolean
  className?: string
  heightClass?: string
}

function MiniSparkline({
  data,
  color,
  gradientId,
}: {
  data: number[]
  color: string
  gradientId: string
}) {
  const w = 120
  const h = 40
  const values = data.map((v) => (Number.isFinite(v) ? v : 0))
  if (values.length < 2) return null

  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min
  const pad = span > 0 ? span * 0.14 : Math.max(Math.abs(max) * 0.08, 1)
  const yMin = min - pad
  const yMax = max + pad
  const range = yMax - yMin || 1

  const pts = values.map((v, i) => [
    (i / (values.length - 1)) * w,
    h - ((v - yMin) / range) * h,
  ] as const)

  const linePath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`)
    .join(' ')

  const fillPath =
    linePath + ` L${w},${h} L0,${h} Z`

  const last = pts[pts.length - 1]!

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="h-full w-full">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.28} />
          <stop offset="55%" stopColor={color} stopOpacity={0.1} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={fillPath} fill={`url(#${gradientId})`} />
      <path d={linePath} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle
        cx={last[0]}
        cy={last[1]}
        r={2.25}
        fill={color}
        stroke="var(--brand-white, #fff)"
        strokeWidth={1.25}
        className="dark:stroke-[var(--brand-black,#0a0a0a)]"
      />
    </svg>
  )
}

/** Mini sparkline SVG — remplace Recharts AreaChart pour les KPI. */
export const KpiMetricSparklineArea = memo(function KpiMetricSparklineArea({
  data,
  stroke,
  positive = true,
  className,
  heightClass = 'h-[30px]',
}: KpiMetricSparklineAreaProps) {
  const uid = useId().replace(/:/g, '')
  const gradientId = `kpi-spark-fill-${uid}`
  const lineStroke = positive ? stroke : '#EF4444'

  if (!data || data.length < 2) return null

  return (
    <div
      className={cn(
        'relative w-full overflow-hidden',
        heightClass,
        '[mask-image:linear-gradient(to_right,transparent_0%,black_12%,black_88%,transparent_100%)]',
        className,
      )}
      aria-hidden
    >
      <MiniSparkline data={data} color={lineStroke} gradientId={gradientId} />
    </div>
  )
})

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
