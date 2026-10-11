import { cn } from '@/lib/utils'

export const PRESTASHOP_BRAND_COLOR = '#251B5B'

export const PRESTASHOP_ICON_SRC = '/logos/prestashop-logo-svgrepo-com.svg'

export function PrestaShopLogo({ className }: { className?: string }) {
  return (
    <img
      src={PRESTASHOP_ICON_SRC}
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

export type PrestaShopBrandBadgeSize = keyof typeof badgeSizes

export function PrestaShopBrandBadge({
  className,
  size = 'list',
}: {
  className?: string
  size?: PrestaShopBrandBadgeSize
}) {
  const { box, icon } = badgeSizes[size]

  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#251B5B]/10 p-1 dark:bg-[#251B5B]/25',
        box,
        className,
      )}
    >
      <PrestaShopLogo className={icon} />
    </span>
  )
}
