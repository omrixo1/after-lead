import { cn } from '../cn'

export type StatusProgress = 'incomplete' | 'partial' | 'complete'

/**
 * Shopify-style 14px progress glyph for status badges.
 * · incomplete — empty ring
 * · partial — ring + diagonal stripe
 * · complete — filled circle
 */
export function StatusProgressIcon({
  progress,
  className,
}: {
  progress: StatusProgress
  className?: string
}) {
  if (progress === 'complete') {
    return (
      <svg
        aria-hidden
        viewBox="0 0 14 14"
        className={cn('size-3.5 shrink-0', className)}
        fill="currentColor"
      >
        <circle cx="7" cy="7" r="6" />
      </svg>
    )
  }

  if (progress === 'partial') {
    return (
      <svg
        aria-hidden
        viewBox="0 0 14 14"
        className={cn('size-3.5 shrink-0', className)}
        fill="none"
      >
        <circle cx="7" cy="7" r="5.25" stroke="currentColor" strokeWidth="2" />
        <path
          d="M3.2 10.2 L10.2 3.2"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    )
  }

  return (
    <svg
      aria-hidden
      viewBox="0 0 14 14"
      className={cn('size-3.5 shrink-0', className)}
      fill="none"
    >
      <circle cx="7" cy="7" r="5.25" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}
