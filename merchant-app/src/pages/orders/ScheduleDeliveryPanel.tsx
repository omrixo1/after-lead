import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, X } from 'lucide-react'

import { Checkbox, Input, cn } from '@afterlead/ui'
import { Button, IconButton } from '@/components/ui/button'
import type { DeliverySchedule } from '@/lib/confirmation-api'
import { useI18n } from '@/lib/i18n'
import { scheduleBounds, schedulePresets, validateScheduleDay } from '@/lib/scheduled-delivery'
import { shortDate, tunisToday } from '@/lib/tunis-day'

const CHIP_CLASS =
  'inline-flex h-[36px] w-full min-w-0 items-center justify-between gap-2 rounded-[10px] border border-surface-border bg-card px-[10px] text-start text-body-md text-foreground transition-colors hover:bg-fill-hover disabled:cursor-not-allowed disabled:opacity-45'
const CHIP_ON = 'border-success-strong bg-success-soft hover:bg-success-soft'
const KEY_CHIP =
  'inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-[6px] border border-surface-border bg-fill px-[4px] text-body-xs font-medium tabular-nums text-content-secondary'

/**
 * « Confirmer · livrer plus tard » (and « Décaler la date » on the recall card): presets, a date field, then one
 * action. Keys 1–5 pick a chip, Entrée validates, Échap closes (handled by the page).
 */
export function ScheduleDeliveryPanel(props: {
  mode: 'confirm' | 'reschedule'
  disabled?: boolean
  initialDay?: string | null
  /** Keys 1–5 / Entrée on the whole window (the call screen). Off where other fields share the page (drawer). */
  keyboard?: boolean
  onSubmit: (schedule: DeliverySchedule) => void
  onClose: () => void
  className?: string
}) {
  const { t } = useI18n()
  const today = tunisToday()
  const presets = useMemo(() => schedulePresets(today), [today])
  const bounds = scheduleBounds(today)
  const [day, setDay] = useState<string>(props.initialDay ?? '')
  const [picking, setPicking] = useState(false)
  const [recallBeforeShip, setRecallBeforeShip] = useState(true)
  const [note, setNote] = useState('')
  const error = day ? validateScheduleDay(day, today) : null
  const ready = Boolean(day) && !error && !props.disabled

  const submit = () => {
    if (!ready) return
    props.onSubmit({ date: day, recallBeforeShip, ...(note.trim() ? { note: note.trim() } : {}) })
  }

  useEffect(() => {
    if (props.keyboard === false) return
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName
      const inField = tag === 'INPUT' || tag === 'TEXTAREA'
      if (e.key === 'Enter' && (!inField || (e.target as HTMLInputElement).type !== 'date')) {
        e.preventDefault()
        submit()
        return
      }
      if (inField || !/^[1-5]$/.test(e.key)) return
      e.preventDefault()
      const n = Number(e.key)
      if (n === 5) {
        setPicking(true)
        return
      }
      const preset = presets[n - 1]
      if (preset && !validateScheduleDay(preset.day, today)) {
        setPicking(false)
        setDay(preset.day)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className={cn('mt-3 rounded-[12px] bg-success-soft/50 p-[10px]', props.className)} data-testid="schedule-delivery-panel">
      <div className="mb-2 flex items-center gap-2">
        <p className="text-body-sm font-medium text-content-secondary">{t('scheduledDelivery.panelTitle')}</p>
        <IconButton
          type="button"
          label={t('common.close')}
          onClick={props.onClose}
          className="ms-auto"
          icon={<X className="size-[16px]" />}
        />
      </div>
      <div className="grid gap-[4px]">
        {presets.map((p, i) => {
          const invalid = validateScheduleDay(p.day, today)
          return (
            <Button
              key={p.id}
              type="button"
              variant="ghost"
              disabled={Boolean(invalid) || props.disabled}
              title={invalid === 'sunday' ? t('scheduledDelivery.error.sunday') : undefined}
              data-testid={`schedule-preset-${p.id}`}
              onClick={() => {
                setPicking(false)
                setDay(p.day)
              }}
              className={cn(CHIP_CLASS, !picking && day === p.day && CHIP_ON)}
            >
              <span className="flex min-w-0 items-center gap-2">
                {props.keyboard !== false ? <span className={KEY_CHIP}>{i + 1}</span> : null}
                <span className="truncate font-medium">{t(`scheduledDelivery.preset.${p.id}`)}</span>
              </span>
              <span className="shrink-0 text-body-sm tabular-nums text-content-secondary">{shortDate(p.day)}</span>
            </Button>
          )
        })}
        <Button
          type="button"
          variant="ghost"
          disabled={props.disabled}
          data-testid="schedule-preset-pick"
          onClick={() => setPicking(true)}
          className={cn(CHIP_CLASS, picking && CHIP_ON)}
        >
          <span className="flex min-w-0 items-center gap-2">
            {props.keyboard !== false ? <span className={KEY_CHIP}>5</span> : null}
            <span className="truncate font-medium">{t('scheduledDelivery.pickDate')}</span>
          </span>
          <CalendarDays className="size-[16px] shrink-0 text-content-secondary" />
        </Button>
      </div>
      {picking ? (
        <div className="mt-2">
          <Input
            type="date"
            autoFocus
            min={bounds.min}
            max={bounds.max}
            value={day}
            onChange={(e) => setDay(e.target.value)}
            aria-invalid={Boolean(error) || undefined}
            data-testid="schedule-date-input"
            className="h-[40px]"
          />
        </div>
      ) : null}
      {error ? (
        <p className="mt-1.5 text-body-sm text-critical-strong" role="alert">
          {t(error === 'sunday' ? 'scheduledDelivery.error.sunday' : 'scheduledDelivery.error.range')}
        </p>
      ) : null}
      {props.mode === 'confirm' ? (
        <>
          <label className="mt-3 flex cursor-pointer items-center gap-2 text-body-md text-foreground">
            <Checkbox
              checked={recallBeforeShip}
              onCheckedChange={(v) => setRecallBeforeShip(v === true)}
              data-testid="schedule-recall-before"
            />
            {t('scheduledDelivery.recallBefore')}
          </label>
          <Input
            value={note}
            maxLength={500}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('scheduledDelivery.notePlaceholder')}
            aria-label={t('scheduledDelivery.note')}
            className="mt-2 h-[40px]"
          />
        </>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        disabled={!ready}
        onClick={submit}
        data-testid="schedule-submit"
        className="mt-3 inline-flex h-[44px] w-full items-center justify-center gap-2 rounded-full bg-success-strong px-4 text-call-action text-on-inverse hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
      >
        <CalendarDays className="icon-on-solid size-[18px] shrink-0" />
        <span className="truncate">
          {!day || error
            ? t('scheduledDelivery.confirmPick')
            : t(props.mode === 'confirm' ? 'scheduledDelivery.confirm' : 'scheduledDelivery.recall.rescheduleConfirm', {
                date: shortDate(day),
              })}
        </span>
      </Button>
    </div>
  )
}
