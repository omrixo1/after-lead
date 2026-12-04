import type { CSSProperties, ReactNode } from 'react'

import { cn } from '../cn'

/**
 * Primitives Skeleton partagées (marchand + admin).
 * Même tokens partout : fond neutre, radius md, shimmer subtil
 * (`.motion-shimmer`, désactivé en reduced motion via motion.css).
 */

type SkeletonVariant = 'line' | 'block' | 'circle' | 'avatar'

export function Skeleton({
  className,
  style,
  variant = 'block',
}: {
  className?: string
  style?: CSSProperties
  variant?: SkeletonVariant
}) {
  return (
    <div
      aria-hidden
      style={style}
      className={cn(
        'motion-shimmer relative overflow-hidden bg-[var(--skeleton-bg,#f2f2f2)] dark:bg-[var(--skeleton-bg,#212121)]',
        variant === 'line' && 'h-3 rounded',
        variant === 'block' && 'rounded-md',
        variant === 'circle' && 'rounded-full',
        variant === 'avatar' && 'rounded-full',
        className,
      )}
    />
  )
}

const TEXT_WIDTHS = ['w-full', 'w-[92%]', 'w-[78%]', 'w-[96%]', 'w-[64%]', 'w-[84%]']

export function SkeletonText({
  lines = 3,
  className,
  lineClassName,
}: {
  lines?: number
  className?: string
  lineClassName?: string
}) {
  return (
    <div className={cn('space-y-2', className)} aria-hidden>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton
          key={i}
          variant="line"
          className={cn(TEXT_WIDTHS[i % TEXT_WIDTHS.length], lineClassName)}
        />
      ))}
    </div>
  )
}

export function SkeletonAvatar({
  size = 40,
  className,
}: {
  size?: number
  className?: string
}) {
  const style: CSSProperties = { width: size, height: size }
  return <Skeleton variant="avatar" className={className} style={style} />
}

export function SkeletonCard({
  className,
  children,
  lines = 3,
}: {
  className?: string
  children?: ReactNode
  lines?: number
}) {
  return (
    <div
      aria-hidden
      className={cn(
        'rounded-xl border border-surface-border bg-surface-2 p-4 shadow-card',
        className,
      )}
    >
      {children ?? (
        <>
          <Skeleton variant="line" className="h-4 w-40" />
          <SkeletonText className="mt-3" lines={lines} />
        </>
      )}
    </div>
  )
}

/** KPI : libellé, grande valeur, ligne de delta — mêmes proportions que KpiCard. */
export function SkeletonKpi({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        'rounded-xl border border-surface-border bg-surface-2 p-4 shadow-card',
        className,
      )}
    >
      <Skeleton variant="line" className="w-24" />
      <Skeleton className="mt-3 h-8 w-28 rounded-md" />
      <Skeleton variant="line" className="mt-3 w-32" />
    </div>
  )
}

/** Formulaire : paires libellé + champ, miroir d’un vrai formulaire réglages. */
export function SkeletonForm({
  fields = 4,
  className,
  columns = 1,
}: {
  fields?: number
  className?: string
  columns?: 1 | 2
}) {
  return (
    <div
      aria-hidden
      className={cn('grid gap-5', columns === 2 && 'sm:grid-cols-2', className)}
    >
      {Array.from({ length: fields }).map((_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton variant="line" className="w-28" />
          <Skeleton className="h-9 w-full rounded-lg" />
        </div>
      ))}
    </div>
  )
}

/** Barre d’onglets : pastilles alignées comme de vrais onglets. */
export function SkeletonTabs({
  count = 3,
  className,
}: {
  count?: number
  className?: string
}) {
  return (
    <div
      aria-hidden
      className={cn(
        'flex w-full gap-0.5 overflow-x-auto border-b border-neutral-200/90 dark:border-white/[0.08]',
        className,
      )}
    >
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton
          key={i}
          className={cn('mb-2.5 h-5 rounded-md', i === 0 ? 'w-24' : i === 1 ? 'w-28' : 'w-20')}
        />
      ))}
    </div>
  )
}

export type SkeletonCellKind =
  | 'short'
  | 'medium'
  | 'long'
  | 'badge'
  | 'icon'
  | 'money'
  | 'date'

function cellFor(kind: SkeletonCellKind, key: string) {
  if (kind === 'badge') return <Skeleton key={key} className="h-5 w-20 max-w-full rounded-full" />
  if (kind === 'icon') return <Skeleton key={key} className="mx-auto size-8 max-w-full rounded-md" />
  if (kind === 'money') return <Skeleton key={key} className="ml-auto h-4 w-24 max-w-full" />
  if (kind === 'date') return <Skeleton key={key} className="ml-auto h-4 w-28 max-w-full" />
  if (kind === 'short') return <Skeleton key={key} className="h-4 w-1/2 max-w-full" />
  if (kind === 'medium') return <Skeleton key={key} className="h-4 w-3/4 max-w-full" />
  return <Skeleton key={key} className="h-4 w-full max-w-full" />
}

/**
 * Tableau : en-tête + N lignes, largeurs de colonnes identiques au vrai
 * tableau (`columnWidths` en fractions/px CSS grid) pour zéro décalage.
 */
export function SkeletonTable({
  rows = 6,
  columns = 4,
  className,
  columnWidths,
  cellKinds,
  doubleLineColumns = [],
  minWidth,
}: {
  rows?: number
  columns?: number
  className?: string
  columnWidths?: string[]
  cellKinds?: SkeletonCellKind[]
  doubleLineColumns?: number[]
  /** Largeur min. du tableau (px) — défilement horizontal si le parent est contraint. */
  minWidth?: number
}) {
  const template =
    columnWidths && columnWidths.length > 0
      ? columnWidths.join(' ')
      : `repeat(${columns}, minmax(0, 1fr))`
  const safeColumns =
    columnWidths && columnWidths.length > 0 ? columnWidths.length : columns

  const tableBody = (
    <>
      <div className="grid gap-2" style={{ gridTemplateColumns: template }}>
        {Array.from({ length: safeColumns }).map((_, i) => (
          <Skeleton
            key={`h-${i}`}
            variant="line"
            className={cn('max-w-full', i === safeColumns - 1 ? 'ml-auto w-10' : 'w-2/3')}
          />
        ))}
      </div>
      <div className="mt-3 space-y-2">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={`r-${r}`} className="grid gap-2" style={{ gridTemplateColumns: template }}>
            {Array.from({ length: safeColumns }).map((__, c) => {
              const kind = cellKinds?.[c] ?? 'long'
              const withTwoLines = doubleLineColumns.includes(c)
              return (
                <div key={`${r}-${c}`} className="min-w-0 space-y-1.5">
                  {cellFor(kind, `${r}-${c}-main`)}
                  {withTwoLines ? (
                    <Skeleton variant="line" className="w-1/2 max-w-full opacity-85" />
                  ) : null}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </>
  )

  const inner = (
    <div
      className="rounded-xl border border-surface-border bg-surface-2 p-3 shadow-card"
      style={minWidth != null ? { minWidth } : undefined}
      aria-hidden
    >
      {tableBody}
    </div>
  )

  if (minWidth != null) {
    return (
      <div
        className={cn(
          'w-full max-w-full overflow-x-auto rounded-xl ring-1 ring-slate-900/[0.06] dark:ring-neutral-700',
          className,
        )}
        aria-hidden
      >
        {inner}
      </div>
    )
  }

  return (
    <div
      className={cn(
        'rounded-xl border border-surface-border bg-surface-2 p-3 shadow-card',
        className,
      )}
      aria-hidden
    >
      {tableBody}
    </div>
  )
}

export function SkeletonListRow({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        'flex items-start gap-3 rounded-xl border border-surface-border bg-surface-2 p-3 shadow-card',
        className,
      )}
    >
      <SkeletonAvatar size={40} />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton variant="line" className="w-1/3" />
        <Skeleton variant="line" className="w-full" />
        <Skeleton variant="line" className="w-2/3" />
      </div>
    </div>
  )
}
