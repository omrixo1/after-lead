import { useMemo, useState } from 'react'

import { AnimatedDualMoney } from '@/components/analytics/dual-money'
import { cn } from '@/lib/utils'

export type StatusDonutDatum = {
  label: string
  value: number
  color: string
  id?: string
}

type StatusDonutProps = {
  data: StatusDonutDatum[]
  totalAmount: number
  fxRate?: number | null
  centerLabel?: string
  orderCount?: number
  animate?: boolean
}

const SEGMENT_GAP = 4

/** Donut SVG avec centre HTML — montants dual-devise lisibles. */
export function StatusDonut({
  data,
  totalAmount,
  fxRate,
  centerLabel = 'Revenu total',
  orderCount,
  animate = true,
}: StatusDonutProps) {
  const [activeId, setActiveId] = useState<string | null>(null)

  const total = useMemo(() => data.reduce((s, d) => s + d.value, 0), [data])
  const size = 192
  const r = 68
  const cx = size / 2
  const cy = size / 2
  const strokeW = 24
  const circumference = 2 * Math.PI * r

  const slices = useMemo(() => {
    if (!total) return []
    let offset = 0
    return data.map((d, index) => {
      const pct = d.value / total
      const rawDash = pct * circumference
      const dash = Math.max(0, rawDash - SEGMENT_GAP)
      const slice = {
        ...d,
        id: d.id ?? String(index),
        dash,
        gap: circumference - dash,
        offset,
        pct,
      }
      offset += rawDash
      return slice
    })
  }, [circumference, data, total])

  if (!total || slices.length === 0) {
    return (
      <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 text-center">
        <div className="relative size-40">
          <div className="absolute inset-0 rounded-full border-[24px] border-[#E5E7EB] dark:border-border" />
          <div className="absolute inset-0 flex flex-col items-center justify-center px-4">
            <span className="text-2xl font-semibold tabular-nums text-[#9CA3AF]">—</span>
            <span className="mt-1 text-[10px] font-medium uppercase tracking-wider text-[#9CA3AF]">
              {centerLabel}
            </span>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Aucun revenu sur la période</p>
      </div>
    )
  }

  const activeSlice = activeId ? slices.find((s) => s.id === activeId) : null
  const displayAmount = activeSlice?.value ?? totalAmount
  const displayLabel = activeSlice ? activeSlice.label : centerLabel
  const displayPct = activeSlice ? activeSlice.pct : 1

  return (
    <div className="flex flex-col items-center">
      <div
        className="relative"
        style={{ width: size, height: size }}
        onMouseLeave={() => setActiveId(null)}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          aria-label="Répartition du revenu par statut commande"
          className="block"
          role="img"
        >
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            className="stroke-[#EEF2FF] dark:stroke-indigo-950/40"
            strokeWidth={strokeW}
          />
          <g transform={`rotate(-90 ${cx} ${cy})`}>
            {slices.map((s) => {
              const dimmed = activeId != null && activeId !== s.id
              return (
                <circle
                  key={s.id}
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={strokeW}
                  strokeDasharray={`${s.dash} ${s.gap}`}
                  strokeDashoffset={-s.offset}
                  strokeLinecap="round"
                  className={cn(
                    'cursor-pointer transition-[opacity,stroke-width] duration-200',
                    dimmed ? 'opacity-35' : 'opacity-100',
                  )}
                  style={
                    activeId === s.id
                      ? { filter: 'drop-shadow(0 0 6px color-mix(in srgb, currentColor 40%, transparent))' }
                      : undefined
                  }
                  onMouseEnter={() => setActiveId(s.id)}
                  onFocus={() => setActiveId(s.id)}
                  onBlur={() => setActiveId(null)}
                  tabIndex={0}
                  role="button"
                  aria-label={`${s.label} : ${(s.pct * 100).toFixed(1)} %`}
                />
              )
            })}
          </g>
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
          <AnimatedDualMoney
            value={displayAmount}
            fxRate={fxRate}
            enabled={animate}
            className={cn(
              'text-xl font-bold tabular-nums leading-tight text-[#1F2937] transition-all duration-200 dark:text-foreground',
              activeSlice ? 'text-[#4338CA] dark:text-indigo-300' : '',
            )}
            secondaryClassName="block text-[11px] font-normal text-[#6B7280] dark:text-muted-foreground"
          />
          <span className="mt-1 max-w-[120px] truncate text-[10px] font-medium uppercase tracking-wider text-[#6B7280] dark:text-muted-foreground">
            {displayLabel}
          </span>
          {activeSlice ? (
            <span className="mt-0.5 text-xs font-semibold tabular-nums text-[#4338CA] dark:text-indigo-300">
              {(displayPct * 100).toFixed(1)} %
            </span>
          ) : orderCount != null && orderCount > 0 ? (
            <span className="mt-0.5 text-[11px] tabular-nums text-[#9CA3AF]">
              {orderCount.toLocaleString('fr-FR')} cmd.
            </span>
          ) : null}
        </div>
      </div>
    </div>
  )
}
