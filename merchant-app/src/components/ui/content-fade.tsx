import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

/**
 * Short fade + 4px rise when swapping skeleton → content (150 ms).
 * Honours prefers-reduced-motion via the `motion-safe:` Tailwind variant.
 */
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
        active &&
          'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-150',
        className,
      )}
    >
      {children}
    </div>
  )
}
