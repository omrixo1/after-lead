import { useState, type KeyboardEvent } from 'react'
import { AlertTriangle, MapPin, Pencil } from 'lucide-react'
import { delegationLabel, governorateLabel } from '@afterlead/shared'

import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

import { AddressFields } from './AddressFields'
import { addressIssues, addressPatch, blankAddressPart, zoneEditInvalid, type AddressValue } from './address-model'

/**
 * Delivery address, the same everywhere: a labelled 2-line block (« Rue / adresse » then « Délégation, Gouvernorat »)
 * with one « Modifier » button that opens every field in place. A missing required part turns the card orange and opens
 * the editor on that field.
 */
export function AddressCard({
  value,
  onSave,
  requireDelegation = true,
  readOnly = false,
  autoOpenMissing = true,
  className,
}: {
  value: AddressValue
  /** Receives only the changed fields. Throw to keep the editor open. */
  onSave?: (patch: Partial<AddressValue>) => Promise<unknown> | void
  requireDelegation?: boolean
  readOnly?: boolean
  autoOpenMissing?: boolean
  className?: string
}) {
  const { t, locale } = useI18n()
  const issues = addressIssues(value, { requireDelegation })
  const canEdit = !readOnly && Boolean(onSave)
  const [editing, setEditing] = useState(() => canEdit && autoOpenMissing && issues.incomplete)
  // Opened by itself: only a délégation the carrier requires takes the keyboard (pages have shortcuts).
  const [autoOpened, setAutoOpened] = useState(editing)
  const [draft, setDraft] = useState<AddressValue>(value)
  const [saving, setSaving] = useState(false)

  const open = () => {
    setDraft(value)
    setAutoOpened(false)
    setEditing(true)
  }
  const cancel = () => {
    setDraft(value)
    setEditing(false)
  }
  async function save() {
    if (zoneEditInvalid(value, draft)) return
    const patch = addressPatch(value, draft)
    if (Object.keys(patch).length === 0) {
      setEditing(false)
      return
    }
    setSaving(true)
    try {
      await onSave?.(patch)
      setEditing(false)
    } catch {
      // The caller shows the error; the editor stays open with the draft.
    } finally {
      setSaving(false)
    }
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      cancel()
    }
  }

  const missingText = issues.governorate
    ? t('address.missing.governorate')
    : issues.wrongGovernorate
      ? t('address.wrongGovernorate', {
          delegation: issues.wrongGovernorate.delegation,
          actual: governorateLabel(issues.wrongGovernorate.actualGovernorate, locale),
          governorate: governorateLabel(issues.wrongGovernorate.governorate, locale),
        })
      : issues.delegation
      ? t('address.missing.delegation')
      : issues.street
        ? t('address.missing.street')
        : null
  const zone = [
    delegationLabel(value.shippingGov, value.shippingCity, locale),
    governorateLabel(value.shippingGov, locale),
  ]
    .map((x) => x?.trim())
    .filter((x) => x && x !== '-')
    .join(', ')
  const draftIssues = addressIssues(draft, { requireDelegation })

  return (
    <section
      data-testid="address-card"
      data-incomplete={issues.incomplete || undefined}
      className={cn(
        'rounded-xl border px-3.5 py-3 transition-colors',
        issues.incomplete
          ? 'border-amber-400 bg-amber-50/70 dark:border-amber-500/60 dark:bg-amber-950/25'
          : 'border-neutral-200 bg-surface-2 dark:border-white/10',
        className,
      )}
    >
      <div className="flex min-h-7 items-center gap-2">
        <MapPin className="size-3.5 shrink-0 text-neutral-500 dark:text-neutral-400" aria-hidden />
        <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-neutral-600 dark:text-neutral-300">
          {t('address.title')}
        </h3>
        {missingText ? (
          <span
            data-testid="address-missing"
            className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400"
          >
            <AlertTriangle className="size-3.5" aria-hidden />
            {missingText}
          </span>
        ) : null}
        {canEdit && !editing ? (
          <Button type="button" variant="ghost" size="sm" className="ms-auto h-7 gap-1 px-2 text-xs" onClick={open}>
            <Pencil className="size-3.5" aria-hidden />
            {t('address.edit')}
          </Button>
        ) : null}
      </div>

      {editing ? (
        <form
          className="mt-2 space-y-3"
          onKeyDown={onKeyDown}
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <AddressFields
            value={draft}
            onChange={setDraft}
            requireDelegation={requireDelegation}
            focusField={
              autoOpened ? (issues.delegation ? 'shippingCity' : null) : (draftIssues.first ?? 'shippingAddress')
            }
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={cancel} disabled={saving}>
              {t('address.cancel')}
            </Button>
            <Button type="submit" loading={saving} disabled={saving || zoneEditInvalid(value, draft)}>
              {t('address.save')}
            </Button>
          </div>
        </form>
      ) : (
        <div className="mt-1 space-y-0.5 text-sm leading-5" dir="auto">
          <p data-testid="address-line1" className="break-words text-neutral-900 dark:text-neutral-100">
            {blankAddressPart(value.shippingAddress) ? (
              <span className="italic text-amber-700 dark:text-amber-400">{t('address.missing.street')}</span>
            ) : (
              value.shippingAddress
            )}
          </p>
          <p data-testid="address-line2" className="text-neutral-600 dark:text-neutral-300">
            {zone || <span className="italic text-amber-700 dark:text-amber-400">{t('address.missing.governorate')}</span>}
          </p>
        </div>
      )}
    </section>
  )
}
