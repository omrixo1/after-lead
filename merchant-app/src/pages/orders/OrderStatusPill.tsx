import {
  LIFECYCLE_MUTED,
  LIFECYCLE_PROGRESS,
  StatusBadge,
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
  /**
   * Tooltip only when it adds info beyond `label` (e.g. since / actor / blocked
   * reason). Do not pass the same string as the badge label.
   */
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
  // Drop title when it only repeats the visible label.
  const tip = title && title.trim() && title.trim() !== label.trim() ? title : undefined

  if (readonly) {
    return (
      <StatusBadge
        tone={resolvedTone}
        color={color}
        progress={progress}
        muted={muted}
        title={tip}
      >
        {label}
      </StatusBadge>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <StatusBadge
          interactive
          tone={resolvedTone}
          color={color}
          progress={progress}
          muted={muted}
          title={tip}
          aria-label={t('ordersUi.status.change', { status: label })}
          className="motion-press"
        >
          {label}
        </StatusBadge>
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
              <StatusDot
                status={entry.status}
                color={entry.color}
                className="absolute -end-0.5 -bottom-0.5 size-2 ring-2 ring-surface-3"
              />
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
