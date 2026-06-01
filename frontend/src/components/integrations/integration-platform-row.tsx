import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'

import { MetaLogo } from '@/components/icons/MetaLogo'
import { ShipperBrandBadge } from '@/components/icons/ShipperLogo'
import { ShopifyLogo } from '@/components/icons/ShopifyLogo'
import type { IntegrationPlatformCard } from '@/lib/integrations-platforms'
import { cn } from '@/lib/utils'

type IntegrationPlatformRowProps = {
  platform: IntegrationPlatformCard
  variant?: 'row' | 'card'
}

export function IntegrationPlatformRow({ platform, variant = 'row' }: IntegrationPlatformRowProps) {
  return (
    <Link
      to={platform.href}
      className={cn(
        'group flex w-full items-center gap-3 text-left outline-none transition-colors duration-150',
        variant === 'card'
          ? 'h-full rounded-lg border border-[#E5E7EB] p-3 hover:border-[#1F2937]/20 hover:bg-[#F9FAFB] dark:border-border dark:hover:border-primary/25 dark:hover:bg-muted/20'
          : cn(
              'gap-4 border-b border-[#E5E7EB] px-4 py-3 last:border-b-0 dark:border-border',
              'hover:bg-[#F9FAFB] dark:hover:bg-muted/20',
            ),
        'focus-visible:ring-2 focus-visible:ring-[#10B981]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
      )}
    >
      <PlatformIcon id={platform.id} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-[#1F2937] dark:text-foreground">{platform.name}</p>
        <p className="mt-0.5 line-clamp-2 text-xs text-[#6B7280] dark:text-muted-foreground">
          {platform.description}
        </p>
      </div>
      <ChevronRight
        className="size-4 shrink-0 text-[#9CA3AF] transition-transform duration-200 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none dark:text-muted-foreground"
        aria-hidden
      />
    </Link>
  )
}

function PlatformIcon({ id }: { id: IntegrationPlatformCard['id'] }) {
  if (id === 'shopify') {
    return (
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#95BF47]/18 text-[#4a7c2c] dark:bg-[#95BF47]/22">
        <ShopifyLogo className="size-4" />
      </span>
    )
  }
  if (id === 'shipper') {
    return <ShipperBrandBadge size="tile" />
  }
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#0081FB]/18 text-[#0081FB] dark:bg-[#0081FB]/22 dark:text-[#60A5FA]">
      <MetaLogo className="size-4" />
    </span>
  )
}
