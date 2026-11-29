import type { ReactNode } from 'react'

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

/**
 * « Physique » stock figure. When some of it sits in ready bags, the figure gets a dotted underline and the
 * tooltip « dont X en colis prêts » (same wording on Stock, Catalogue and the product drawer).
 */
export function PhysicalQty({
  value,
  inBags = 0,
  className,
  children,
}: {
  value: number | null | undefined
  inBags?: number
  className?: string
  children?: ReactNode
}) {
  const { t } = useI18n()
  const body = children ?? (value ?? '—')
  if (!inBags || inBags <= 0) return <span className={className}>{body}</span>
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className={cn(
            'cursor-help underline decoration-neutral-400 decoration-dotted underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-primary/50 dark:decoration-neutral-500',
            className,
          )}
        >
          {body}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-60 text-xs">{t('productsUi.inv.inBags', { n: inBags })}</TooltipContent>
    </Tooltip>
  )
}
