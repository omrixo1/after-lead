import { ChevronLeft, ChevronRight, ChevronsLeft } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  COD_PAGE_SIZE_OPTIONS,
  normalizeCodPageSize,
  persistCodPagePrefs,
  type CodPageSize,
} from '@/lib/cod-page-prefs'
import { visiblePageItems } from '@/pages/cod-confirmations/lib/cod-labels'
import { cn } from '@/lib/utils'

export type CodTablePaginationProps = {
  totalOrders: number
  safePage: number
  perPageResolved: number
  pageSize: CodPageSize
  displayPageCount: number
  displayCurrentOneBased: number
  cursorStack: Array<string | null>
  cursorNavPageCount: number
  hasNext: boolean
  nextCursor: string | null
  isFetching: boolean
  onPageSizeChange: (pageSize: CodPageSize) => void
  onGoToFirstPage: () => void
  onGoToPreviousPage: () => void
  onGoToPage: (targetIndex: number) => void
  onGoToNextPage: () => void
}

export function CodTablePagination({
  totalOrders,
  safePage,
  perPageResolved,
  pageSize,
  displayPageCount,
  displayCurrentOneBased,
  cursorStack,
  cursorNavPageCount,
  hasNext,
  nextCursor,
  isFetching,
  onPageSizeChange,
  onGoToFirstPage,
  onGoToPreviousPage,
  onGoToPage,
  onGoToNextPage,
}: CodTablePaginationProps) {
  return (
    <div className="mt-4 flex min-w-0 flex-col gap-3 border-t border-border/70 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4">
      <p className="min-w-0 text-xs tabular-nums text-muted-foreground sm:min-h-[2rem] sm:max-w-[min(100%,28rem)]">
        {totalOrders === 0
          ? '—'
          : `Affichage ${safePage * perPageResolved + 1}–${Math.min(totalOrders, (safePage + 1) * perPageResolved)} sur ${totalOrders} commande${totalOrders > 1 ? 's' : ''}`}
      </p>
      <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="whitespace-nowrap">Par page</span>
          <select
            value={pageSize}
            aria-label="Nombre de commandes par page"
            onChange={(e) => {
              const n = normalizeCodPageSize(Number(e.target.value), 25)
              onPageSizeChange(n)
              persistCodPagePrefs({ pageSize: n })
            }}
            className={cn(
              'h-8 rounded-lg border border-input bg-background px-2 py-1 text-xs font-medium text-foreground shadow-xs outline-none',
              'focus-visible:ring-2 focus-visible:ring-ring/40',
            )}
          >
            {COD_PAGE_SIZE_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <nav
          className="flex max-w-full flex-wrap items-center gap-1 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:pb-0"
          aria-label={`Pagination, page ${displayCurrentOneBased} sur ${displayPageCount}`}
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2"
            disabled={cursorStack.length === 0 && safePage === 0}
            onClick={onGoToFirstPage}
            aria-label="Première page"
            title="Revenir à la première page"
          >
            <ChevronsLeft className="size-4" aria-hidden />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2"
            disabled={cursorStack.length === 0}
            onClick={onGoToPreviousPage}
            aria-label="Page précédente"
          >
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <span className="flex h-8 min-w-[2.75rem] items-center justify-center px-1.5 text-xs font-medium tabular-nums text-muted-foreground">
            <span className="text-foreground">{displayCurrentOneBased}</span>
            <span className="mx-0.5 text-muted-foreground/70" aria-hidden>
              /
            </span>
            <span>{displayPageCount}</span>
          </span>
          {visiblePageItems(displayPageCount, displayCurrentOneBased - 1).map((item, idx) =>
            item === 'ellipsis' ? (
              <span
                key={`ellipsis-${idx}`}
                className="flex h-8 min-w-8 select-none items-center justify-center px-1 font-medium leading-none tracking-[0.2em] text-muted-foreground"
                aria-hidden
              >
                ···
              </span>
            ) : (
              <Button
                key={item}
                type="button"
                variant={item === displayCurrentOneBased ? 'default' : 'outline'}
                size="sm"
                className="h-8 min-w-8 px-2"
                disabled={isFetching || item === displayCurrentOneBased || item > cursorNavPageCount}
                title={
                  item > cursorNavPageCount
                    ? 'Avancez page par page pour atteindre cette page (navigation par curseur).'
                    : undefined
                }
                onClick={() => {
                  const targetIndex = item - 1
                  if (targetIndex === safePage) return
                  onGoToPage(targetIndex)
                }}
                aria-label={
                  item === displayCurrentOneBased ? `Page ${item}` : `Aller à la page ${item}`
                }
                aria-current={item === displayCurrentOneBased ? 'page' : undefined}
              >
                {item}
              </Button>
            ),
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2"
            disabled={!hasNext || !nextCursor}
            onClick={onGoToNextPage}
            aria-label="Page suivante"
          >
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </nav>
      </div>
    </div>
  )
}
