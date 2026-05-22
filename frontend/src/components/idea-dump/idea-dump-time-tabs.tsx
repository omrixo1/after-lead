import type { IdeaTimeFilter } from '@/lib/idea-dump-constants'
import { IDEA_TIME_FILTERS } from '@/lib/idea-dump-constants'
import { cn } from '@/lib/utils'

type IdeaDumpTimeTabsProps = {
  /** `null` = aucun onglet sélectionné (ex. filtre par mois via le navigateur). */
  value: IdeaTimeFilter | null
  onChange: (value: IdeaTimeFilter) => void
  className?: string
}

export function IdeaDumpTimeTabs({ value, onChange, className }: IdeaDumpTimeTabsProps) {
  return (
    <div
      role="tablist"
      aria-label="Filtrer par période"
      className={cn(
        'inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-lg border border-[#E8EAED] bg-[#F5F6F8] p-0.5',
        'dark:border-border dark:bg-muted/30',
        className,
      )}
    >
      {IDEA_TIME_FILTERS.map((tab) => {
        const active = value === tab.id
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={cn(
              'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
              active
                ? 'bg-white text-[#121212] shadow-sm dark:bg-card dark:text-foreground'
                : 'text-[#6B7280] hover:text-[#374151] dark:text-muted-foreground dark:hover:text-foreground',
            )}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}
