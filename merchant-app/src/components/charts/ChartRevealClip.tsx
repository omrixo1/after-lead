import type { CSSProperties } from 'react'
import { usePlotArea } from 'recharts'

/** Bleed so 2 px strokes on the plot edges are not cut. */
const PAD = 6

/**
 * Recharts child: a clipPath whose rect wipes left → right across the plot area. Lines opt in
 * through `clip-path: var(--chart-reveal-clip)` while the chart carries `chart-revealing`.
 */
export function ChartRevealClip({ id, run, durationMs }: { id: string; run: number; durationMs: number }) {
  const plot = usePlotArea()
  if (!plot) return null
  const x = plot.x - PAD
  return (
    <defs>
      <clipPath id={id}>
        <rect
          key={run}
          className="chart-reveal-rect"
          x={x}
          y={plot.y - PAD}
          width={plot.width + PAD * 2}
          height={plot.height + PAD * 2}
          style={{ transformOrigin: `${x}px 0px`, '--chart-reveal-ms': `${durationMs}ms` } as CSSProperties}
        />
      </clipPath>
    </defs>
  )
}
