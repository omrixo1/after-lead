import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { OUTCOME_LABEL_KEYS, type PendingOutcomeItem } from '@/lib/confirmation-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { isExpiredOutcome, isFailedOutcome } from '@/pages/orders/pending-outcomes'

/**
 * « En attente de synchronisation (n) » in the session bar: the call results not on the server yet. Click → each one
 * (order, result, last error, attempts) with « Réessayer » / « Abandonner ». A result the server rejected (4xx) is
 * failed: its reason in red, never sent again by itself.
 */
export function PendingSyncChip({
  items,
  open,
  onOpenChange,
  onRetry,
  onAbandon,
}: {
  items: PendingOutcomeItem[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onRetry: (id: string) => void
  onAbandon: (id: string) => void
}) {
  const { t } = useI18n()
  if (!items.length) return null
  const failed = items.filter(isFailedOutcome).length
  const expired = items.filter(isExpiredOutcome).length
  const pending = items.length - failed - expired

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="pending-sync-chip"
          className={cn(
            'h-auto rounded-full px-2.5 py-1 text-body-sm',
            failed && !pending
              ? 'bg-critical-soft text-critical-strong hover:bg-critical-soft'
              : 'bg-warning-soft text-warning-strong hover:bg-warning-soft',
          )}
        >
          {pending
            ? t('confirmationQueue.pendingSync', { count: pending })
            : t('confirmationQueue.sync.failedChip', { count: failed })}
          {pending && failed ? (
            <span className="size-1.5 shrink-0 rounded-full bg-critical-strong" aria-hidden />
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-96 p-2" data-testid="pending-sync-list">
        <p className="px-2 pb-1.5 pt-1 text-call-title text-foreground">{t('confirmationQueue.sync.title')}</p>
        <ul className="flex flex-col gap-1">
          {items.map((item) => {
            const isFailed = isFailedOutcome(item)
            const isExpired = isExpiredOutcome(item)
            const outcomeKey = OUTCOME_LABEL_KEYS[item.body.outcome]
            return (
              <li
                key={item.id}
                data-testid="pending-sync-item"
                data-status={isFailed ? 'failed' : isExpired ? 'expired' : 'pending'}
                className="rounded-lg px-2 py-2 hover:bg-surface-hover"
              >
                <div className="flex items-center gap-2">
                  <span className="font-semibold tabular-nums text-foreground">
                    {item.orderRef ?? `#${item.orderId.slice(-6)}`}
                  </span>
                  <span className="min-w-0 truncate text-body-sm text-foreground">
                    {outcomeKey ? t(outcomeKey) : item.body.outcome}
                  </span>
                  <span
                    className={cn(
                      'ms-auto shrink-0 text-body-xs',
                      isFailed ? 'text-critical-strong' : 'text-muted-foreground',
                    )}
                  >
                    {isFailed
                      ? t('confirmationQueue.sync.failed')
                      : isExpired
                        ? t('offline.expired')
                        : t('confirmationQueue.sync.pending')}
                  </span>
                </div>
                {item.lastError ? (
                  <p
                    data-testid="pending-sync-error"
                    className={cn('mt-0.5 text-body-sm', isFailed ? 'text-critical-strong' : 'text-muted-foreground')}
                  >
                    {item.lastError}
                  </p>
                ) : null}
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="text-body-xs tabular-nums text-muted-foreground">
                    {t('confirmationQueue.sync.attempts', { count: item.retryCount ?? 0 })}
                  </span>
                  <Button type="button" variant="secondary" size="sm" className="ms-auto" onClick={() => onRetry(item.id)}>
                    {t('confirmationQueue.sync.retry')}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => onAbandon(item.id)}>
                    {t('confirmationQueue.sync.abandon')}
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
