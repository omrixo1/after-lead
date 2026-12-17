import type { CSSProperties, HTMLAttributes, ReactNode } from 'react'

import { cn } from '../cn'
import { surface } from '../theme/tokens'

/** Fond de page canonique (légèrement plus sombre que les cartes). */
export function PageShell({
  children,
  className,
  style,
}: {
  children: ReactNode
  className?: string
  style?: CSSProperties
}) {
  return (
    <section
      style={style}
      className={cn(
        'relative flex h-full min-h-0 flex-col overflow-hidden bg-transparent p-4 antialiased',
        className,
      )}
    >
      {children}
    </section>
  )
}

/** Carte / panneau principal §5 (radius 20, sans bordure, shadow-card). Prefer `<Card>`. */
export function SurfaceCard({
  children,
  className,
  flat = false,
  subtle = false,
  ...rest
}: {
  children: ReactNode
  className?: string
  flat?: boolean
  /** Inner tile: radius 12, surface-secondary, no shadow. */
  subtle?: boolean
} & Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'className'>) {
  const base = subtle ? surface.cardSubtle : flat ? surface.cardFlat : surface.card
  return (
    <div className={cn(base, className)} {...rest}>
      {children}
    </div>
  )
}
