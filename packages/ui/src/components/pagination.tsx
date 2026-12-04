import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '../cn'

import { Button } from './button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './menu'

/** Sparse page index list (0-based) with ellipses for large page counts. */
export function paginationPages(current: number, total: number): Array<number | '…'> {
  if (total <= 0) return []
  if (total <= 7) return Array.from({ length: total }, (_, i) => i)
  const marks = new Set(
    [0, total - 1, current, current - 1, current + 1].filter((i) => i >= 0 && i < total),
  )
  const sorted = [...marks].sort((a, b) => a - b)
  const out: Array<number | '…'> = []
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i]! - sorted[i - 1]! > 1) out.push('…')
    out.push(sorted[i]!)
  }
  return out
}

/**
 * Shopify §5 pagination: centered pill h-40px, ‹ range › ; page picker in label menu.
 */
function Pagination({
  label,
  onPrev,
  onNext,
  prevDisabled,
  nextDisabled,
  prevLabel = 'Previous',
  nextLabel = 'Next',
  className,
  leading,
  page,
  pageCount,
  onPageChange,
}: {
  /** e.g. "1–50 sur 1 240" — caller formats (i18n). */
  label: ReactNode
  onPrev?: () => void
  onNext?: () => void
  prevDisabled?: boolean
  nextDisabled?: boolean
  prevLabel?: string
  nextLabel?: string
  className?: string
  /** Optional left slot (page-size select). */
  leading?: ReactNode
  /** 0-based current page (enables page-number menu on label). */
  page?: number
  pageCount?: number
  /** 0-based page select. */
  onPageChange?: (page: number) => void
}) {
  const pages =
    page != null && pageCount != null && pageCount > 0
      ? paginationPages(page, pageCount)
      : null

  const labelControl =
    pages && onPageChange ? (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 min-w-0 px-2 font-medium text-[#4a4a4a] shadow-none hover:bg-black/[0.06] dark:text-[#a3a3a3]"
            aria-haspopup="listbox"
          >
            <span className="truncate tabular-nums">{label}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="max-h-64 min-w-[8rem]" searchable={false}>
          {pages.map((item, i) =>
            item === '…' ? (
              <div
                key={`g-${i}`}
                className="px-2 py-1 text-center text-[12px] text-muted-foreground"
                aria-hidden
              >
                …
              </div>
            ) : (
              <DropdownMenuItem
                key={item}
                aria-current={item === page ? 'page' : undefined}
                onSelect={() => onPageChange(item)}
                className={cn(item === page && 'bg-black/[0.06] font-medium dark:bg-white/[0.08]')}
              >
                {item + 1}
              </DropdownMenuItem>
            ),
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    ) : (
      <span className="px-2 text-[12px] leading-4 font-medium text-[#4a4a4a] tabular-nums dark:text-[#a3a3a3]">
        {label}
      </span>
    )

  return (
    <div className={cn('flex items-center justify-between gap-3 px-3 py-2', className)}>
      <div className="flex min-w-0 flex-1 items-center justify-start">{leading}</div>
      <div
        className="inline-flex h-10 shrink-0 items-center gap-0.5 rounded-full bg-card px-1 shadow-card"
        role="navigation"
        aria-label="Pagination"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={prevLabel}
          disabled={prevDisabled}
          onClick={onPrev}
          className="shadow-none"
        >
          <ChevronLeft className="rtl:rotate-180" />
        </Button>
        {labelControl}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={nextLabel}
          disabled={nextDisabled}
          onClick={onNext}
          className="shadow-none"
        >
          <ChevronRight className="rtl:rotate-180" />
        </Button>
      </div>
      <div className="min-w-0 flex-1" aria-hidden />
    </div>
  )
}

export { Pagination }