import { area as d3Area, line as d3Line, curveMonotoneX } from 'd3-shape'
import { memo, useId, useMemo, type CSSProperties } from 'react'
import { CHART_COMPARE, CHART_MOTION, CHART_THEME } from '@/components/charts/chart-tokens'
import { clearWillChangeOnEnd, svgSafeId, useChartReveal } from '@/components/charts/use-chart-reveal'

/**
 * Mini sparkline §8: display 80×24, viewBox 2×, curveMonotoneX, 1.75 px non-scaling stroke.
 * `openEnd`: the last bucket is still in progress, so its segment is drawn dotted.
 * Load reveal: left → right wipe (CHART_MOTION.sparkMs) when a new series arrives.
 */
function SparklineView({
  values,
  compare,
  color = 'var(--chart-blue)',
  width = CHART_THEME.sparklineSize.w,
  height = CHART_THEME.sparklineSize.h,
  openEnd = false,
  revealKey = 0,
  className,
}: {
  values: number[]
  compare?: number[]
  color?: string
  width?: number
  height?: number
  openEnd?: boolean
  /** Bump to replay the reveal for a freshly loaded series of the same length. */
  revealKey?: number
  className?: string
}) {
  const clipId = `spark-reveal-${svgSafeId(useId())}`
  const { run, revealing, hostRef } = useChartReveal(
    `${revealKey}|${values.length}|${compare?.length ?? 0}`,
    CHART_MOTION.sparkMs,
    CHART_MOTION.morphMs,
  )
  const vb = CHART_THEME.sparklineViewBox
  const layout = useMemo(() => buildSparkPaths(values, compare, vb.w, vb.h, openEnd), [
    values,
    compare,
    vb.w,
    vb.h,
    openEnd,
  ])
  if (!layout) {
    return <span className={className} style={{ width, height, display: 'inline-block' }} aria-hidden />
  }

  return (
    <div ref={hostRef} className={className} style={{ width, height, display: 'inline-block', overflow: 'visible' }}>
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${vb.w} ${vb.h}`}
      preserveAspectRatio="none"
      shapeRendering="geometricPrecision"
      aria-hidden
      style={{ overflow: 'visible', '--chart-reveal-ms': 'var(--chart-spark-ms)' } as CSSProperties}
    >
      {revealing ? (
        <defs>
          <clipPath id={clipId}>
            <rect
              key={run}
              className="chart-reveal-rect"
              x={0}
              y={0}
              width={vb.w}
              height={vb.h}
              style={{ transformOrigin: '0px 0px' } as CSSProperties}
              onAnimationEnd={(e) => clearWillChangeOnEnd(e.currentTarget)}
            />
          </clipPath>
        </defs>
      ) : null}
      <g clipPath={revealing ? `url(#${clipId})` : undefined}>
        {layout.areaPath ? (
          <path d={layout.areaPath} fill={color} fillOpacity={0.12} />
        ) : null}
        {layout.comparePath ? (
          <path
            d={layout.comparePath}
            fill="none"
            stroke={CHART_COMPARE}
            strokeWidth={CHART_THEME.sparklineStroke}
            strokeDasharray={CHART_THEME.compareDash}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
        {layout.solidPath ? (
          <path
            d={layout.solidPath}
            fill="none"
            stroke={color}
            strokeWidth={CHART_THEME.sparklineStroke}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            opacity={layout.singleDot ? 0.45 : 1}
          />
        ) : null}
        {layout.openPath ? (
          <path
            d={layout.openPath}
            fill="none"
            stroke={color}
            strokeWidth={CHART_THEME.sparklineStroke}
            strokeDasharray={CHART_THEME.unfinishedDash}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
        {layout.singleDot ? (
          <circle cx={layout.singleDot.x} cy={layout.singleDot.y} r={3} fill={color} />
        ) : null}
      </g>
    </svg>
    </div>
  )
}

type SparkLayout = {
  solidPath: string | null
  openPath: string | null
  comparePath: string | null
  areaPath: string | null
  singleDot: { x: number; y: number } | null
}

function buildSparkPaths(
  values: number[],
  compare: number[] | undefined,
  width: number,
  height: number,
  openEnd: boolean,
): SparkLayout | null {
  if (!values.length) return null
  const scale = sparkScale(values, compare)
  const pts = toPoints(values, width, height, scale)
  if (!pts.length) return null

  const lineGen = d3Line<[number, number]>()
    .x((d) => d[0])
    .y((d) => d[1])
    .curve(curveMonotoneX)
  const areaGen = d3Area<[number, number]>()
    .x((d) => d[0])
    .y0(height - 1)
    .y1((d) => d[1])
    .curve(curveMonotoneX)

  if (pts.length === 1) {
    const [x, y] = pts[0]!
    return {
      solidPath: `M0,${y.toFixed(2)} L${width},${y.toFixed(2)}`,
      openPath: null,
      comparePath: null,
      areaPath: `M0,${(height - 1).toFixed(2)} L0,${y.toFixed(2)} L${width},${y.toFixed(2)} L${width},${(height - 1).toFixed(2)} Z`,
      singleDot: { x, y },
    }
  }

  const split = openEnd && pts.length > 2
  const solid = split ? pts.slice(0, -1) : pts
  const open = split ? pts.slice(-2) : null
  const comparePts = compare?.length ? toPoints(compare, width, height, scale) : null

  return {
    solidPath: lineGen(solid),
    openPath: open ? lineGen(open) : null,
    comparePath: comparePts && comparePts.length >= 2 ? lineGen(comparePts) : null,
    areaPath: areaGen(solid),
    singleDot: null,
  }
}

type SparkScale = { min: number; max: number }

/** Shared y-scale: domain max × 1.15 and ~3 px inset so the stroke (and dashed compare) stay inside. */
function sparkScale(values: number[], compare?: number[]): SparkScale {
  const all = compare?.length ? [...values, ...compare] : values
  const min = Math.min(...all)
  const rawMax = Math.max(...all)
  const max = rawMax === min ? rawMax + 1 : min + (rawMax - min) * 1.15
  return { min, max }
}

function toPoints(
  values: number[],
  width: number,
  height: number,
  scale: SparkScale,
): Array<[number, number]> {
  if (!values.length) return []
  const span = scale.max - scale.min || 1
  // ViewBox is 2× the 28 px slot → 6 units ≈ 3 px.
  const padY = 6
  const padX = 2
  const innerH = height - padY * 2
  if (values.length === 1) {
    const y = padY + innerH - ((values[0]! - scale.min) / span) * innerH
    return [[width / 2, y]]
  }
  const step = (width - padX * 2) / (values.length - 1)
  return values.map((v, i) => [padX + i * step, padY + innerH - ((v - scale.min) / span) * innerH])
}

/** Memoised: a parent re-render with the same data does not re-render Recharts. */
export const Sparkline = memo(SparklineView)
