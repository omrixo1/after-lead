import { useId } from 'react'
import { governorateLabel, matchDelegation } from '@afterlead/shared'

import { Input } from '@/components/ui/input'
import { useI18n } from '@/lib/i18n'

import { DelegationCombobox } from './DelegationCombobox'
import { GovernorateCombobox } from './GovernorateCombobox'
import { addressIssues, zipInvalid, type AddressField, type AddressValue } from './address-model'

/** Same size as ModalFieldLabel / Client fields in Créer une commande. */
export const addressLabelCls = 'mb-1.5 block text-label text-neutral-900 dark:text-neutral-100'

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
  exactAddress = false,
}: {
  value: AddressValue
  onChange: (next: AddressValue) => void
  requireDelegation: boolean
  /** Field that takes the focus when the editor opens (first missing one). */
  focusField?: AddressField | null
  showErrors?: boolean
  /** Localité, code postal and repère (off where only the zone and street can be fixed). */
  details?: boolean
  /** Confirmation model: the street field is « Adresse exacte (facultatif) ». */
  exactAddress?: boolean
}) {
  const { t, locale } = useI18n()
  const uid = useId()
  const issues = addressIssues(value, { requireDelegation })
  const typedNotInList = value.shippingCity.trim() !== '' && !matchDelegation(value.shippingGov, value.shippingCity)

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="address-fields">
      <div>
        <label htmlFor={`${uid}-gov`} className={addressLabelCls}>
          {t('address.governorate')}
        </label>
        <div data-testid="address-gov">
          <GovernorateCombobox
            id={`${uid}-gov`}
            overlay
            value={value.shippingGov}
            invalid={showErrors && issues.governorate}
            autoFocus={focusField === 'shippingGov'}
            onChange={(nextGov) => {
              // A new gouvernorat always clears the délégation: the old one belongs to the previous zone.
              onChange({
                ...value,
                shippingGov: nextGov,
                shippingCity: nextGov === value.shippingGov ? value.shippingCity : '',
              })
            }}
          />
        </div>
      </div>
      <div>
        <label htmlFor={`${uid}-deleg`} className={addressLabelCls}>
          {t('address.delegation')}
          {requireDelegation ? null : (
            <span className="ms-1 whitespace-nowrap font-normal text-neutral-500 dark:text-neutral-400">
              ({t('address.optional')})
            </span>
          )}
        </label>
        <div data-testid="address-deleg">
          <DelegationCombobox
            id={`${uid}-deleg`}
            overlay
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
          <div>
            <label htmlFor={`${uid}-locality`} className={addressLabelCls}>
              {t('address.locality')}
              <span className="ms-1 whitespace-nowrap font-normal text-neutral-500 dark:text-neutral-400">
                ({t('address.optional')})
              </span>
            </label>
            <Input
              id={`${uid}-locality`}
              data-testid="address-locality"
                            value={value.shippingLocality}
              onChange={(e) => onChange({ ...value, shippingLocality: e.target.value })}
              dir="auto"
            />
          </div>
          <div>
            <label htmlFor={`${uid}-zip`} className={addressLabelCls}>
              {t('address.zip')}
              <span className="ms-1 whitespace-nowrap font-normal text-neutral-500 dark:text-neutral-400">
                ({t('address.optional')})
              </span>
            </label>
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
          </div>
        </>
      ) : null}
      <div className="sm:col-span-2">
        <label htmlFor={`${uid}-street`} className={addressLabelCls}>
          {exactAddress ? t('address.exact') : t('address.street')}
          {exactAddress ? null : (
            <span className="ms-1 whitespace-nowrap font-normal text-neutral-500 dark:text-neutral-400">
              ({t('address.optional')})
            </span>
          )}
        </label>
        <Input
          id={`${uid}-street`}
          data-testid="address-street"
                    value={value.shippingAddress}
          placeholder={exactAddress ? t('address.exactHint') : t('address.streetHint')}
          autoFocus={focusField === 'shippingAddress'}
          onChange={(e) => onChange({ ...value, shippingAddress: e.target.value })}
          dir="auto"
        />
      </div>
      {details ? (
        <div className="sm:col-span-2">
          <label htmlFor={`${uid}-landmark`} className={addressLabelCls}>
            {t('address.landmark')}
            <span className="ms-1 whitespace-nowrap font-normal text-neutral-500 dark:text-neutral-400">
              ({t('address.optional')})
            </span>
          </label>
          <Input
            id={`${uid}-landmark`}
            data-testid="address-landmark"
                        value={value.shippingLandmark}
            placeholder={t('address.landmarkHint')}
            onChange={(e) => onChange({ ...value, shippingLandmark: e.target.value })}
            dir="auto"
          />
        </div>
      ) : null}
    </div>
  )
}
