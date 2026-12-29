import { useEffect, useRef, useState } from 'react'
import {
  DEFAULT_COURIER_NOTE_CHIPS,
  INTIGO_COURIER_NOTE_MAX,
  courierNoteHasChip,
  toggleCourierNoteChip,
} from '@afterlead/shared'
import { Check, Lock, Printer } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { useShippingSettingsQuery } from '@/lib/config-queries'
import { useI18n } from '@/lib/i18n'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'

type NoteKind = 'courier' | 'internal'

function NoteField({
  kind,
  label,
  chipLabel,
  value,
  placeholder,
  disabled,
  maxLength,
  chips,
  saved,
  onChange,
  onCommit,
}: {
  kind: NoteKind
  label: string
  chipLabel: string
  value: string
  placeholder: string
  disabled?: boolean
  maxLength?: number
  chips?: string[]
  saved: boolean
  onChange: (next: string) => void
  onCommit: (next: string) => void
}) {
  const { t } = useI18n()
  const [focused, setFocused] = useState(false)
  const expanded = focused || Boolean(value.trim())
  const over = maxLength != null && value.length > maxLength

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex min-h-6 items-center gap-1.5">
        <span className="text-body-sm text-content-secondary">{label}</span>
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-body-xs',
            kind === 'courier' ? 'bg-fill text-content-secondary' : 'bg-fill text-content-secondary',
          )}
        >
          {kind === 'courier' ? <Printer className="size-3" aria-hidden /> : <Lock className="size-3" aria-hidden />}
          {chipLabel}
        </span>
        <span
          className={cn(
            'ms-auto inline-flex items-center gap-0.5 text-body-xs font-medium text-success-strong transition-opacity duration-300',
            saved ? 'opacity-100' : 'pointer-events-none opacity-0',
          )}
          aria-live="polite"
        >
          <Check className="size-3.5" aria-hidden />
          {t('orderDrawer.saved')}
        </span>
      </div>
      <textarea
        value={value}
        disabled={disabled}
        rows={expanded ? 3 : 1}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false)
          onCommit(value)
        }}
        className={cn(
          'w-full resize-none rounded-[10px] border bg-white px-[12px] py-2 text-field outline-none transition-[min-height] duration-150 ease-out focus:border-surface-border-strong disabled:opacity-50 dark:bg-[#1c1c1c]',
          expanded ? 'min-h-[72px]' : 'min-h-[36px]',
          over
            ? 'border-destructive text-destructive focus:border-destructive'
            : 'border-surface-border dark:border-white/10',
        )}
      />
      {maxLength != null ? (
        <span className={cn('text-body-xs', over ? 'text-destructive' : 'text-content-secondary')}>
          {t('orderDrawer.noteCounter', { count: value.length, max: maxLength })}
        </span>
      ) : (
        <span className="text-body-xs text-transparent" aria-hidden>
          {t('orderDrawer.noteCounter', { count: 0, max: INTIGO_COURIER_NOTE_MAX })}
        </span>
      )}
      {kind === 'courier' && chips && chips.length > 0 && !disabled ? (
        <div className="flex flex-wrap gap-1">
          {chips.map((chip) => {
            const on = courierNoteHasChip(value, chip)
            return (
              <button
                key={chip}
                type="button"
                className={cn(
                  'rounded-full border px-2 py-0.5 text-body-xs',
                  on
                    ? 'border-surface-border-strong bg-fill text-content'
                    : 'border-surface-border text-content-secondary hover:text-content',
                )}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const next = toggleCourierNoteChip(value, chip)
                  onChange(next)
                  onCommit(next)
                }}
              >
                {chip}
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

export function OrderNotesPair({
  deliveryNote,
  internalNote,
  disabled,
  courierNotSent,
  onDeliveryChange,
  onInternalChange,
  onDeliveryCommit,
  onInternalCommit,
}: {
  deliveryNote: string
  internalNote: string
  disabled?: boolean
  courierNotSent?: boolean
  onDeliveryChange: (next: string) => void
  onInternalChange: (next: string) => void
  onDeliveryCommit: (next: string) => Promise<void> | void
  onInternalCommit: (next: string) => Promise<void> | void
}) {
  const { t } = useI18n()
  const { token } = useAuth()
  const queryScope = useQueryScope()
  const shippingQ = useShippingSettingsQuery(token, queryScope)
  const chips = shippingQ.data?.courierNoteChips ?? [...DEFAULT_COURIER_NOTE_CHIPS]
  const [saved, setSaved] = useState<NoteKind | null>(null)
  const lastCourier = useRef(deliveryNote)
  const lastInternal = useRef(internalNote)
  const hideTimer = useRef<number | null>(null)

  useEffect(() => {
    lastCourier.current = deliveryNote
  }, [deliveryNote])
  useEffect(() => {
    lastInternal.current = internalNote
  }, [internalNote])

  useEffect(() => {
    return () => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current)
    }
  }, [])

  async function commit(kind: NoteKind, next: string) {
    if (disabled) return
    const trimmed = next.trim()
    if (kind === 'courier') {
      if (trimmed === lastCourier.current.trim()) return
      if (trimmed.length > INTIGO_COURIER_NOTE_MAX) return
      try {
        await onDeliveryCommit(trimmed)
        lastCourier.current = trimmed
        flash('courier')
      } catch {
        onDeliveryChange(lastCourier.current)
      }
      return
    }
    if (trimmed === lastInternal.current.trim()) return
    try {
      await onInternalCommit(trimmed)
      lastInternal.current = trimmed
      flash('internal')
    } catch {
      onInternalChange(lastInternal.current)
    }
  }

  function flash(kind: NoteKind) {
    setSaved(kind)
    if (hideTimer.current) window.clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => setSaved(null), 1600)
  }

  return (
    <div className="space-y-2" data-testid="order-notes-pair">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <NoteField
          kind="courier"
          label={t('orderDrawer.courierNote')}
          chipLabel={t('orderDrawer.printedOnBordereau')}
          value={deliveryNote}
          placeholder={t('orderDrawer.courierNotePh')}
          disabled={disabled}
          maxLength={INTIGO_COURIER_NOTE_MAX}
          chips={chips}
          saved={saved === 'courier'}
          onChange={onDeliveryChange}
          onCommit={(next) => void commit('courier', next)}
        />
        <NoteField
          kind="internal"
          label={t('orderDrawer.internalNote')}
          chipLabel={t('confirmationQueue.delivery.neverPrinted')}
          value={internalNote}
          placeholder={t('orderDrawer.internalNotePh')}
          disabled={disabled}
          saved={saved === 'internal'}
          onChange={onInternalChange}
          onCommit={(next) => void commit('internal', next)}
        />
      </div>
      {courierNotSent ? (
        <p role="status" className="text-body-xs text-content-secondary">
          {t('orderDrawer.courierNoteNotSent')}
        </p>
      ) : null}
    </div>
  )
}
