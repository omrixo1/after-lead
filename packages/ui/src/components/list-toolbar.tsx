import { Filter, Search } from 'lucide-react'
import type { ReactNode } from 'react'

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
 'flex min-w-[200px] flex-1 items-center gap-2 border border-default bg-surface-secondary px-3 focus-within:border-default focus-within:bg-surface border-default bg-surface/[0.04] dark:focus-within:bg-surface/[0.06]',
 control.height,
 control.radius,
 )}
 >
 <Search className="size-3.5 shrink-0 text-ink-disabled" />
 <input
 ref={searchRef}
 value={search}
 onChange={(e) => onSearchChange(e.target.value)}
 placeholder={searchPlaceholder}
 className="w-full bg-transparent text-label outline-none placeholder:text-ink-disabled"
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
 ? 'border-default bg-surface-0 text-ink border-default bg-surface text-ink'
 : 'border-default bg-surface text-ink border-default bg-surface/[0.04] text-ink-disabled',
 )}
 >
 <Filter className="size-3.5" />
 {filtersLabel}
 {filterCount ? (
 <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-surface/20 px-1.5 text-body-xs font-semibold tabular-nums bg-surface-0/10">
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
