import {
  LIFECYCLE_MUTED,
  LIFECYCLE_PROGRESS,
  StatusPill,
  type SoftTone,
} from '@afterlead/ui'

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
import { OrderStatusIcon, statusTone, StatusDot } from '@/pages/orders/order-status-visuals'
import { cn } from '@/lib/utils'

type Props = {
  label: string
  tone?: SoftTone
  status: OrderStatusApi
  /** Allowed next statuses (see buildNextStatuses). Empty = read-only pill. */
  next: NextStatusEntry[]
  onSelect?: (entry: NextStatusEntry) => void
  disabled?: boolean
  title?: string
  color?: string | null
}

/** Status badge with Shopify progress glyph; menu lists allowed next statuses. */
export function OrderStatusPill({ label, tone, status, next, onSelect, disabled, title, color }: Props) {
  const { t } = useI18n()
  const readonly = next.length === 0 || disabled || !onSelect
  const resolvedTone = tone ?? statusTone(status)
  const progress = LIFECYCLE_PROGRESS[status] ?? 'incomplete'
  const muted = LIFECYCLE_MUTED.has(status)

  const pill = (
    <StatusPill
      label={label}
      tone={resolvedTone}
      color={color}
      progress={progress}
      muted={muted}
      interactive={!readonly}
      title={title}
    />
  )

  if (readonly) return pill

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="group/trigger motion-press inline-flex rounded-lg border-0 bg-transparent p-0 focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none"
          aria-label={t('ordersUi.status.change', { status: label })}
        >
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
              <span className="block truncate text-label">{entry.label}</span>
              <span
                className={cn(
                  'block text-body-xs leading-4',
                  entry.destructive ? 'text-critical-strong' : 'text-content-secondary',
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
