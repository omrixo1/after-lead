import { Users } from 'lucide-react'

import { appLogoBg, appLogoSrc } from '@/lib/apps-logos'
import { OWN_LIVREURS_KEY } from '@/lib/livreur'
import { cn } from '@/lib/utils'

const SIZES = {
  xs: { box: 'size-5 rounded-md', pad: 'p-0.5', icon: 'size-3' },
  sm: { box: 'size-7 rounded-lg', pad: 'p-1', icon: 'size-4' },
  md: { box: 'size-9 rounded-xl', pad: 'p-1.5', icon: 'size-[18px]' },
  lg: { box: 'size-14 rounded-2xl', pad: 'p-2.5', icon: 'size-6' },
} as const

/** Logo tile of a livreur: the carrier's logo, or a team icon for « Mes propres livreurs ». */
export function LivreurLogo({ carrierKey, size = 'md', className }: { carrierKey: string; size?: keyof typeof SIZES; className?: string }) {
  const s = SIZES[size]
  if (carrierKey === OWN_LIVREURS_KEY) {
    return (
      <span
        aria-hidden
        className={cn(
          'inline-flex shrink-0 items-center justify-center bg-primary/10 text-primary dark:bg-primary/20',
          s.box,
          className,
        )}
      >
        <Users className={s.icon} />
      </span>
    )
  }
  const shipper = carrierKey === 'shipper'
  return (
    <span
      aria-hidden
      style={shipper ? { backgroundColor: '#7ddb40' } : undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-center overflow-hidden border border-black/5 dark:border-white/10',
        s.box,
        shipper ? '' : cn(s.pad, appLogoBg(carrierKey), 'dark:bg-neutral-900'),
        className,
      )}
    >
      <img src={appLogoSrc(carrierKey)} alt="" className="size-full object-contain" loading="lazy" />
    </span>
  )
}
