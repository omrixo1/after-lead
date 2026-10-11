import { cn } from '@/lib/utils'

/** Icône « S » sur fond vert (carré arrondi). */
export const SHIPPER_ICON_SRC = '/logos/shipper.svg'

/** Wordmark horizontal (paramètres fulfillment). */
export const SHIPPER_WORDMARK_SRC = '/logos/shipper.market-logo-1.svg'

/** Logo Shipper — le SVG inclut déjà le fond vert : pas de pastille colorée en plus. */
export function ShipperLogo({ className }: { className?: string }) {
  return (
    <img
      src={SHIPPER_ICON_SRC}
      alt=""
      className={cn('size-full object-contain', className)}
      aria-hidden
    />
  )
}

const badgeSizes = {
  /** Cartes Apps / intégrations (grille). */
  tile: { box: 'size-12', icon: 'size-10' },
  /** Listes compactes. */
  list: { box: 'size-10', icon: 'size-8' },
  /** En-tête page intégration. */
  header: { box: 'size-11', icon: 'size-9' },
} as const

export type ShipperBrandBadgeSize = keyof typeof badgeSizes

/** Pastille marque Shipper — même rendu partout (Apps, pages intégration). */
export function ShipperBrandBadge({
  className,
  size = 'list',
}: {
  className?: string
  size?: ShipperBrandBadgeSize
}) {
  const { box, icon } = badgeSizes[size]

  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-xl p-0',
        box,
        className,
      )}
    >
      <ShipperLogo className={icon} />
    </span>
  )
}
