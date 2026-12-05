import type { CSSProperties, ReactNode } from 'react'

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

/** Carte / panneau principal §5 (radius 20, sans bordure, shadow-card). */
export function SurfaceCard({
  children,
  className,
  flat = false,
}: {
  children: ReactNode
  className?: string
  flat?: boolean
}) {
  return (
    <div className={cn(flat ? surface.cardFlat : surface.card, 'border-0', className)}>{children}</div>
  )
}
