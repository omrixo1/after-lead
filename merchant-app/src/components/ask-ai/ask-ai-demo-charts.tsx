import { useEffect, useState } from 'react'

import { cn } from '@/lib/utils'

/** Mini visualisations animées pour les tuiles « Décrivez, on visualise » — same palette as ChartCard. */

const LINE_COLOR = 'var(--chart-blue)'
const BAR_COLORS = [
  'var(--chart-blue)',
  'var(--chart-yellow)',
  'var(--chart-pink)',
  'var(--chart-purple)',
  'var(--chart-teal)',
] as const

export function DemoLineChart({ active }: { active?: boolean }) {
  const [t, setT] = useState(0)
  useEffect(() => {
    if (active === false) return
    const id = window.setInterval(() => setT((x) => (x + 1) % 24), 180)
    return () => window.clearInterval(id)
  }, [active])
  const pts = Array.from({ length: 8 }, (_, i) => {
    const x = 8 + i * 14
    const wave = Math.sin((i + t * 0.35) * 0.7) * 10
    const y = 28 - wave - i * 1.2
    return `${x},${y}`
  }).join(' ')
  const draw = Math.min(1, (t % 24) / 16)
  const lastX = 8 + 7 * 14
  const lastY = 28 - Math.sin((7 + t * 0.35) * 0.7) * 10 - 7 * 1.2
  return (
    <svg viewBox="0 0 112 40" className="h-full w-full" aria-hidden>
      {[8, 18, 28].map((y) => (
        <line
          key={y}
          x1="4"
          x2="108"
          y1={y}
          y2={y}
          stroke="var(--chart-grid)"
          strokeWidth="1"
          strokeDasharray="2 3"
        />
      ))}
      <polyline
        points={pts}
        fill="none"
        stroke={LINE_COLOR}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        strokeDasharray={1}
        strokeDashoffset={1 - draw}
      />
      <circle
        cx={lastX}
        cy={lastY}
        r="2.5"
        fill={LINE_COLOR}
        opacity={draw > 0.85 ? 1 : 0}
      />
    </svg>
  )
}

export function DemoBarChart({ active }: { active?: boolean }) {
  const [grow, setGrow] = useState(0)
  useEffect(() => {
    if (active === false) return
    setGrow(0)
    const id = window.setInterval(() => {
      setGrow((g) => (g >= 1 ? 0 : Math.min(1, g + 0.08)))
    }, 120)
    return () => window.clearInterval(id)
  }, [active])
  const heights = [0.45, 0.7, 0.55, 0.9, 0.62]
  return (
    <svg viewBox="0 0 112 40" className="h-full w-full" aria-hidden>
      {[8, 18, 28].map((y) => (
        <line
          key={y}
          x1="4"
          x2="108"
          y1={y}
          y2={y}
          stroke="var(--chart-grid)"
          strokeWidth="1"
          strokeDasharray="2 3"
        />
      ))}
      {heights.map((h, i) => {
        const barH = 28 * h * grow
        return (
          <rect
            key={i}
            x={12 + i * 18}
            y={36 - barH}
            width="10"
            height={barH}
            rx="0"
            fill={BAR_COLORS[i]!}
            opacity={0.9}
          />
        )
      })}
    </svg>
  )
}

export function DemoKpiTicker({ active }: { active?: boolean }) {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (active === false) return
    setN(0)
    const id = window.setInterval(() => {
      setN((x) => (x >= 87 ? 0 : x + 3))
    }, 90)
    return () => window.clearInterval(id)
  }, [active])
  return (
    <div className="flex h-full flex-col items-center justify-center gap-0.5">
      <span className="text-[22px] font-semibold tabular-nums tracking-tight text-[var(--ask-ai-fg)]">
        {n}
        <span className="text-[14px]" style={{ color: 'var(--chart-green)' }}>
          %
        </span>
      </span>
      <span className="text-[10px] uppercase tracking-wide text-[var(--ask-ai-muted)]">
        conf.
      </span>
    </div>
  )
}

export function DemoVizPreview({
  kind,
  caption,
  className,
}: {
  kind: 'line' | 'bars' | 'kpi'
  caption: string
  className?: string
}) {
  return (
    <div className={cn('flex h-full flex-col', className)}>
      <div className="min-h-0 flex-1 px-2 pt-2">
        {kind === 'line' ? <DemoLineChart /> : null}
        {kind === 'bars' ? <DemoBarChart /> : null}
        {kind === 'kpi' ? <DemoKpiTicker /> : null}
      </div>
      <p className="truncate px-2.5 pb-2 pt-1 text-center text-[11px] text-[var(--ask-ai-muted)]">
        {caption}
      </p>
    </div>
  )
}
