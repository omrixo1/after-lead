import { cn } from '@/lib/utils'

const segmentedViewTabClass = (active: boolean) =>
  cn(
    'min-w-0 flex-1 rounded-lg px-2 py-2 text-center text-sm font-medium transition-colors sm:px-3',
    active
      ? 'bg-white text-[#1F2937] shadow-sm dark:bg-card dark:text-foreground'
      : 'text-muted-foreground hover:text-foreground',
  )

export type ErpSegmentedViewOption<T extends string> = {
  value: T
  label: string
}

type ErpSegmentedViewBarProps<T extends string> = {
  options: readonly ErpSegmentedViewOption<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  className?: string
}

/** Barre de vues segmentées (style Pack & Pick). */
export function ErpSegmentedViewBar<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: ErpSegmentedViewBarProps<T>) {
  return (
    <div
      className={cn(
        'flex w-full gap-1 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/80 p-1 dark:border-border dark:bg-muted/20 sm:gap-1.5',
        className,
      )}
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((option) => {
        const active = value === option.value
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={segmentedViewTabClass(active)}
            aria-pressed={active}
          >
            <span className="truncate">{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}
