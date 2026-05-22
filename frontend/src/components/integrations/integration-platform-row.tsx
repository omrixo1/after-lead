import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { MetaLogo } from '@/components/icons/MetaLogo'
import { ShopifyLogo } from '@/components/icons/ShopifyLogo'
import type { IntegrationPlatformCard } from '@/lib/integrations-platforms'
import { cn } from '@/lib/utils'

export function IntegrationPlatformRow({ platform }: { platform: IntegrationPlatformCard }) {
  return (
    <Collapsible className="border-b border-[#E5E7EB] last:border-b-0 dark:border-border">
      <CollapsibleTrigger
        className={cn(
          'group flex w-full items-center gap-4 px-5 py-4 text-left outline-none transition-colors duration-150',
          'hover:bg-[#F9FAFB] dark:hover:bg-muted/20',
          'focus-visible:ring-2 focus-visible:ring-[#10B981]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          'data-[state=open]:bg-[#F9FAFB]/80 dark:data-[state=open]:bg-muted/15',
          '[&[data-state=open]>svg.chevron]:rotate-90',
        )}
      >
        <PlatformIcon id={platform.id} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[#1F2937] dark:text-foreground">{platform.name}</p>
          <p className="mt-0.5 line-clamp-1 text-xs text-[#6B7280] group-data-[state=open]:hidden dark:text-muted-foreground">
            {platform.description}
          </p>
        </div>
        <ChevronRight
          className="chevron size-4 shrink-0 text-[#9CA3AF] transition-transform duration-200 ease-out motion-reduce:transition-none dark:text-muted-foreground"
          aria-hidden
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="space-y-3 px-5 pb-4 pl-[3.75rem] motion-reduce:transition-none">
          <p className="text-xs leading-relaxed text-[#6B7280] dark:text-muted-foreground">
            {platform.description}
          </p>
          <Link
            to={platform.href}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#1F2937] shadow-sm transition-colors duration-150 hover:bg-[#F9FAFB] dark:border-border dark:bg-card dark:text-foreground dark:hover:bg-muted/30"
            onClick={(e) => e.stopPropagation()}
          >
            Configurer
            <ChevronRight className="size-3.5 opacity-70" aria-hidden />
          </Link>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}

function PlatformIcon({ id }: { id: IntegrationPlatformCard['id'] }) {
  if (id === 'shopify') {
    return (
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#95BF47]/18 text-[#4a7c2c] dark:bg-[#95BF47]/22">
        <ShopifyLogo className="size-5" />
      </span>
    )
  }
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#0081FB]/18 text-[#0081FB] dark:bg-[#0081FB]/22 dark:text-[#60A5FA]">
      <MetaLogo className="size-5" />
    </span>
  )
}
