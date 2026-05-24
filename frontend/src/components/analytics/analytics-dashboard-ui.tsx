import type { ReactNode } from 'react'

import { PASTEL } from '@/components/analytics/analytics-dashboard-shared'
import { academyCard } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

export function AnalyticsCard({
  children,
  className,
  accent,
}: {
  children: ReactNode
  className?: string
  accent?: keyof typeof PASTEL
}) {
  const stripeClass =
    accent === 'sky'
      ? 'bg-[color-mix(in_srgb,var(--brand-navy)_22%,white)]'
      : accent === 'violet'
        ? 'bg-[color-mix(in_srgb,var(--brand-navy)_28%,white)]'
        : accent === 'mint'
          ? 'bg-[color-mix(in_srgb,var(--brand-green)_35%,white)]'
          : accent === 'amber'
            ? 'bg-[color-mix(in_srgb,var(--brand-orange)_30%,white)]'
            : accent === 'rose'
              ? 'bg-[color-mix(in_srgb,var(--brand-red)_28%,white)]'
              : accent === 'indigo'
                ? 'bg-[color-mix(in_srgb,var(--brand-orange)_24%,white)]'
                : accent === 'peach'
                  ? 'bg-[color-mix(in_srgb,var(--brand-orange-light)_32%,white)]'
                  : null

  return (
    <article
      className={cn(
        academyCard,
        'overflow-hidden p-0 ring-1 ring-black/[0.03] dark:ring-white/[0.06]',
        className,
      )}
    >
      <div
        className={cn('h-1 w-full', stripeClass ?? 'bg-gradient-to-r from-[#A7F3D0] via-[#C4B5FD] to-[#BAE6FD]')}
        aria-hidden
      />
      <div className="px-5 py-5 sm:px-6 sm:py-6">{children}</div>
    </article>
  )
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-base font-semibold tracking-tight text-[#1F2937] dark:text-foreground">
      {children}
    </h2>
  )
}

export function SectionDesc({ children }: { children: ReactNode }) {
  return <p className="mt-0.5 text-sm text-[#6B7280] dark:text-muted-foreground">{children}</p>
}

export function formatRoas(v: number): string {
  if (!v) return '—'
  return `×${v.toFixed(2)}`
}
