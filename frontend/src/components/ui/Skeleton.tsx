import type { CSSProperties } from 'react'

import { cn } from '@/lib/utils'

export function Skeleton({
  className,
  style,
}: {
  className?: string
  style?: CSSProperties
}) {
  return (
    <div
      aria-hidden
      style={style}
      className={cn(
        'relative overflow-hidden rounded-md bg-gray-200 dark:bg-gray-700 animate-pulse skeleton-shimmer',
        className,
      )}
    />
  )
}

export function SkeletonText({
  lines = 3,
  className,
}: {
  lines?: number
  className?: string
}) {
  return (
    <div className={cn('space-y-2', className)} aria-hidden>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton
          key={i}
          className={cn('h-3', i === lines - 1 ? 'w-2/3' : 'w-full')}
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
  return <Skeleton className={cn('rounded-full', className)} style={style} />
}

export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div className={cn('rounded-lg border border-border/70 p-4', className)}>
      <Skeleton className="h-5 w-40" />
      <SkeletonText className="mt-3" lines={3} />
    </div>
  )
}

export function SkeletonTable({
  rows = 5,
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
  cellKinds?: Array<
    'short' | 'medium' | 'long' | 'badge' | 'icon' | 'money' | 'date'
  >
  doubleLineColumns?: number[]
  /** Largeur min. du tableau (px) — active le défilement horizontal si le parent est contraint. */
  minWidth?: number
}) {
  const template =
    columnWidths && columnWidths.length > 0
      ? columnWidths.join(' ')
      : `repeat(${columns}, minmax(0, 1fr))`
  const safeColumns =
    columnWidths && columnWidths.length > 0 ? columnWidths.length : columns

  function cellFor(kind: string, key: string) {
    if (kind === 'badge') return <Skeleton key={key} className="h-5 w-20 max-w-full rounded-full" />
    if (kind === 'icon') return <Skeleton key={key} className="mx-auto size-8 max-w-full rounded-md" />
    if (kind === 'money') return <Skeleton key={key} className="ml-auto h-4 w-24 max-w-full" />
    if (kind === 'date') return <Skeleton key={key} className="ml-auto h-4 w-28 max-w-full" />
    if (kind === 'short') return <Skeleton key={key} className="h-4 w-1/2 max-w-full" />
    if (kind === 'medium') return <Skeleton key={key} className="h-4 w-3/4 max-w-full" />
    return <Skeleton key={key} className="h-4 w-full max-w-full" />
  }

  const tableBody = (
    <>
      <div className="grid gap-2" style={{ gridTemplateColumns: template }}>
        {Array.from({ length: safeColumns }).map((_, i) => (
          <Skeleton
            key={`h-${i}`}
            className={cn('h-3 max-w-full', i === safeColumns - 1 ? 'ml-auto w-10' : 'w-2/3')}
          />
        ))}
      </div>
      <div className="mt-3 space-y-2">
        {Array.from({ length: rows }).map((_, r) => (
          <div
            key={`r-${r}`}
            className="grid gap-2"
            style={{ gridTemplateColumns: template }}
          >
            {Array.from({ length: safeColumns }).map((__, c) => {
              const kind = cellKinds?.[c] ?? 'long'
              const withTwoLines = doubleLineColumns.includes(c)
              return (
                <div key={`${r}-${c}`} className="min-w-0 space-y-1.5">
                  {cellFor(kind, `${r}-${c}-main`)}
                  {withTwoLines ? (
                    <Skeleton className="h-3 w-1/2 max-w-full opacity-85" />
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
      className="rounded-lg border border-border/70 p-3"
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
          'w-full max-w-full overflow-x-auto rounded-lg ring-1 ring-slate-900/[0.06] dark:ring-border',
          className,
        )}
        aria-hidden
      >
        {inner}
      </div>
    )
  }

  return (
    <div className={cn('rounded-lg border border-border/70 p-3', className)} aria-hidden>
      {tableBody}
    </div>
  )
}

export function SkeletonListRow({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-start gap-3 rounded-lg border border-border/70 p-3', className)}>
      <Skeleton className="size-10 rounded-full" />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-3 w-1/3" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-2/3" />
      </div>
    </div>
  )
}
