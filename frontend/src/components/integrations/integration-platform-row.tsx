import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'

import { MetaBrandBadge } from '@/components/icons/MetaLogo'
import { PrestaShopBrandBadge } from '@/components/icons/PrestaShopLogo'
import { ShipperBrandBadge } from '@/components/icons/ShipperLogo'
import { ShopifyBrandBadge } from '@/components/icons/ShopifyLogo'
import { WooCommerceBrandBadge } from '@/components/icons/WooCommerceLogo'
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
        'group flex w-full items-center text-left outline-none transition-colors duration-150',
        variant === 'card'
          ? 'h-full min-h-[5.25rem] gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-px hover:border-[#1F2937]/15 hover:bg-[#FAFAFA] hover:shadow-md dark:border-border dark:bg-card/50 dark:hover:border-primary/30 dark:hover:bg-muted/25'
          : cn(
              'gap-4 border-b border-[#E5E7EB] px-4 py-3 last:border-b-0 dark:border-border',
              'hover:bg-[#F9FAFB] dark:hover:bg-muted/20',
            ),
        'focus-visible:ring-2 focus-visible:ring-[#10B981]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
      )}
    >
      <PlatformIcon id={platform.id} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-[#1F2937] sm:text-base dark:text-foreground">
          {platform.name}
        </p>
        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#6B7280] sm:text-sm dark:text-muted-foreground">
          {platform.description}
        </p>
      </div>
      <ChevronRight
        className="size-4 shrink-0 text-[#9CA3AF] transition-transform duration-200 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none sm:size-5 dark:text-muted-foreground"
        aria-hidden
      />
    </Link>
  )
}

function PlatformIcon({ id }: { id: IntegrationPlatformCard['id'] }) {
  if (id === 'shopify') return <ShopifyBrandBadge size="tile" />
  if (id === 'woocommerce') return <WooCommerceBrandBadge size="tile" />
  if (id === 'prestashop') return <PrestaShopBrandBadge size="tile" />
  if (id === 'meta') return <MetaBrandBadge size="tile" />
  if (id === 'shipper') return <ShipperBrandBadge size="tile" />
  return <MetaBrandBadge size="tile" className="opacity-50" />
}
