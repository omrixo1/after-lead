import { type HTMLAttributes, type ReactNode, useEffect, useRef, useState } from 'react'
import { Skeleton, SkeletonBar } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'
import { useDelayedBusy } from '@/lib/use-delayed-busy'
import { cn } from '@/lib/utils'

export type SearchResultsRowKind = 'product' | 'text'

export type SearchResultsProps = {
  /** Live (or debounced) query string driving the request. Empty = idle. */
  query: string
  /** True while the request for `query` has not settled yet (includes first fetch). */
  isPending: boolean
  /** True while a request is in flight (includes background refetch / refine). */
  isFetching: boolean
  /** True after at least one successful response for the current `query` (not placeholder). */
  isFetched: boolean
  /** Number of rows currently rendered (may be previous data while refining). */
  itemCount: number
  /** Error for the latest request. */
  isError?: boolean
  onRetry?: () => void
  /** Idle hint when query is empty. Defaults to searchResults.idleHint. */
  idleHint?: ReactNode
  /** Empty copy; `{query}` is interpolated. Defaults to searchResults.empty. */
  emptyLabel?: string
  /** Use generic empty (no “produit”) for non-product searches. */
  emptyGeneric?: boolean
  /** Row skeleton shape. `product` = 32px thumb + title/SKU bars; `text` = bars only. */
  rowKind?: SearchResultsRowKind
  /** Skeleton row count (default 4). */
  skeletonCount?: number
  /** Class for the outer shell (listbox / panel). */
  className?: string
  /** Extra props on the results `<ul>` (role=listbox). */
  listProps?: HTMLAttributes<HTMLUListElement>
  /** Result rows (only mounted when there is something to show). */
  children?: ReactNode
}

function SearchRowSkeleton({ kind }: { kind: SearchResultsRowKind }) {
  return (
    <li
      role="presentation"
      aria-hidden
      data-testid="search-results-skeleton-row"
      className="flex h-[52px] items-center gap-3 px-3"
    >
      {kind === 'product' ? (
        <Skeleton className="size-8 shrink-0 rounded-md" />
      ) : null}
      <div className="min-w-0 flex-1 space-y-2">
        <SkeletonBar width="60%" className="h-2" />
        <SkeletonBar width="35%" className="h-2" />
      </div>
    </li>
  )
}

/**
 * Shared search-dropdown body: idle / skeleton / refining (dim + top bar) / results /
 * empty (only after that query finishes) / error + retry. Keyboard stays on the visible rows;
 * `aria-busy` while a busy affordance is shown.
 */
export function SearchResults({
  query,
  isPending,
  isFetching,
  isFetched,
  itemCount,
  isError = false,
  onRetry,
  idleHint,
  emptyLabel,
  emptyGeneric = false,
  rowKind = 'product',
  skeletonCount = 4,
  className,
  listProps,
  children,
}: SearchResultsProps) {
  const { t } = useI18n()
  const q = query.trim()
  const idle = q.length === 0
  const busy = !idle && (isPending || isFetching)
  const showBusy = useDelayedBusy(busy)
  const hasRows = itemCount > 0
  const refining = showBusy && hasRows
  const loadingFresh = showBusy && !hasRows
  // Empty only once THIS query finished with zero rows (never while pending / refining).
  const empty =
    !idle && !busy && isFetched && !isError && itemCount === 0
  const errorOnly = !idle && isError && !hasRows && !busy

  const [fadeKey, setFadeKey] = useState(0)
  const wasRefining = useRef(false)
  useEffect(() => {
    if (wasRefining.current && !refining && hasRows) {
      setFadeKey((k) => k + 1)
    }
    wasRefining.current = refining
  }, [refining, hasRows])

  const emptyText =
    emptyLabel ??
    t(emptyGeneric ? 'searchResults.emptyGeneric' : 'searchResults.empty', { query: q })

  if (idle) {
    return (
      <div className={cn('px-3 py-3 text-body-md text-content-secondary', className)} data-testid="search-results-idle">
        {idleHint ?? t('searchResults.idleHint')}
      </div>
    )
  }

  if (errorOnly) {
    return (
      <div className={cn('space-y-2 px-3 py-3', className)} data-testid="search-results-error" role="alert">
        <p className="text-body-md text-critical-strong">{t('searchResults.error')}</p>
        {onRetry ? (
          <button
            type="button"
            className="text-body-md font-medium text-primary underline-offset-2 hover:underline"
            onClick={onRetry}
          >
            {t('searchResults.retry')}
          </button>
        ) : null}
      </div>
    )
  }

  if (empty) {
    return (
      <div className={cn('px-3 py-3 text-body-md text-content-secondary', className)} data-testid="search-results-empty">
        {emptyText}
      </div>
    )
  }

  if (loadingFresh) {
    return (
      <ul
        {...listProps}
        className={cn('py-1', listProps?.className, className)}
        role="listbox"
        aria-busy="true"
        aria-label={t('searchResults.loading')}
        data-testid="search-results-skeleton"
      >
        {Array.from({ length: skeletonCount }, (_, i) => (
          <SearchRowSkeleton key={i} kind={rowKind} />
        ))}
      </ul>
    )
  }

  return (
    <div className={cn('relative', className)} data-testid="search-results-panel">
      {refining ? (
        <div
          aria-hidden
          data-testid="search-results-refining-bar"
          className="pointer-events-none absolute inset-x-0 top-0 z-10 h-0.5 overflow-hidden bg-fill"
        >
          <div className="search-results-indeterminate h-full w-1/3 rounded-full bg-brand-orange" />
        </div>
      ) : null}
      <ul
        {...listProps}
        key={fadeKey}
        role="listbox"
        aria-busy={refining ? 'true' : undefined}
        className={cn(
          'search-results-list py-1 transition-opacity duration-150',
          refining && 'opacity-[0.55]',
          !refining && hasRows && 'search-results-crossfade',
          listProps?.className,
        )}
        data-testid="search-results-list"
      >
        {children}
      </ul>
    </div>
  )
}
