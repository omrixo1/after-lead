import { useId, useMemo } from 'react'
import { canonicalGovernorate, governorateLabel, matchDelegation } from '@afterlead/shared'

import { Input } from '@/components/ui/input'
import { useI18n } from '@/lib/i18n'
import { TN_GOVERNORATES } from '@/lib/tn-governorates'
import { cn } from '@/lib/utils'

import { DelegationCombobox } from './DelegationCombobox'
import { addressIssues, zipInvalid, type AddressField, type AddressValue } from './address-model'

const selectCls = cn(
  'h-9 w-full min-w-0 rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900 outline-none transition-colors',
  'focus-visible:border-neutral-400 focus-visible:ring-2 focus-visible:ring-neutral-900/10',
  'aria-invalid:border-red-500 aria-invalid:ring-2 aria-invalid:ring-red-500/20',
  'dark:border-neutral-600 dark:bg-neutral-950 dark:text-neutral-100 dark:focus-visible:border-neutral-500 dark:focus-visible:ring-white/15',
)

export const addressLabelCls = 'text-xs font-medium text-neutral-700 dark:text-neutral-300'

/**
 * The address editor (labelled fields, never placeholder-only): Gouvernorat → Délégation (from the list) → Localité →
 * Code postal → Adresse → Repère. Controlled: the parent owns the value and decides when to save.
 */
export function AddressFields({
  value,
  onChange,
  requireDelegation,
  focusField,
  showErrors = true,
  details = true,
}: {
  value: AddressValue
  onChange: (next: AddressValue) => void
  requireDelegation: boolean
  /** Field that takes the focus when the editor opens (first missing one). */
  focusField?: AddressField | null
  showErrors?: boolean
  /** Localité, code postal and repère (off where only the zone and street can be fixed). */
  details?: boolean
}) {
  const { t, locale } = useI18n()
  const uid = useId()
  const issues = addressIssues(value, { requireDelegation })
  const gov = canonicalGovernorate(value.shippingGov) ?? ''
  const govOptions = useMemo(
    () => [...TN_GOVERNORATES].sort((a, b) => governorateLabel(a, locale).localeCompare(governorateLabel(b, locale), locale)),
    [locale],
  )
  const typedNotInList = value.shippingCity.trim() !== '' && !matchDelegation(value.shippingGov, value.shippingCity)

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="address-fields">
      <label className="grid gap-1" htmlFor={`${uid}-gov`}>
        <span className={addressLabelCls}>{t('address.governorate')}</span>
        <select
          id={`${uid}-gov`}
          data-testid="address-gov"
          className={selectCls}
          value={gov}
          aria-invalid={(showErrors && issues.governorate) || undefined}
          autoFocus={focusField === 'shippingGov'}
          onChange={(e) => {
            const nextGov = e.target.value
            // A délégation of another gouvernorat no longer applies.
            const keep = matchDelegation(nextGov, value.shippingCity)
            onChange({ ...value, shippingGov: nextGov, shippingCity: keep ? keep.name : '' })
          }}
        >
          <option value="">{t('address.choose')}</option>
          {govOptions.map((g) => (
            <option key={g} value={g}>
              {governorateLabel(g, locale)}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-1">
        <label htmlFor={`${uid}-deleg`} className={addressLabelCls}>
          {t('address.delegation')}
          {requireDelegation ? null : (
            <span className="ms-1 font-normal text-neutral-500 dark:text-neutral-400">({t('address.optional')})</span>
          )}
        </label>
        <DelegationCombobox
          id={`${uid}-deleg`}
          governorate={value.shippingGov}
          value={value.shippingCity}
          invalid={showErrors && issues.delegation}
          autoFocus={focusField === 'shippingCity'}
          onChange={(name) => onChange({ ...value, shippingCity: name })}
        />
        {showErrors && issues.wrongGovernorate ? (
          <span className="text-xs text-red-600 dark:text-red-400" data-testid="address-wrong-governorate">
            {t('address.wrongGovernorate', {
              delegation: issues.wrongGovernorate.delegation,
              actual: governorateLabel(issues.wrongGovernorate.actualGovernorate, locale),
              governorate: governorateLabel(issues.wrongGovernorate.governorate, locale),
            })}
          </span>
        ) : showErrors && typedNotInList ? (
          <span className="text-xs text-amber-700 dark:text-amber-400">
            {t('address.notInList', { value: value.shippingCity.trim() })}
          </span>
        ) : null}
      </div>
      {details ? (
        <>
          <label className="grid gap-1" htmlFor={`${uid}-locality`}>
            <span className={addressLabelCls}>
              {t('address.locality')}
              <span className="ms-1 font-normal text-neutral-500 dark:text-neutral-400">({t('address.optional')})</span>
            </span>
            <Input
              id={`${uid}-locality`}
              data-testid="address-locality"
              value={value.shippingLocality}
              onChange={(e) => onChange({ ...value, shippingLocality: e.target.value })}
              dir="auto"
            />
          </label>
          <label className="grid gap-1" htmlFor={`${uid}-zip`}>
            <span className={addressLabelCls}>
              {t('address.zip')}
              <span className="ms-1 font-normal text-neutral-500 dark:text-neutral-400">({t('address.optional')})</span>
            </span>
            <Input
              id={`${uid}-zip`}
              data-testid="address-zip"
              value={value.shippingZip}
              inputMode="numeric"
              maxLength={4}
              dir="ltr"
              aria-invalid={(showErrors && zipInvalid(value.shippingZip)) || undefined}
              onChange={(e) => onChange({ ...value, shippingZip: e.target.value.replace(/\D/g, '').slice(0, 4) })}
            />
            {showErrors && zipInvalid(value.shippingZip) ? (
              <span className="text-xs text-red-600 dark:text-red-400">{t('address.zipInvalid')}</span>
            ) : null}
          </label>
        </>
      ) : null}
      <label className="grid gap-1 sm:col-span-2" htmlFor={`${uid}-street`}>
        <span className={addressLabelCls}>{t('address.street')}</span>
        <Input
          id={`${uid}-street`}
          data-testid="address-street"
          value={value.shippingAddress}
          placeholder={t('address.streetHint')}
          aria-invalid={(showErrors && issues.street) || undefined}
          autoFocus={focusField === 'shippingAddress'}
          onChange={(e) => onChange({ ...value, shippingAddress: e.target.value })}
          dir="auto"
        />
      </label>
      {details ? (
        <label className="grid gap-1 sm:col-span-2" htmlFor={`${uid}-landmark`}>
          <span className={addressLabelCls}>
            {t('address.landmark')}
            <span className="ms-1 font-normal text-neutral-500 dark:text-neutral-400">({t('address.optional')})</span>
          </span>
          <Input
            id={`${uid}-landmark`}
            data-testid="address-landmark"
            value={value.shippingLandmark}
            placeholder={t('address.landmarkHint')}
            onChange={(e) => onChange({ ...value, shippingLandmark: e.target.value })}
            dir="auto"
          />
        </label>
      ) : null}
    </div>
  )
}
