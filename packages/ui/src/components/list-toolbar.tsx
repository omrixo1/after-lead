import { Filter, Search } from 'lucide-react'
import type { ReactNode } from 'react'

import { APP_SEARCH_INPUT_PROPS } from '../app-search-input'
import { cn } from '../cn'
import { control, surface } from '../theme/tokens'

/**
 * Toolbar liste : recherche 40px radius 10, bouton Filtres + badge count, actions.
 */
export function ListToolbar({
  search,
  searchPlaceholder,
  onSearchChange,
  searchRef,
  filtersOpen,
  onFiltersOpenChange,
  filterCount = 0,
  filtersLabel = 'Filtres',
  filtersContent,
  trailing,
  className,
}: {
  search: string
  searchPlaceholder?: string
  onSearchChange: (value: string) => void
  searchRef?: React.RefObject<HTMLInputElement | null>
  filtersOpen?: boolean
  onFiltersOpenChange?: (open: boolean) => void
  filterCount?: number
  filtersLabel?: string
  filtersContent?: ReactNode
  trailing?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2.5', surface.divider, className)}>
      <label
        className={cn(
          'flex min-w-[200px] flex-1 items-center gap-2 border border-neutral-200 bg-neutral-50 px-3 focus-within:border-neutral-300 focus-within:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus-within:bg-white/[0.06]',
          'h-[32px] rounded-[10px]',
        )}
      >
        <Search className="size-3.5 shrink-0 text-neutral-400" />
        <input
          ref={searchRef}
          {...APP_SEARCH_INPUT_PROPS}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={searchPlaceholder}
          className="text-field w-full bg-transparent outline-none placeholder:text-neutral-400"
        />
      </label>
      {onFiltersOpenChange ? (
        <button
          type="button"
          aria-expanded={filtersOpen}
          onClick={() => onFiltersOpenChange(!filtersOpen)}
          className={cn(
            'inline-flex items-center gap-1.5 border px-2.5 text-body-md',
            control.height,
            control.radius,
            filterCount
              ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900'
              : 'border-neutral-200 bg-white text-neutral-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-200',
          )}
        >
          <Filter className="size-3.5" />
          {filtersLabel}
          {filterCount ? (
            <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-white/20 px-1.5 text-body-xs font-semibold tabular-nums dark:bg-black/10">
              {filterCount}
            </span>
          ) : null}
        </button>
      ) : null}
      {filtersContent}
      {trailing}
    </div>
  )
}
