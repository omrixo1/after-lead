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
 * List-page KPI strip §5/§8: one card, items separated by 1px dividers.
 * Each item = label 13/650 + value + delta + optional 80×24 sparkline.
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
      className={cn(
        'mb-4 grid overflow-hidden rounded-xl bg-surface-2 shadow-card',
        items.length <= 2
          ? 'grid-cols-2'
          : items.length === 3
            ? 'grid-cols-2 sm:grid-cols-3'
            : items.length === 4
              ? 'grid-cols-2 sm:grid-cols-4'
              : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5',
        className,
      )}
    >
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
              'flex min-w-0 items-start justify-between gap-3 px-4 py-3 text-start',
              i > 0 && 'border-s border-[#ebebeb] dark:border-white/[0.08]',
              item.onClick && 'transition-colors hover:bg-[#f7f7f7] dark:hover:bg-[#212121]',
              item.active && 'bg-[#f7f7f7] dark:bg-[#212121]',
            )}
          >
            <div className="min-w-0">
              <p className="text-[13px] font-semibold leading-5 text-[#101010] dark:text-[#f1f1f1]">
                {item.label}
              </p>
              <p className="mt-0.5 text-[20px] font-semibold leading-7 tabular-nums text-[#101010] dark:text-[#f1f1f1]">
                {item.value}
              </p>
              {delta != null && Number.isFinite(delta) ? (
                <p
                  className="mt-0.5 text-[12px] font-semibold tabular-nums"
                  style={{ color: delta >= 0 ? CHART_CSS_VARS.deltaUp : CHART_CSS_VARS.deltaDown }}
                >
                  {delta >= 0 ? '↗' : '↘'} {Math.abs(delta)}
                  {item.deltaLabel ?? '%'}
                </p>
              ) : null}
            </div>
            {item.sparkline && item.sparkline.length > 1 ? (
              <Sparkline
                values={item.sparkline}
                compare={item.compareSparkline}
                className="mt-1 shrink-0"
              />
            ) : null}
          </Comp>
        )
      })}
    </div>
  )
}
