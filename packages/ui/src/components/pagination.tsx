import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '../cn'

import { IconButton } from './button'

/**
 * List pagination §9: bottom centered, two 28px secondary icon buttons ‹ › + range label.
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
}: {
  /** e.g. "1–50 sur 1 240" — caller formats (i18n + TND/locale). */
  label: ReactNode
  onPrev?: () => void
  onNext?: () => void
  prevDisabled?: boolean
  nextDisabled?: boolean
  prevLabel?: string
  nextLabel?: string
  className?: string
  /** Optional left slot (page-size select) — keeps the pager itself centered. */
  leading?: ReactNode
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-center gap-3 border-t border-[#ebebeb] px-4 py-3 dark:border-white/[0.08]',
        className,
      )}
    >
      {leading ? <div className="me-auto flex items-center gap-2">{leading}</div> : null}
      <div className="flex items-center gap-2">
        <IconButton
          variant="secondary"
          size="icon"
          label={prevLabel}
          icon={<ChevronLeft className="rtl:rotate-180" />}
          disabled={prevDisabled}
          onClick={onPrev}
        />
        <span className="min-w-[7rem] text-center text-[13px] leading-5 text-[#4a4a4a] tabular-nums dark:text-[#a8a8a8]">
          {label}
        </span>
        <IconButton
          variant="secondary"
          size="icon"
          label={nextLabel}
          icon={<ChevronRight className="rtl:rotate-180" />}
          disabled={nextDisabled}
          onClick={onNext}
        />
      </div>
      {leading ? <div className="ms-auto w-0 sm:invisible sm:w-auto sm:min-w-[1px]" aria-hidden /> : null}
    </div>
  )
}

export { Pagination }
