import type { ChartSeriesDef } from '@/components/charts/chart-export'
import { CHART_CSS_VARS } from '@/components/charts/chart-tokens'
import { cn } from '@/lib/utils'

/** Centered under-chart legend §8: 8px round dot + 12px #616161 label. */
export function ChartLegend({
  series,
  hiddenKeys,
  onToggle,
  className,
}: {
  series: ChartSeriesDef[]
  hiddenKeys?: Set<string>
  onToggle?: (key: string) => void
  className?: string
}) {
  return (
    <ul className={cn('mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5', className)}>
      {series.map((s) => {
        const off = hiddenKeys?.has(s.key)
        const Comp = onToggle ? 'button' : 'span'
        return (
          <li key={s.key}>
            <Comp
              type={onToggle ? 'button' : undefined}
              onClick={onToggle ? () => onToggle(s.key) : undefined}
              className={cn(
                'inline-flex items-center gap-1.5 text-body-sm transition-opacity',
                off && 'opacity-40',
                onToggle && 'cursor-pointer',
              )}
              style={{ color: CHART_CSS_VARS.legend }}
              aria-pressed={onToggle ? !off : undefined}
            >
              <span className="size-2 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden />
              {s.label}
            </Comp>
          </li>
        )
      })}
    </ul>
  )
}
