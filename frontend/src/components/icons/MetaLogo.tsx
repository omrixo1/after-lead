import { MetaLogo as PhosphorMetaLogo } from '@phosphor-icons/react/dist/icons/MetaLogo'

import { cn } from '@/lib/utils'

/** Bleu marque Meta (Business / Ads). */
export const META_BRAND_COLOR = '#0081FB'

/** Symbole Meta seul (pas le carré plein `fill`). */
export function MetaLogo({ className }: { className?: string }) {
  return (
    <PhosphorMetaLogo
      weight="regular"
      className={cn('shrink-0 text-[#0081FB] dark:text-[#60A5FA]', className)}
      aria-hidden
    />
  )
}

/** Même gabarit que la pastille Shopify dans la liste intégrations. */
export function MetaBrandBadge({
  className,
  size = 'list',
}: {
  className?: string
  size?: 'list' | 'header'
}) {
  const box = size === 'header' ? 'size-11' : 'size-10'
  const icon = size === 'header' ? 'size-6' : 'size-5'

  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-lg bg-[#0081FB]/18 text-[#0081FB] dark:bg-[#0081FB]/22 dark:text-[#60A5FA]',
        box,
        className,
      )}
    >
      <MetaLogo className={icon} />
    </span>
  )
}
