import type { ReactNode } from 'react'

import { Sparkline } from '@/components/charts/Sparkline'
import { CHART_CSS_VARS } from '@/components/charts/chart-tokens'
import { cn } from '@/lib/utils'

export type KpiStripItem = {
  key: string
  label: string
  value: ReactNode
  /**
   * Signed percent delta.
   * `null` / non-finite → "—" (previous period was 0 or unknown).
   * `0` → "0%" neutral, no arrow.
   */
  delta?: number | null
  deltaLabel?: string
  /**
   * Invert colours: increase = red, decrease = green (Retours / Annulées).
   */
  deltaInvert?: boolean
  sparkline?: number[]
  compareSparkline?: number[]
  onClick?: () => void
  active?: boolean
}

function formatDelta(
  delta: number | null | undefined,
  invert: boolean,
  suffix: string,
): { text: string; color: string } | null {
  if (delta == null || !Number.isFinite(delta)) {
    return { text: '—', color: 'var(--muted-foreground, #8a8a8a)' }
  }
  if (delta === 0) {
    return { text: `0${suffix}`, color: 'var(--muted-foreground, #8a8a8a)' }
  }
  const up = delta > 0
  const good = invert ? !up : up
  return {
    text: `${up ? '↗' : '↘'} ${Math.abs(delta)}${suffix}`,
    color: good ? CHART_CSS_VARS.deltaUp : CHART_CSS_VARS.deltaDown,
  }
}

/**
 * List-page KPI strip §5/§8: one card, single horizontal row.
 * Label alone on first line (no wrap — truncate + title); value + sparkline on second.
 */
export function KpiStrip({
  items,
  className,
  'aria-label': ariaLabel,
}: {
  items: KpiStripItem[]
  className?: string
  'aria-label'?: string
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn('mb-4 overflow-x-auto rounded-xl bg-card shadow-card', className)}
    >
      <div className="flex min-w-max">
        {items.map((item, i) => {
          const Comp = item.onClick ? 'button' : 'div'
          const delta = formatDelta(item.delta, Boolean(item.deltaInvert), item.deltaLabel ?? '%')
          return (
            <Comp
              key={item.key}
              type={item.onClick ? 'button' : undefined}
              onClick={item.onClick}
              aria-pressed={item.onClick ? item.active : undefined}
              className={cn(
                'flex w-[200px] shrink-0 flex-col gap-1 px-4 py-3 text-start',
                i > 0 && 'border-s border-surface-border-subtle',
                item.onClick && 'transition-colors hover:bg-surface-secondary',
                item.active && 'bg-surface-secondary',
              )}
            >
              <p
                className="truncate whitespace-nowrap text-[13px] font-semibold leading-5 text-foreground"
                title={item.label}
              >
                {item.label}
              </p>
              <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[20px] font-semibold leading-7 tabular-nums text-foreground">
                    {item.value}
                  </p>
                  {delta ? (
                    <p
                      className="mt-0.5 text-[12px] font-semibold tabular-nums"
                      style={{ color: delta.color }}
                    >
                      {delta.text}
                    </p>
                  ) : null}
                </div>
                {item.sparkline && item.sparkline.length > 1 ? (
                  <Sparkline
                    values={item.sparkline}
                    compare={item.compareSparkline}
                    className="mb-0.5 shrink-0"
                  />
                ) : (
                  <span className="mb-0.5 inline-block h-6 w-20 shrink-0" aria-hidden />
                )}
              </div>
            </Comp>
          )
        })}
      </div>
    </div>
  )
}
