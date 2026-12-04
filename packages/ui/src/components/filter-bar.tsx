import type { ReactNode } from 'react'

import { cn } from '../cn'

/**
 * Filter / search bar §5 — pill 36px, white, card shadow.
 * Slots: leading (view selector), search, trailing (Filtres).
 */
export function FilterBar({
  leading,
  search,
  trailing,
  className,
}: {
  leading?: ReactNode
  search?: ReactNode
  trailing?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex h-9 min-h-9 items-center gap-2 rounded-full bg-card px-3 shadow-card',
        className,
      )}
    >
      {leading ? <div className="flex shrink-0 items-center">{leading}</div> : null}
      {search ? <div className="flex min-w-0 flex-1 items-center">{search}</div> : null}
      {trailing ? (
        <div className="flex shrink-0 items-center gap-2 ms-auto">{trailing}</div>
      ) : null}
    </div>
  )
}