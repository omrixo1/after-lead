import { useId } from 'react'

import { Input } from '@/components/ui/input'
import { ModalFieldHelp, ModalFieldLabel } from '@/components/ui/dialog'
import { TN_GOVERNORATES } from '@/lib/tn-governorates'
import { useI18n } from '@/lib/i18n'
import {
  formatSenderPreview,
  senderAddressIssues,
  type SenderAddressDraft,
} from '@/lib/sender-address'

const LABEL = 'text-label-sm mb-1.5 block text-content'

export function SenderAddressFields({
  value,
  onChange,
  showErrors = false,
  showIdentity = true,
  showPreview = true,
}: {
  value: SenderAddressDraft
  onChange: (next: SenderAddressDraft) => void
  showErrors?: boolean
  /** Nom expéditeur + code postal (dialog). Warehouse edit keeps warehouse name separate. */
  showIdentity?: boolean
  showPreview?: boolean
}) {
  const { t } = useI18n()
  const govListId = useId()
  const issues = senderAddressIssues(value)
  const set = (patch: Partial<SenderAddressDraft>) => onChange({ ...value, ...patch })

  const fields = (
    <div className="grid gap-3 sm:grid-cols-2">
      {showIdentity ? (
        <>
          <div>
            <ModalFieldLabel htmlFor="sender-name" className={LABEL}>
              {t('sender.name')}
            </ModalFieldLabel>
            <Input
              id="sender-name"
              data-testid="sender-name"
              value={value.name}
              onChange={(e) => set({ name: e.target.value })}
            />
          </div>
          <div>
            <ModalFieldLabel htmlFor="sender-phone" className={LABEL}>
              {t('sender.phone')}
            </ModalFieldLabel>
            <Input
              id="sender-phone"
              data-testid="sender-phone"
              value={value.phone}
              onChange={(e) => set({ phone: e.target.value })}
              dir="ltr"
            />
          </div>
        </>
      ) : (
        <div className="sm:col-span-2">
          <ModalFieldLabel htmlFor="sender-phone" className={LABEL}>
            {t('sender.phone')}
          </ModalFieldLabel>
          <Input
            id="sender-phone"
            data-testid="sender-phone"
            value={value.phone}
            onChange={(e) => set({ phone: e.target.value })}
            dir="ltr"
          />
        </div>
      )}

      <div className="sm:col-span-2">
        <ModalFieldLabel htmlFor="sender-address" className={LABEL}>
          {t('sender.address')}
        </ModalFieldLabel>
        <Input
          id="sender-address"
          data-testid="sender-address"
          value={value.address}
          onChange={(e) => set({ address: e.target.value })}
          placeholder={t('sender.addressHint')}
          aria-invalid={showErrors && issues.address}
        />
        {showErrors && issues.address ? (
          <ModalFieldHelp error>{t('sender.requiredAddress')}</ModalFieldHelp>
        ) : null}
      </div>

      <div>
        <ModalFieldLabel htmlFor="sender-city" className={LABEL}>
          {t('sender.city')}
        </ModalFieldLabel>
        <Input
          id="sender-city"
          data-testid="sender-city"
          value={value.city}
          onChange={(e) => set({ city: e.target.value })}
          aria-invalid={showErrors && issues.city}
        />
        {showErrors && issues.city ? <ModalFieldHelp error>{t('sender.requiredCity')}</ModalFieldHelp> : null}
      </div>

      <div>
        <ModalFieldLabel htmlFor="sender-governorate" className={LABEL}>
          {t('sender.governorate')}
        </ModalFieldLabel>
        <Input
          id="sender-governorate"
          data-testid="sender-governorate"
          list={govListId}
          value={value.governorate}
          onChange={(e) => set({ governorate: e.target.value })}
          aria-invalid={showErrors && issues.governorate}
        />
        <datalist id={govListId}>
          {TN_GOVERNORATES.map((gov) => (
            <option key={gov} value={gov} />
          ))}
        </datalist>
        {showErrors && issues.governorate ? (
          <ModalFieldHelp error>{t('sender.requiredGovernorate')}</ModalFieldHelp>
        ) : null}
      </div>

      {showIdentity ? (
        <div>
          <ModalFieldLabel htmlFor="sender-postal" className={LABEL} optional optionalLabel={t('sender.optional')}>
            {t('sender.postalCode')}
          </ModalFieldLabel>
          <Input
            id="sender-postal"
            data-testid="sender-postal"
            className="w-[120px]"
            value={value.postalCode}
            onChange={(e) => set({ postalCode: e.target.value })}
            dir="ltr"
          />
        </div>
      ) : null}
    </div>
  )

  if (!showPreview) return fields

  const preview = formatSenderPreview(value)

  return (
    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(160px,200px)]">
      {fields}
      <aside className="rounded-[10px] border border-neutral-200 bg-neutral-50 px-3 py-2.5 dark:border-neutral-700 dark:bg-neutral-900/50">
        <div className="text-label-sm text-content-secondary">{t('sender.preview')}</div>
        <p className="mt-1.5 text-body-md text-content" data-testid="sender-preview">
          {preview || t('sender.previewEmpty')}
        </p>
      </aside>
    </div>
  )
}
