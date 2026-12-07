import { useState } from 'react'
import { CalendarDays } from 'lucide-react'

import { toast } from '@afterlead/ui'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { addDays } from '@/lib/scheduled-delivery'
import { shortDate } from '@/lib/tunis-day'
import { ScheduleDeliveryPanel } from '@/pages/orders/ScheduleDeliveryPanel'

/**
 * Order drawer · « Livraison programmée »: the delivery day, when it goes to preparation, and (while the order is
 * still held) « Modifier la date » / « Livrer dès que possible ». Every change is logged in the journal.
 */
export function ScheduledDeliveryCard(props: {
  day: string
  held: boolean
  recallBeforeShip: boolean
  leadDays: number
  onChange?: (date: string | null) => Promise<unknown>
}) {
  const { t } = useI18n()
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const canEdit = props.held && Boolean(props.onChange)

  async function save(date: string | null) {
    if (!props.onChange || busy) return
    setBusy(true)
    try {
      await props.onChange(date)
      setEditing(false)
      toast.success(
        date
          ? t('scheduledDelivery.recall.done.rescheduled', { date: shortDate(date) })
          : t('scheduledDelivery.drawer.asapDone'),
      )
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : t('scheduledDelivery.drawer.saveError'))
    } finally {
      setBusy(false)
    }
  }

  const status = props.held
    ? t('scheduledDelivery.drawer.prepOn', { date: shortDate(addDays(props.day, -props.leadDays)) })
    : t('scheduledDelivery.drawer.released')

  return (
    <div className="rounded-xl border border-surface-border p-3 dark:border-white/10" data-testid="scheduled-delivery-card">
      <div className="flex items-center gap-2.5">
        <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-ai-soft text-ai-strong">
          <CalendarDays className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-body-md font-semibold text-foreground">
            {t('scheduledDelivery.badge', { date: shortDate(props.day) })}
          </p>
          <p className="truncate text-body-sm text-content-secondary">
            {props.held && props.recallBeforeShip ? `${status} · ${t('scheduledDelivery.drawer.recall')}` : status}
          </p>
        </div>
        {canEdit ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            aria-expanded={editing}
            onClick={() => setEditing((v) => !v)}
            data-testid="scheduled-delivery-change"
          >
            {t('scheduledDelivery.drawer.change')}
          </Button>
        ) : null}
      </div>
      {canEdit && editing ? (
        <>
          <ScheduleDeliveryPanel
            mode="reschedule"
            keyboard={false}
            initialDay={props.day}
            disabled={busy}
            onSubmit={(schedule) => void save(schedule.date)}
            onClose={() => setEditing(false)}
          />
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => void save(null)}
            className="mt-2 w-full"
            data-testid="scheduled-delivery-asap"
          >
            {t('scheduledDelivery.drawer.asap')}
          </Button>
        </>
      ) : null}
    </div>
  )
}
