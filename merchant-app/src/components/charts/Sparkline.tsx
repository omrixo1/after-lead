import { CHART_COMPARE, CHART_THEME } from '@/components/charts/chart-tokens'

/**
 * Mini sparkline §8: 80×24, 1.5px primary, optional dotted comparison, no axes/tooltip.
 */
export function Sparkline({
  values,
  compare,
  color = 'var(--chart-blue)',
  width = CHART_THEME.sparklineSize.w,
  height = CHART_THEME.sparklineSize.h,
  className,
}: {
  values: number[]
  compare?: number[]
  color?: string
  width?: number
  height?: number
  className?: string
}) {
  const path = toPath(values, width, height)
  const comparePath = compare?.length ? toPath(compare, width, height) : null
  if (!path) {
    return <span className={className} style={{ width, height, display: 'inline-block' }} aria-hidden />
  }
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      aria-hidden
    >
      {comparePath ? (
        <path
          d={comparePath}
          fill="none"
          stroke={CHART_COMPARE}
          strokeWidth={CHART_THEME.sparklineStroke}
          strokeDasharray={CHART_THEME.compareDash}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
      <path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={CHART_THEME.sparklineStroke}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function toPath(values: number[], width: number, height: number): string | null {
  if (values.length < 2) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const pad = 1
  const innerH = height - pad * 2
  const step = (width - pad * 2) / (values.length - 1)
  return values
    .map((v, i) => {
      const x = pad + i * step
      const y = pad + innerH - ((v - min) / span) * innerH
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`
    })
    .join(' ')
}
