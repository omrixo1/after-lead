import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

/** Content reveal when swapping skeleton → content: opacity 0 → 1, 150 ms, no slide or scale. */
export function ContentFade({
  children,
  className,
  active = true,
}: {
  children: ReactNode
  className?: string
  /** When false, render children without animation classes (e.g. still loading). */
  active?: boolean
}) {
  return (
    <div
      className={cn(
        active && 'content-reveal',
        className,
      )}
    >
      {children}
    </div>
  )
}
