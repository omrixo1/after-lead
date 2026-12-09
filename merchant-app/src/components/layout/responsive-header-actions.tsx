import { MoreHorizontal } from 'lucide-react'
import type { ReactNode } from 'react'

import { IconButton } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useBelowMd } from '@/components/layout/use-breakpoint'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export type HeaderOverflowItem = {
  id: string
  label: string
  icon?: ReactNode
  onSelect: () => void
  disabled?: boolean
}

/**
 * Phone: keep `primary`, fold `overflow` into ⋯.
 * md+: render `desktop` (full action row) when provided, else primary + overflow as buttons via desktop.
 */
export function ResponsiveHeaderActions({
  primary,
  overflow = [],
  desktop,
  className,
}: {
  primary?: ReactNode
  overflow?: HeaderOverflowItem[]
  /** Full action cluster for md+ (preferred). */
  desktop?: ReactNode
  className?: string
}) {
  const belowMd = useBelowMd()
  const { t } = useI18n()

  if (!belowMd) {
    return <div className={cn('flex shrink-0 items-center gap-1.5', className)}>{desktop ?? primary}</div>
  }

  return (
    <div className={cn('flex shrink-0 items-center gap-1.5', className)}>
      {primary}
      {overflow.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton
              type="button"
              variant="secondary"
              size="icon"
              label={t('orders.moreActions')}
              icon={<MoreHorizontal />}
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {overflow.map((item) => (
              <DropdownMenuItem key={item.id} disabled={item.disabled} onSelect={item.onSelect}>
                {item.icon}
                {item.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  )
}
