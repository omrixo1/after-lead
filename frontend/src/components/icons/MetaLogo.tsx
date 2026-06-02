import { cn } from '@/lib/utils'

/** Bleu marque Meta (Business / Ads). */
export const META_BRAND_COLOR = '#0081FB'

export const META_ICON_SRC = '/logos/Meta_Platforms_logo.svg'

export function MetaLogo({ className }: { className?: string }) {
  return (
    <img
      src={META_ICON_SRC}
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

export type MetaBrandBadgeSize = keyof typeof badgeSizes

export function MetaBrandBadge({
  className,
  size = 'list',
}: {
  className?: string
  size?: MetaBrandBadgeSize
}) {
  const { box, icon } = badgeSizes[size]

  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#0081FB]/12 p-1 dark:bg-[#0081FB]/18',
        box,
        className,
      )}
    >
      <MetaLogo className={icon} />
    </span>
  )
}
