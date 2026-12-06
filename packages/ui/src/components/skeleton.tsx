import type { CSSProperties, ReactNode } from 'react'

import { cn } from '../cn'

/**
 * Skeletons partagés (marchand + admin) — docs/design/loading-spec-shopify.md.
 *
 * - Barres fines uniquement : 8 px (12 px pour un grand chiffre), radius plein,
 *   #f1f1f1 sur blanc / rgba(255,255,255,.06) en sombre, pulsation d’opacité
 *   .55 → 1 (1,6 s). Jamais de dégradé qui défile ni de rectangle gris.
 * - `Skeleton` garde la boîte demandée (largeur / hauteur de la vraie mise en
 *   page, zéro décalage) mais n’y peint qu’une barre fine.
 * - Rien n’est visible avant 250 ms (`.skeleton-bar` / `.skeleton-root`,
 *   motion.css) : un chargement rapide n’affiche aucun skeleton.
 * - Les cartes gardent leur vrai habillage (`skeletonCardClass`) : seul le
 *   texte à l’intérieur est en skeleton.
 */

type SkeletonVariant = 'line' | 'text' | 'value' | 'block' | 'circle' | 'avatar'

/** Habillage réel d’une carte (Card « default ») pour les skeletons. */
export const skeletonCardClass = 'rounded-[20px] bg-surface-2 shadow-card'

/** Racine d’un skeleton de page / section : invisible pendant les 250 premières ms. */
export const skeletonRootClass = 'skeleton-root'

/** Largeurs de barres variées (40–80 %), stables pour un index donné. */
const BAR_WIDTHS = [72, 48, 64, 80, 56, 40, 68, 52]
export function skeletonBarWidth(index: number, offset = 0): string {
  return `${BAR_WIDTHS[(index + offset) % BAR_WIDTHS.length]}%`
}

export function Skeleton({
  className,
  style,
  variant = 'block',
}: {
  className?: string
  style?: CSSProperties
  variant?: SkeletonVariant
}) {
  if (variant === 'circle' || variant === 'avatar') {
    return <div aria-hidden style={style} className={cn('skeleton-bar shrink-0 rounded-full', className)} />
  }
  return (
    <div
      aria-hidden
      style={style}
      className={cn(
        'flex min-w-0 items-center',
        (variant === 'line' || variant === 'text') && 'h-3',
        variant === 'value' && 'h-6',
        className,
        'border-0 bg-transparent shadow-none',
      )}
    >
      <span className={cn('skeleton-bar block max-h-full w-full', variant === 'value' ? 'h-3' : 'h-2')} />
    </div>
  )
}

/** Une barre de texte (8 px) à largeur donnée — `width` en % ou px. */
export function SkeletonBar({
  width,
  className,
  value = false,
}: {
  width?: string | number
  className?: string
  /** Grand chiffre : barre de 12 px. */
  value?: boolean
}) {
  return (
    <span
      aria-hidden
      className={cn('skeleton-bar block', value ? 'h-3' : 'h-2', className)}
      style={width != null ? { width } : undefined}
    />
  )
}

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
    <div className={cn('space-y-3 py-0.5', className)} aria-hidden>
      {Array.from({ length: lines }).map((_, i) => (
        <SkeletonBar key={i} width={skeletonBarWidth(i)} className={lineClassName} />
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
    <div aria-hidden className={cn(skeletonCardClass, 'p-4', className)}>
      {children ?? (
        <>
          <SkeletonBar width="40%" />
          <SkeletonText className="mt-4" lines={lines} />
        </>
      )}
    </div>
  )
}

/** KPI : vraie carte, deux barres (libellé + valeur). */
export function SkeletonKpi({ className, index = 0 }: { className?: string; index?: number }) {
  return (
    <div aria-hidden className={cn(skeletonCardClass, 'flex min-h-[84px] flex-col justify-center gap-3 p-4', className)}>
      <SkeletonBar width={skeletonBarWidth(index)} className="max-w-[140px]" />
      <SkeletonBar value width={skeletonBarWidth(index, 3)} className="max-w-[96px]" />
    </div>
  )
}

/** Formulaire : libellé en barre + vrai champ (contour) vide. */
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
    <div aria-hidden className={cn('grid gap-5', columns === 2 && 'sm:grid-cols-2', className)}>
      {Array.from({ length: fields }).map((_, i) => (
        <div key={i} className="space-y-2.5">
          <SkeletonBar width={skeletonBarWidth(i)} className="max-w-[160px]" />
          <div className="h-9 w-full rounded-lg border border-input" />
        </div>
      ))}
    </div>
  )
}

/** Barre d’onglets : libellés en barres sur la vraie ligne d’onglets. */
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
      className={cn('flex h-10 w-full items-center gap-6 border-b border-surface-border px-1', className)}
    >
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonBar key={i} width={[64, 88, 56, 72, 60][i % 5]} />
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

function cellFor(kind: SkeletonCellKind, row: number, col: number) {
  const w = skeletonBarWidth(row, col)
  if (kind === 'icon') return <span className="skeleton-bar mx-auto block size-4 rounded-[4px]" />
  if (kind === 'badge') return <SkeletonBar width={Math.round(48 + ((row + col) % 3) * 12)} />
  if (kind === 'money' || kind === 'date') return <SkeletonBar width={w} className="ms-auto max-w-[96px]" />
  if (kind === 'short') return <SkeletonBar width={w} className="max-w-[80px]" />
  return <SkeletonBar width={w} />
}

/**
 * Tableau : ligne d’en-tête + `rows` lignes (8 par défaut) de barres fines aux
 * largeurs de colonnes réelles (`columnWidths`, grille CSS) et à la hauteur de
 * ligne réelle (40 px).
 */
export function SkeletonTable({
  rows = 8,
  columns = 4,
  className,
  columnWidths,
  cellKinds,
  doubleLineColumns = [],
  minWidth,
  rowHeight = 40,
}: {
  rows?: number
  columns?: number
  className?: string
  columnWidths?: string[]
  cellKinds?: SkeletonCellKind[]
  doubleLineColumns?: number[]
  /** Largeur min. du tableau (px) — défilement horizontal si le parent est contraint. */
  minWidth?: number
  rowHeight?: number
}) {
  const template =
    columnWidths && columnWidths.length > 0 ? columnWidths.join(' ') : `repeat(${columns}, minmax(0, 1fr))`
  const count = columnWidths && columnWidths.length > 0 ? columnWidths.length : columns

  return (
    <div
      aria-hidden
      className={cn(skeletonCardClass, 'w-full max-w-full overflow-hidden', minWidth != null && 'overflow-x-auto', className)}
    >
      <div style={minWidth != null ? { minWidth } : undefined}>
        <div
          className="grid h-8 items-center gap-3 bg-[var(--dt-header-bg,#f7f7f7)] px-3"
          style={{ gridTemplateColumns: template }}
        >
          {Array.from({ length: count }).map((_, c) => (
            <SkeletonBar key={c} width={c === count - 1 ? 32 : 56} className={cn(c === count - 1 && 'ms-auto')} />
          ))}
        </div>
        {Array.from({ length: rows }).map((_, r) => (
          <div
            key={r}
            className="grid items-center gap-3 border-b border-surface-border-subtle px-3 last:border-b-0"
            style={{ gridTemplateColumns: template, height: doubleLineColumns.length ? rowHeight + 12 : rowHeight }}
          >
            {Array.from({ length: count }).map((__, c) => (
              <div key={c} className="min-w-0 space-y-2">
                {cellFor(cellKinds?.[c] ?? 'long', r, c)}
                {doubleLineColumns.includes(c) ? <SkeletonBar width={skeletonBarWidth(r, c + 2)} className="max-w-[60%]" /> : null}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

export function SkeletonListRow({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn(skeletonCardClass, 'flex items-center gap-3 p-3', className)}>
      <SkeletonAvatar size={32} />
      <div className="min-w-0 flex-1 space-y-2.5">
        <SkeletonBar width="36%" />
        <SkeletonBar width="64%" />
      </div>
    </div>
  )
}

/**
 * Graphique en chargement : barre de titre + barre de valeur + zone de tracé
 * vide avec 3–4 lignes de grille. Jamais de fausses barres ni de fausse courbe.
 */
export function SkeletonChartPlot({ height = 200, lines = 4, className }: { height?: number; lines?: number; className?: string }) {
  return (
    <div aria-hidden className={cn('relative w-full', className)} style={{ height }}>
      {Array.from({ length: lines }).map((_, i) => (
        <span
          key={i}
          className="absolute inset-x-0 block h-px bg-[var(--skeleton-grid,#f1f1f1)]"
          style={{ top: `${((i + 1) / (lines + 1)) * 100}%` }}
        />
      ))}
    </div>
  )
}

export function SkeletonChartCard({
  height = 200,
  className,
  withValue = true,
}: {
  height?: number
  className?: string
  withValue?: boolean
}) {
  return (
    <div aria-hidden className={cn(skeletonCardClass, 'p-4', className)}>
      <SkeletonBar width="32%" className="max-w-[160px]" />
      {withValue ? <SkeletonBar value width="20%" className="mt-3 max-w-[96px]" /> : null}
      <SkeletonChartPlot height={height} className="mt-4" />
    </div>
  )
}
