import {
  memo,
  useEffect,
  useId,
  useMemo,
  useState,
  startTransition,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useMotionEnabled } from '@afterlead/ui'

import {
  layoutMetricSpark,
  METRIC_SPARK_STROKE_FADE_W,
  type MetricSparkKind,
  type MetricSparkPoint,
} from '@/components/analytics/metric-spark-path'
import { formatSparkBucketDate } from '@/components/charts/chart-format'
import {
  CHART_COMPARE,
  CHART_MOTION,
  CHART_THEME,
  chartBarStaggerMs,
  chartCardCascadeMs,
} from '@/components/charts/chart-tokens'
import { clearWillChangeOnEnd, svgSafeId } from '@/components/charts/use-chart-reveal'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export type MetricSparklineProps = {
  series: MetricSparkPoint[]
  kind?: MetricSparkKind
  /** Stagger index for card cascade (+60 ms / card, max 360 ms). */
  staggerIndex?: number
  /** Defer mount until idle so the big chart paints first. */
  defer?: boolean
  className?: string
  /** Soft empty baseline + label. */
  emptyLabel?: string
}

function useDeferredReady(defer: boolean): boolean {
  const [ready, setReady] = useState(!defer)
  useEffect(() => {
    if (!defer) return
    let cancelled = false
    const finish = () => {
      if (cancelled) return
      startTransition(() => setReady(true))
    }
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(finish, { timeout: 280 })
      return () => {
        cancelled = true
        window.cancelIdleCallback(id)
      }
    }
    const t = globalThis.setTimeout(finish, 0)
    return () => {
      cancelled = true
      globalThis.clearTimeout(t)
    }
  }, [defer])
  return ready
}

/**
 * MetricCard sparkline — pure SVG (d3-shape curveMonotoneX), 2× viewBox, non-scaling stroke.
 * Draw / fades: CHART_MOTION CSS vars only. Crossfade on dataset change (morph).
 */
function MetricSparklineView({
  series,
  kind = 'line',
  staggerIndex = 0,
  defer = true,
  className,
  emptyLabel,
}: MetricSparklineProps) {
  const ready = useDeferredReady(defer)
  const motion = useMotionEnabled()
  const { t, locale } = useI18n()
  const uid = svgSafeId(useId())
  const areaGradId = `mspark-area-${uid}`
  const strokeGradId = `mspark-stroke-${uid}`
  const layout = useMemo(() => layoutMetricSpark(series, kind), [series, kind])
  const datasetKey = `${layout.aggregate}|${layout.buckets.map((b) => `${b.day}:${b.value}`).join(',')}`
  const [shownKey, setShownKey] = useState(datasetKey)
  const [phase, setPhase] = useState<'idle' | 'draw' | 'crossfade'>('idle')
  const [tip, setTip] = useState<{ label: string; value: string; x: number } | null>(null)

  function tipLabel(day: string): string {
    const date = formatSparkBucketDate(day, layout.aggregate, locale)
    if (layout.aggregate === 'week') return t('analyticsUi.spark.weekOf', { date })
    if (layout.aggregate === 'month') return t('analyticsUi.spark.monthOf', { date })
    return date
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    const n = layout.buckets.length
    if (!n || rect.width <= 0) return
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
    const i = Math.min(n - 1, Math.round(ratio * (n - 1)))
    const b = layout.buckets[i]
    if (!b || b.value == null) {
      setTip(null)
      return
    }
    setTip({
      label: tipLabel(b.labelDay),
      value: String(b.value),
      x: ((i + 0.5) / n) * 100,
    })
  }

  useEffect(() => {
    if (!ready) return
    if (datasetKey === shownKey) return
    if (!motion) {
      setShownKey(datasetKey)
      setPhase('idle')
      return
    }
    // Period / filter change while already on screen → crossfade (no redraw from 0).
    if (shownKey) {
      setShownKey(datasetKey)
      setPhase('crossfade')
      const t = window.setTimeout(() => setPhase('idle'), CHART_MOTION.morphMs + 50)
      return () => window.clearTimeout(t)
    }
    setShownKey(datasetKey)
    setPhase('draw')
  }, [datasetKey, shownKey, motion, ready])

  useEffect(() => {
    // Draw once per mount (cached or not); skip only reduced-motion.
    if (!ready || !motion) return
    let cancel = false
    let id1 = 0
    let id2 = 0
    id1 = requestAnimationFrame(() => {
      id2 = requestAnimationFrame(() => {
        if (cancel) return
        setPhase('draw')
      })
    })
    const t = window.setTimeout(() => setPhase('idle'), CHART_MOTION.sparkMs + chartCardCascadeMs(staggerIndex) + 80)
    return () => {
      cancel = true
      cancelAnimationFrame(id1)
      cancelAnimationFrame(id2)
      window.clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  if (!ready) {
    return <div className={cn('h-12 w-full', className)} aria-hidden />
  }

  const hasValues = layout.buckets.some((b) => b.value != null && Number.isFinite(b.value))
  const delay = `${chartCardCascadeMs(staggerIndex)}ms`
  const anim = phase === 'draw' && motion
  const stroke = layout.strokeFadeFromX != null ? `url(#${strokeGradId})` : 'var(--chart-blue)'

  if (!hasValues) {
    // No baseline hairline — MetricCard omits the spark entirely when value is « — ».
    if (!emptyLabel) return <div className={cn('h-12 w-full', className)} aria-hidden />
    return (
      <div className={cn('flex h-12 w-full flex-col justify-end gap-1 px-4', className)}>
        <p className="text-details text-content-secondary">{emptyLabel}</p>
      </div>
    )
  }

  const lineStrokeProps = {
    fill: 'none' as const,
    strokeWidth: CHART_THEME.sparklineStroke,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    vectorEffect: 'non-scaling-stroke' as const,
    pathLength: 1,
  }

  return (
    <div
      className={cn(
        'metric-spark relative h-12 w-full overflow-visible',
        phase === 'crossfade' && 'metric-spark-crossfade',
        className,
      )}
      style={{ '--metric-spark-delay': delay } as CSSProperties}
      dir="ltr"
      onPointerMove={onPointerMove}
      onPointerLeave={() => setTip(null)}
    >
      {tip ? (
        <div
          className="pointer-events-none absolute top-1 z-10 -translate-x-1/2 rounded-lg bg-card px-2 py-1 text-details text-content shadow-pop"
          style={{ left: `${tip.x}%` }}
          role="tooltip"
        >
          <p className="whitespace-nowrap font-medium">{tip.label}</p>
          <p className="tabular-nums text-content-secondary">{tip.value}</p>
        </div>
      ) : null}
      {/* Area fill may stretch to the card; line layer keeps stroke via non-scaling-stroke. */}
      <svg
        viewBox={`0 0 ${layout.vb.w} ${layout.vb.h}`}
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 block h-full w-full overflow-visible"
        shapeRendering="geometricPrecision"
        aria-hidden
        style={{ overflow: 'visible' }}
      >
        <defs>
          <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
            <stop
              offset="0%"
              stopColor="var(--chart-blue)"
              style={{ stopOpacity: 'var(--metric-spark-area-opacity, 0.14)' }}
            />
            <stop offset="100%" stopColor="var(--chart-blue)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <line
          x1={0}
          x2={layout.vb.w}
          y1={layout.vb.h - 8}
          y2={layout.vb.h - 8}
          stroke="var(--chart-grid)"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
        {layout.areaPath ? (
          <path
            d={layout.areaPath}
            fill={`url(#${areaGradId})`}
            className={cn(anim && 'metric-spark-area')}
            onAnimationEnd={(e) => clearWillChangeOnEnd(e.currentTarget)}
          />
        ) : null}
        {layout.bars.map((b, i) => (
          <rect
            key={i}
            x={b.x}
            y={b.y}
            width={b.w}
            height={b.h}
            rx={Math.min(4, b.w / 2)}
            fill="var(--chart-blue)"
            className={cn(anim && 'metric-spark-bar')}
            style={{
              animationDelay: `calc(var(--metric-spark-delay, 0ms) + ${chartBarStaggerMs(i, layout.bars.length)}ms)`,
            }}
            onAnimationEnd={(e) => clearWillChangeOnEnd(e.currentTarget)}
          />
        ))}
      </svg>
      <svg
        viewBox={`0 0 ${layout.vb.w} ${layout.vb.h}`}
        preserveAspectRatio="none"
        className="absolute inset-0 block h-full w-full overflow-visible"
        shapeRendering="geometricPrecision"
        aria-hidden
        style={{ overflow: 'visible' }}
      >
        <defs>
          {layout.strokeFadeFromX != null ? (
            <linearGradient
              id={strokeGradId}
              gradientUnits="userSpaceOnUse"
              x1={layout.strokeFadeFromX}
              y1={0}
              x2={layout.strokeFadeFromX + METRIC_SPARK_STROKE_FADE_W}
              y2={0}
            >
              <stop offset="0%" stopColor="var(--chart-blue)" stopOpacity={0} />
              <stop offset="100%" stopColor="var(--chart-blue)" stopOpacity={1} />
            </linearGradient>
          ) : null}
        </defs>
        {layout.comparePath ? (
          <path
            d={layout.comparePath}
            stroke={CHART_COMPARE}
            strokeDasharray="2 6"
            {...lineStrokeProps}
            className={cn(anim && 'metric-spark-compare')}
            onAnimationEnd={(e) => clearWillChangeOnEnd(e.currentTarget)}
          />
        ) : null}
        {layout.linePath ? (
          <path
            d={layout.linePath}
            stroke={stroke}
            opacity={layout.singleDot ? 0.45 : 1}
            {...lineStrokeProps}
            className={cn(anim && 'metric-spark-line')}
            onAnimationEnd={(e) => clearWillChangeOnEnd(e.currentTarget)}
          />
        ) : null}
        {layout.singleDot ? (
          <circle
            cx={layout.singleDot.x}
            cy={layout.singleDot.y}
            r={3.5}
            fill="var(--chart-blue)"
            vectorEffect="non-scaling-stroke"
            className={cn(anim && 'metric-spark-area')}
          />
        ) : null}
      </svg>
    </div>
  )
}

export const MetricSparkline = memo(MetricSparklineView)
