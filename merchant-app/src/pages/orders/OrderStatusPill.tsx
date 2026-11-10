import { StatusPill } from '@afterlead/ui'

import { type StatusTone } from '@/components/data-table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/lib/i18n'
import type { OrderStatusApi } from '@/lib/orders-api'
import type { NextStatusEntry } from '@/pages/orders/order-status-menu'
import { OrderStatusIcon, StatusDot } from '@/pages/orders/order-status-visuals'
import { cn } from '@/lib/utils'

type Props = {
  label: string
  tone: StatusTone
  status: OrderStatusApi
  /** Allowed next statuses (see buildNextStatuses). Empty = read-only pill. */
  next: NextStatusEntry[]
  onSelect: (entry: NextStatusEntry) => void
  disabled?: boolean
  title?: string
  color?: string | null
}

/** Status pill with its lifecycle icon; the menu lists allowed next statuses only. */
export function OrderStatusPill({ label, tone, status, next, onSelect, disabled, title, color }: Props) {
  const { t } = useI18n()
  const readonly = next.length === 0 || disabled

  const pill = (
    <StatusPill
      label={label}
      tone={tone}
      color={color}
      icon={<OrderStatusIcon status={status} />}
      interactive={!readonly}
      title={title}
    />
  )

  if (readonly) return pill

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="inline-flex rounded-full border-0 bg-transparent p-0 focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none">
          {pill}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[280px]">
        <DropdownMenuLabel>{t('ordersUi.next.title')}</DropdownMenuLabel>
        {next.map((entry) => (
          <DropdownMenuItem
            key={entry.key}
            variant={entry.destructive ? 'destructive' : 'default'}
            textValue={entry.label}
            onSelect={() => onSelect(entry)}
            className="h-auto items-start gap-2.5 py-1.5"
          >
            <span className="relative mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-black/[0.04] dark:bg-white/[0.06]">
              <OrderStatusIcon status={entry.status} />
              <StatusDot status={entry.status} color={entry.color} className="absolute -end-0.5 -bottom-0.5 size-2 ring-2 ring-surface-3" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{entry.label}</span>
              <span
                className={cn(
                  'block text-[11.5px] leading-4',
                  entry.destructive ? 'text-red-500/80 dark:text-red-300/80' : 'text-neutral-500 dark:text-neutral-400',
                )}
              >
                {t(entry.hint)}
              </span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
