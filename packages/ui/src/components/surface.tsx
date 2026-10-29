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
        'relative flex h-full min-h-0 flex-col overflow-hidden px-4 py-3 antialiased',
        surface.page,
        className,
      )}
    >
      {children}
    </section>
  )
}

/** Carte / panneau principal (radius 12, bordure 1px, ombre soft). */
export function SurfaceCard({
  children,
  className,
  flat = false,
}: {
  children: ReactNode
  className?: string
  flat?: boolean
}) {
  return <div className={cn(flat ? surface.cardFlat : surface.card, className)}>{children}</div>
}
