import { useEffect, useState, type KeyboardEvent } from 'react'
import { AlertTriangle, MapPin, Pencil } from 'lucide-react'
import { delegationLabel, governorateLabel } from '@afterlead/shared'

import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

import { AddressFields } from './AddressFields'
import {
  addressIssues,
  addressPatch,
  addressStreetLine,
  blankAddressPart,
  zipInvalid,
  zoneEditInvalid,
  type AddressValue,
} from './address-model'

/** « Saisi par le client »: only the filled parts (no trailing « - » or « , »), never cut. */
export function customerRawText(raw: string | null | undefined): string | undefined {
  return (
    (raw ?? '')
      .split(/[,·;]/)
      .map((x) => x.trim())
      .filter((x) => x && !/^[-–—.]+$/.test(x))
      .join(', ') || undefined
  )
}

/**
 * Delivery address, the same everywhere: a labelled 2-line block (« Rue / adresse · Repère » then « Localité, Délégation,
 * Gouvernorat · Code postal ») with one « Modifier » button that opens every field in place. A missing required part
 * turns the card orange. The order drawer keeps the editor closed and shows « Compléter » on the warning row.
 * The address as the customer typed it sits underneath.
 * The confirmation screen and the order drawer Livraison card use `ConfirmationAddressCard` (place search, linked fields, auto-save).
 */
export function AddressCard({
  value,
  onSave,
  requireDelegation = true,
  readOnly = false,
  autoOpenMissing = true,
  customerRaw,
  className,
  hideChrome = false,
  hideInlineEditButton = false,
  requestOpenEdit,
}: {
  value: AddressValue
  /** Receives only the changed fields. Throw to keep the editor open. */
  onSave?: (patch: Partial<AddressValue>) => Promise<unknown> | void
  requireDelegation?: boolean
  readOnly?: boolean
  /** Hide title row (e.g. Livraison card already has MapPin in its title). */
  hideChrome?: boolean
  /** Parent supplies its own edit control (e.g. drawer Livraison header). */
  hideInlineEditButton?: boolean
  /** Increment to open the in-place editor from outside. */
  requestOpenEdit?: number
  autoOpenMissing?: boolean
  /** Address exactly as typed in the store (« Saisi par le client »), to compare. */
  customerRaw?: string | null
  className?: string
}) {
  const { t, locale } = useI18n()
  const issues = addressIssues(value, { requireDelegation })
  const canEdit = !readOnly && Boolean(onSave)
  const [editing, setEditing] = useState(() => canEdit && autoOpenMissing && issues.incomplete)
  // Opened by itself: the first missing zone field takes the keyboard (gouvernorat, then délégation); a missing street does not.
  const [autoOpened, setAutoOpened] = useState(editing)
  const [draft, setDraft] = useState<AddressValue>(value)
  const [saving, setSaving] = useState(false)
  const [reopenKey, setReopenKey] = useState(0)

  useEffect(() => {
    if (!editing) setDraft(value)
  }, [value, editing])

  useEffect(() => {
    if (requestOpenEdit == null || requestOpenEdit < 1 || !canEdit) return
    setDraft(value)
    setAutoOpened(false)
    setEditing(true)
  }, [requestOpenEdit, canEdit, value])

  const open = () => {
    setDraft(value)
    setAutoOpened(false)
    setEditing(true)
  }
  const cancel = () => {
    setDraft(value)
    setEditing(false)
  }
  const blocked = zoneEditInvalid(value, draft) || zipInvalid(draft.shippingZip)
  async function save() {
    if (blocked) return
    const patch = addressPatch(value, draft)
    if (Object.keys(patch).length === 0) {
      setEditing(false)
      return
    }
    setSaving(true)
    try {
      await onSave?.(patch)
      const after = addressIssues({ ...value, ...patch }, { requireDelegation })
      if (autoOpenMissing && requireDelegation && (after.governorate || after.delegation)) {
        // The zone is still incomplete: stay on the missing field instead of leaving the agent on an orange card.
        setDraft({ ...value, ...patch })
        setAutoOpened(true)
        setReopenKey((k) => k + 1)
      } else {
        setEditing(false)
      }
    } catch {
      // The caller shows the error; the editor stays open with the draft.
    } finally {
      setSaving(false)
    }
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      e.stopPropagation()
      void save()
      return
    }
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
  const zoneOnly = [
    value.shippingLocality,
    delegationLabel(value.shippingGov, value.shippingCity, locale),
    governorateLabel(value.shippingGov, locale),
  ]
    .map((x) => x?.trim())
    .filter((x) => x && x !== '-')
    .join(', ')
  const zone = zoneOnly && value.shippingZip.trim() ? `${zoneOnly} · ${value.shippingZip.trim()}` : zoneOnly
  const street = addressStreetLine(value)
  const raw = customerRawText(customerRaw)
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
      {(!hideChrome || missingText || (canEdit && !editing && !hideInlineEditButton)) ? (
        <div className="flex min-h-7 items-center gap-2">
          {hideChrome ? null : (
            <>
              <MapPin className="size-3.5 shrink-0 text-neutral-500 dark:text-neutral-400" aria-hidden />
              <h3 className="text-xs font-medium uppercase tracking-[0.04em] text-neutral-600 dark:text-neutral-300">
                {t('address.title')}
              </h3>
            </>
          )}
          {missingText ? (
            <span
              data-testid="address-missing"
              className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400"
            >
              <AlertTriangle className="size-3.5" aria-hidden />
              {missingText}
            </span>
          ) : null}
          {canEdit && !editing && missingText ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="ms-auto h-7 px-2 text-xs"
              data-testid="address-complete"
              onClick={open}
            >
              {t('address.completeAction')}
            </Button>
          ) : canEdit && !editing && !hideInlineEditButton ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ms-auto h-7 gap-1 px-2 text-xs"
              onClick={open}
            >
              <Pencil className="size-3.5" aria-hidden />
              {t('address.edit')}
            </Button>
          ) : null}
        </div>
      ) : null}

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
            key={reopenKey}
            value={draft}
            onChange={setDraft}
            requireDelegation={requireDelegation}
            focusField={
              autoOpened
                ? draftIssues.governorate
                  ? 'shippingGov'
                  : draftIssues.delegation
                    ? 'shippingCity'
                    : null
                : (draftIssues.first ?? 'shippingAddress')
            }
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={cancel} disabled={saving}>
              {t('address.cancel')}
            </Button>
            <Button type="submit" loading={saving} disabled={saving || blocked}>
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
              street
            )}
          </p>
          <p data-testid="address-line2" className="text-neutral-600 dark:text-neutral-300">
            {zone || <span className="italic text-amber-700 dark:text-amber-400">{t('address.missing.governorate')}</span>}
          </p>
        </div>
      )}
      {raw ? (
        <p data-testid="address-raw" className="mt-1.5 break-words text-xs text-neutral-500 dark:text-neutral-400" dir="auto">
          {t('address.customerRaw', { value: raw })}
        </p>
      ) : null}
    </section>
  )
}
