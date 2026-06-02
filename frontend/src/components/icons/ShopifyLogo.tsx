import { cn } from '@/lib/utils'

/** Vert marque Shopify. */
export const SHOPIFY_BRAND_COLOR = '#95BF47'

export const SHOPIFY_ICON_SRC = '/logos/shopify-icon.svg'

export function ShopifyLogo({ className }: { className?: string }) {
  return (
    <img
      src={SHOPIFY_ICON_SRC}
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

export type ShopifyBrandBadgeSize = keyof typeof badgeSizes

export function ShopifyBrandBadge({
  className,
  size = 'list',
}: {
  className?: string
  size?: ShopifyBrandBadgeSize
}) {
  const { box, icon } = badgeSizes[size]

  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#95BF47]/15 p-1 dark:bg-[#95BF47]/22',
        box,
        className,
      )}
    >
      <ShopifyLogo className={icon} />
    </span>
  )
}
