import { memo, useId, type CSSProperties } from 'react'
import { CHART_COMPARE, CHART_THEME } from '@/components/charts/chart-tokens'
import { svgSafeId, useChartReveal } from '@/components/charts/use-chart-reveal'

/**
 * Mini sparkline §8: 80×24, 1.5px primary, optional dotted comparison, no axes/tooltip.
 * `openEnd`: the last bucket is still in progress, so its segment is drawn dotted.
 * Load reveal: left → right wipe (500 ms) when a new series arrives.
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
  const { run, revealing } = useChartReveal(
    `${revealKey}|${values.length}|${compare?.length ?? 0}`,
    CHART_THEME.revealSparklineMs,
  )
  const points = toPoints(values, width, height)
  if (!points) {
    return <span className={className} style={{ width, height, display: 'inline-block' }} aria-hidden />
  }
  const comparePoints = compare?.length ? toPoints(compare, width, height) : null
  const split = openEnd && points.length > 2
  const solid = split ? points.slice(0, -1) : points
  const open = split ? points.slice(-2) : null

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      aria-hidden
    >
      {revealing ? (
        <defs>
          <clipPath id={clipId}>
            <rect
              key={run}
              className="chart-reveal-rect"
              x={0}
              y={0}
              width={width}
              height={height}
              style={
                { transformOrigin: '0px 0px', '--chart-reveal-ms': `${CHART_THEME.revealSparklineMs}ms` } as CSSProperties
              }
            />
          </clipPath>
        </defs>
      ) : null}
      <g clipPath={revealing ? `url(#${clipId})` : undefined}>
        {comparePoints ? (
          <path
            d={toPath(comparePoints)}
            fill="none"
            stroke={CHART_COMPARE}
            strokeWidth={CHART_THEME.sparklineStroke}
            strokeDasharray={CHART_THEME.compareDash}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
        <path
          d={toPath(solid)}
          fill="none"
          stroke={color}
          strokeWidth={CHART_THEME.sparklineStroke}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {open ? (
          <path
            d={toPath(open)}
            fill="none"
            stroke={color}
            strokeWidth={CHART_THEME.sparklineStroke}
            strokeDasharray={CHART_THEME.unfinishedDash}
            strokeLinecap="round"
          />
        ) : null}
      </g>
    </svg>
  )
}

function toPoints(values: number[], width: number, height: number): Array<[number, number]> | null {
  if (values.length < 2) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const pad = 1
  const innerH = height - pad * 2
  const step = (width - pad * 2) / (values.length - 1)
  return values.map((v, i) => [pad + i * step, pad + innerH - ((v - min) / span) * innerH])
}

function toPath(points: Array<[number, number]>): string {
  return points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`).join(' ')
}

/** Memoised: a parent re-render with the same data does not re-render Recharts. */
export const Sparkline = memo(SparklineView)
