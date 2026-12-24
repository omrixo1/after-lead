import { useState } from 'react'
import { CalendarClock, CalendarDays, CheckCircle2, XCircle } from 'lucide-react'

import { cn } from '@afterlead/ui'

import { Button } from '@/components/ui/button'
import type { RecallOutcome } from '@/lib/confirmation-api'
import { useI18n } from '@/lib/i18n'
import { shortDate } from '@/lib/tunis-day'

import { ScheduleDeliveryPanel } from './ScheduleDeliveryPanel'

const ACTION_CLASS =
  'inline-flex h-[48px] w-full items-center justify-start gap-2.5 rounded-full px-4 text-call-action transition-colors disabled:opacity-45'

/** « Rappel avant envoi » card: the order is confirmed for a later date; the agent checks it is still on. */
export function RecallBeforeShipPanel(props: {
  deliveryDay: string
  disabled?: boolean
  onOutcome: (outcome: RecallOutcome, date?: string) => void
}) {
  const { t } = useI18n()
  const [rescheduling, setRescheduling] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const date = shortDate(props.deliveryDay)

  return (
    <div data-testid="recall-before-ship">
      <div className="flex items-start gap-[10px] rounded-[12px] bg-info-soft p-[12px]">
        <span className="inline-flex size-[28px] shrink-0 items-center justify-center rounded-[8px] bg-card text-info-strong">
          <CalendarClock className="size-[16px]" />
        </span>
        <div className="min-w-0">
          <p className="text-body-md font-semibold text-foreground">{t('scheduledDelivery.recall.title', { date })}</p>
          <p className="mt-0.5 text-body-sm text-content-secondary">{t('scheduledDelivery.recall.desc')}</p>
        </div>
      </div>
      <div className="mt-3 grid gap-[8px]">
        <Button
          type="button"
          variant="ghost"
          disabled={props.disabled}
          data-testid="recall-ship-ok"
          onClick={() => props.onOutcome('ship_ok')}
          className={cn(ACTION_CLASS, 'bg-success-strong text-on-inverse hover:opacity-90')}
        >
          <CheckCircle2 className="icon-on-solid size-[18px] shrink-0" />
          <span className="truncate">{t('scheduledDelivery.recall.ok')}</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={props.disabled}
          data-testid="recall-reschedule"
          aria-expanded={rescheduling}
          onClick={() => {
            setConfirmCancel(false)
            setRescheduling((v) => !v)
          }}
          className={cn(ACTION_CLASS, 'bg-info-soft text-info-strong hover:bg-info-soft-hover aria-expanded:bg-info-soft-hover')}
        >
          <CalendarDays className="size-[18px] shrink-0" />
          <span className="truncate">{t('scheduledDelivery.recall.reschedule')}</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={props.disabled}
          data-testid="recall-cancel"
          onClick={() => {
            if (!confirmCancel) {
              setRescheduling(false)
              setConfirmCancel(true)
              return
            }
            props.onOutcome('cancel')
          }}
          className={cn(
            ACTION_CLASS,
            confirmCancel
              ? 'bg-critical-strong text-on-inverse hover:opacity-90'
              : 'bg-critical-soft text-critical-strong hover:bg-critical-soft-hover',
          )}
        >
          <XCircle className={cn('size-[18px] shrink-0', confirmCancel && 'icon-on-solid')} />
          <span className="truncate">
            {t(confirmCancel ? 'scheduledDelivery.recall.cancelConfirm' : 'scheduledDelivery.recall.cancel')}
          </span>
        </Button>
      </div>
      {rescheduling ? (
        <ScheduleDeliveryPanel
          mode="reschedule"
          disabled={props.disabled}
          onSubmit={(s) => props.onOutcome('reschedule', s.date)}
          onClose={() => setRescheduling(false)}
        />
      ) : null}
    </div>
  )
}
