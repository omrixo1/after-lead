import { useMemo, useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { Button } from '@afterlead/ui'

import { ModalBody, ModalFooter, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import type { RecallPreset, TenantConfirmationSettings } from '@/lib/confirmation-api'
import { resolveRecallAt } from '@/lib/confirmation-schedule'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { RECALL_CHIPS, recallChipView } from '@/pages/orders/recall-chips'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  settings: TenantConfirmationSettings | null | undefined
  /** Confirm with ISO callbackAt. */
  onConfirm: (callbackAtIso: string) => void
  busy?: boolean
  title?: string
}

function toDatetimeLocalValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function PostponeSheet({ open, onOpenChange, settings, onConfirm, busy, title }: Props) {
  const { t } = useI18n()
  const [custom, setCustom] = useState('')
  const [showCustom, setShowCustom] = useState(false)

  const workHours = useMemo(
    () =>
      settings
        ? { start: settings.workdayStart || '09:00', end: settings.workdayEnd || '18:00' }
        : null,
    [settings],
  )

  const scheduleSettings = useMemo(() => {
    if (!settings) return null
    return settings
  }, [settings])

  function pickPreset(preset: Exclude<RecallPreset, 'custom'>) {
    if (!scheduleSettings) return
    const at = resolveRecallAt(preset, undefined, new Date(), scheduleSettings)
    onConfirm(at.toISOString())
  }

  function pickCustom() {
    if (!scheduleSettings || !custom) return
    const at = resolveRecallAt('custom', new Date(custom).toISOString(), new Date(), scheduleSettings)
    onConfirm(at.toISOString())
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setShowCustom(false)
          setCustom('')
        }
        onOpenChange(next)
      }}
    >
      <SheetContent showCloseButton={false} className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
        <ModalHeader
          title={title ?? t('orders.rescheduleAction')}
          onClose={() => onOpenChange(false)}
        />
        <ModalBody className="space-y-3">
          <p className="text-body-sm text-content-secondary">{t('ordersUi.next.hint.postpone')}</p>
          <div className="flex flex-col gap-1.5">
            {RECALL_CHIPS.map((chip) => {
              const view = recallChipView(chip, workHours)
              if (view.hidden) return null
              if (chip.kind === 'custom') {
                return (
                  <Button
                    key={chip.key}
                    type="button"
                    size="sm"
                    variant={showCustom ? 'secondary' : 'outline'}
                    className="justify-between"
                    disabled={busy || !scheduleSettings}
                    onClick={() => {
                      setShowCustom(true)
                      if (!custom) setCustom(toDatetimeLocalValue(new Date(Date.now() + 60 * 60_000)))
                    }}
                  >
                    <span>{t(chip.label)}</span>
                    <CalendarClock className="size-3.5 opacity-60" aria-hidden />
                  </Button>
                )
              }
              return (
                <Button
                  key={chip.key}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="justify-between"
                  disabled={busy || !scheduleSettings || !chip.preset}
                  onClick={() => chip.preset && pickPreset(chip.preset)}
                >
                  <span>{t(chip.label)}</span>
                  {view.hint ? (
                    <span className="tabular-nums text-content-secondary">{view.hint}</span>
                  ) : null}
                </Button>
              )
            })}
          </div>
          {showCustom ? (
            <div className={cn('rounded-lg border border-surface-border bg-surface-1 p-3 space-y-2')}>
              <label className="block space-y-1.5">
                <span className="text-label-sm text-content-secondary">
                  {t('confirmationQueue.customRecall')}
                </span>
                <input
                  type="datetime-local"
                  className="h-9 w-full rounded-lg border border-surface-border bg-surface-2 px-3 text-body-sm"
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                />
              </label>
            </div>
          ) : null}
        </ModalBody>
        <ModalFooter
          cancelLabel={t('common.cancel')}
          onCancel={() => onOpenChange(false)}
          confirmLabel={showCustom ? t('confirmationQueue.schedule') : undefined}
          confirmDisabled={!showCustom || !custom || busy}
          confirmLoading={busy}
          onConfirm={showCustom ? pickCustom : undefined}
        />
      </SheetContent>
    </Sheet>
  )
}
