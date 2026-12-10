import { cn } from '@/lib/utils'

/** Shopify-style segmented control — grey track, sliding white thumb feel via selected pill. */
export function AnalyticsSegmented<T extends string>({
  value,
  onChange,
  options,
  'aria-label': ariaLabel,
  className,
}: {
  value: T
  onChange: (next: T) => void
  options: Array<{ id: T; label: string }>
  'aria-label'?: string
  className?: string
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex h-7 items-center gap-0.5 rounded-full bg-surface-secondary p-0.5',
        className,
      )}
    >
      {options.map((opt) => {
        const selected = opt.id === value
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(opt.id)}
            className={cn(
              'text-button h-6 rounded-full px-2.5 transition-colors',
              selected
                ? 'bg-card text-content shadow-card'
                : 'text-content-secondary hover:text-content',
            )}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
