import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '../cn'

import { Button, IconButton } from './button'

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
 * List pagination (orders Polaris mockup):
 * left = page size, center = ‹ pages ›, right = "1–25 sur N".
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
  /** 0-based current page (enables page-number strip). */
  page?: number
  pageCount?: number
  /** 0-based page select. */
  onPageChange?: (page: number) => void
}) {
  const pages =
    page != null && pageCount != null && pageCount > 0
      ? paginationPages(page, pageCount)
      : null

  return (
    <div
      className={cn(
        'grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-t border-surface-border-subtle px-3 py-2',
        className,
      )}
    >
      <div className="flex min-w-0 items-center justify-start">{leading}</div>
      <div className="flex items-center justify-center gap-1">
        <IconButton
          variant="secondary"
          size="icon"
          label={prevLabel}
          icon={<ChevronLeft className="rtl:rotate-180" />}
          disabled={prevDisabled}
          onClick={onPrev}
        />
        {pages
          ? pages.map((item, i) =>
              item === '…' ? (
                <span
                  key={`g-${i}`}
                  className="px-1 text-[12px] text-muted-foreground"
                  aria-hidden
                >
                  …
                </span>
              ) : (
                <Button
                  key={item}
                  type="button"
                  variant="secondary"
                  size="icon"
                  aria-label={String(item + 1)}
                  aria-current={item === page ? 'page' : undefined}
                  onClick={() => onPageChange?.(item)}
                  className={cn(
                    'tabular-nums shadow-none',
                    item === page && 'bg-[var(--segment-active,#ebebeb)] text-foreground',
                  )}
                >
                  {item + 1}
                </Button>
              ),
            )
          : null}
        <IconButton
          variant="secondary"
          size="icon"
          label={nextLabel}
          icon={<ChevronRight className="rtl:rotate-180" />}
          disabled={nextDisabled}
          onClick={onNext}
        />
      </div>
      <div className="flex min-w-0 items-center justify-end text-[12px] leading-4 text-muted-foreground tabular-nums">
        {label}
      </div>
    </div>
  )
}

export { Pagination }
