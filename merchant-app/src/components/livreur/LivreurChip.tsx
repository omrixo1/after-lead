import { ChevronDown } from 'lucide-react'

import { LivreurLogo } from '@/components/livreur/LivreurLogo'
import { useI18n } from '@/lib/i18n'
import { livreurName } from '@/lib/livreur'
import { cn } from '@/lib/utils'

/** « 🟦 Shipper ▾ »: the livreur of an order as a chip (logo + name); the chevron says it can be changed. */
export function LivreurChip({
  carrier,
  editable = false,
  className,
}: {
  carrier: { name: string; carrierKey: string }
  editable?: boolean
  className?: string
}) {
  const { t } = useI18n()
  return (
    <span
      className={cn(
        'inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-neutral-200 bg-white py-0.5 pe-2 ps-0.5 text-[12.5px] font-medium text-neutral-800 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100',
        editable && 'transition-colors hover:border-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-700',
        className,
      )}
    >
      <LivreurLogo carrierKey={carrier.carrierKey} size="xs" className="ms-0.5" />
      <span className="whitespace-nowrap">{livreurName(carrier, t)}</span>
      {editable ? <ChevronDown className="size-3 shrink-0 text-neutral-400" aria-hidden /> : null}
    </span>
  )
}
