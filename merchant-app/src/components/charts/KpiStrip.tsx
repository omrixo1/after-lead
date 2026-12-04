import type { ReactNode } from 'react'

import { Sparkline } from '@/components/charts/Sparkline'
import { CHART_CSS_VARS } from '@/components/charts/chart-tokens'
import { cn } from '@/lib/utils'

export type KpiStripItem = {
  key: string
  label: string
  value: ReactNode
  /** Signed percent or absolute delta; rendered with ↗/↘. */
  delta?: number | null
  deltaLabel?: string
  sparkline?: number[]
  compareSparkline?: number[]
  onClick?: () => void
  active?: boolean
}

/**
 * List-page KPI strip §5/§8: one card, single horizontal row.
 * Narrow viewports scroll instead of wrapping.
 * Each item = label 13/650 + value + delta + 80×24 sparkline.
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
          const delta = item.delta
          return (
            <Comp
              key={item.key}
              type={item.onClick ? 'button' : undefined}
              onClick={item.onClick}
              aria-pressed={item.onClick ? item.active : undefined}
              className={cn(
                'flex w-[180px] shrink-0 items-start justify-between gap-3 px-4 py-3 text-start',
                i > 0 && 'border-s border-surface-border-subtle',
                item.onClick && 'transition-colors hover:bg-surface-secondary',
                item.active && 'bg-surface-secondary',
              )}
            >
              <div className="min-w-0">
                <p className="text-[13px] font-semibold leading-5 text-foreground">{item.label}</p>
                <p className="mt-0.5 text-[20px] font-semibold leading-7 tabular-nums text-foreground">
                  {item.value}
                </p>
                {delta != null && Number.isFinite(delta) ? (
                  <p
                    className="mt-0.5 text-[12px] font-semibold tabular-nums"
                    style={{
                      color: delta >= 0 ? CHART_CSS_VARS.deltaUp : CHART_CSS_VARS.deltaDown,
                    }}
                  >
                    {delta >= 0 ? '↗' : '↘'} {Math.abs(delta)}
                    {item.deltaLabel ?? '%'}
                  </p>
                ) : (
                  <p className="mt-0.5 text-[12px] text-transparent" aria-hidden>
                    —
                  </p>
                )}
              </div>
              {item.sparkline && item.sparkline.length > 1 ? (
                <Sparkline
                  values={item.sparkline}
                  compare={item.compareSparkline}
                  className="mt-1 shrink-0"
                />
              ) : (
                <span className="mt-1 inline-block h-6 w-20 shrink-0" aria-hidden />
              )}
            </Comp>
          )
        })}
      </div>
    </div>
  )
}
