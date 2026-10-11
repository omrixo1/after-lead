import { cn } from '@/lib/utils'

export const WOOCOMMERCE_BRAND_COLOR = '#7F54B3'

/** Icône Woo (bulle violette). */
export const WOOCOMMERCE_ICON_SRC = '/logos/woocommerce-icon.svg'

/** Wordmark horizontal. */
export const WOOCOMMERCE_WORDMARK_SRC = '/logos/woocommerce2.svg'

export function WooCommerceLogo({ className }: { className?: string }) {
  return (
    <img
      src={WOOCOMMERCE_ICON_SRC}
      alt=""
      className={cn('size-full object-contain', className)}
      aria-hidden
    />
  )
}

const badgeSizes = {
  tile: { box: 'size-12', icon: 'size-10' },
  list: { box: 'size-10', icon: 'size-8' },
  header: { box: 'size-11', icon: 'size-9' },
} as const

export type WooCommerceBrandBadgeSize = keyof typeof badgeSizes

export function WooCommerceBrandBadge({
  className,
  size = 'list',
}: {
  className?: string
  size?: WooCommerceBrandBadgeSize
}) {
  const { box, icon } = badgeSizes[size]

  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#7F54B3]/12 p-1 dark:bg-[#7F54B3]/20',
        box,
        className,
      )}
    >
      <WooCommerceLogo className={icon} />
    </span>
  )
}
