import { useId } from 'react'
import { governorateLabel, matchDelegation } from '@afterlead/shared'

import { Input } from '@/components/ui/input'
import { useI18n } from '@/lib/i18n'

import { DelegationCombobox } from './DelegationCombobox'
import { GovernorateCombobox } from './GovernorateCombobox'
import { addressIssues, zipInvalid, type AddressField, type AddressValue } from './address-model'

/** Same size as ModalFieldLabel / Client fields in Créer une commande. */
export const addressLabelCls = 'mb-1.5 block text-[13px] font-medium text-neutral-900 dark:text-neutral-100'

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
  const typedNotInList = value.shippingCity.trim() !== '' && !matchDelegation(value.shippingGov, value.shippingCity)

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="address-fields">
      <div className="grid gap-1">
        <label htmlFor={`${uid}-gov`} className={addressLabelCls}>
          {t('address.governorate')}
        </label>
        <div data-testid="address-gov">
          <GovernorateCombobox
            id={`${uid}-gov`}
            value={value.shippingGov}
            invalid={showErrors && issues.governorate}
            autoFocus={focusField === 'shippingGov'}
            onChange={(nextGov) => {
              const keep = matchDelegation(nextGov, value.shippingCity)
              onChange({ ...value, shippingGov: nextGov, shippingCity: keep ? keep.name : '' })
            }}
          />
        </div>
      </div>
      <div className="grid gap-1">
        <label htmlFor={`${uid}-deleg`} className={addressLabelCls}>
          {t('address.delegation')}
          {requireDelegation ? null : (
            <span className="ms-1 font-normal text-neutral-500 dark:text-neutral-400">({t('address.optional')})</span>
          )}
        </label>
        <div data-testid="address-deleg">
          <DelegationCombobox
            id={`${uid}-deleg`}
            governorate={value.shippingGov}
            value={value.shippingCity}
            invalid={showErrors && issues.delegation}
            autoFocus={focusField === 'shippingCity'}
            onChange={(name) => onChange({ ...value, shippingCity: name })}
          />
        </div>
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
