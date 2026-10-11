import { ChevronLeft, ChevronRight } from 'lucide-react'

import { formatMonthYear } from '@/lib/idea-dump-constants'
import { cn } from '@/lib/utils'

type IdeaDumpMonthNavigatorProps = {
  value: Date
  onChange: (value: Date) => void
  className?: string
}

function addMonths(d: Date, delta: number) {
  return new Date(d.getFullYear(), d.getMonth() + delta, 1)
}

export function IdeaDumpMonthNavigator({ value, onChange, className }: IdeaDumpMonthNavigatorProps) {
  return (
    <div
      role="group"
      aria-label="Naviguer par mois"
      className={cn(
        'inline-flex items-center gap-0.5 rounded-lg border border-[#E8EAED] bg-[#F5F6F8] p-0.5',
        'dark:border-border dark:bg-muted/30',
        className,
      )}
    >
      <button
        type="button"
        aria-label="Mois précédent"
        onClick={() => onChange(addMonths(value, -1))}
        className={cn(
          'rounded-md p-1.5 text-[#6B7280] transition-colors',
          'hover:bg-white hover:text-[#121212] hover:shadow-sm',
          'dark:hover:bg-card dark:hover:text-foreground',
        )}
      >
        <ChevronLeft className="size-3.5" aria-hidden />
      </button>
      <span className="min-w-[7.5rem] rounded-md bg-white px-3 py-1.5 text-center text-xs font-medium text-[#121212] shadow-sm dark:bg-card dark:text-foreground">
        {formatMonthYear(value)}
      </span>
      <button
        type="button"
        aria-label="Mois suivant"
        onClick={() => onChange(addMonths(value, 1))}
        className={cn(
          'rounded-md p-1.5 text-[#6B7280] transition-colors',
          'hover:bg-white hover:text-[#121212] hover:shadow-sm',
          'dark:hover:bg-card dark:hover:text-foreground',
        )}
      >
        <ChevronRight className="size-3.5" aria-hidden />
      </button>
    </div>
  )
}
