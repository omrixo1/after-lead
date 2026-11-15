import { useEffect, useState } from 'react'

import { useI18n } from '@/lib/i18n'
import type { ShipperAccount, ShipperSendTrigger, ShipperSettings } from '@/lib/shipper-api'
import { useStageLabel } from '@/lib/stage-label'
import { fetchWorkflow, type WorkflowStage } from '@/lib/workflow-api'
import {
  SettingsChoiceCard,
  SettingsField,
  SettingsToggleRow,
  sx,
} from '@/pages/settings/settings-ui'

const TRIGGERS: Array<{ value: ShipperSendTrigger; label: 'triggerOnConfirmation' | 'triggerManual' | 'triggerOnStage' }> = [
  { value: 'ON_CONFIRMATION', label: 'triggerOnConfirmation' },
  { value: 'MANUAL', label: 'triggerManual' },
  { value: 'ON_STAGE', label: 'triggerOnStage' },
]

export function ShipperSettingsSection({
  token,
  account,
  canManage,
  onSave,
}: {
  token: string
  account: ShipperAccount
  canManage: boolean
  onSave: (patch: Partial<ShipperSettings>) => void
}) {
  const { t } = useI18n()
  const label = useStageLabel()
  const [stages, setStages] = useState<WorkflowStage[]>([])
  const [trigger, setTrigger] = useState<ShipperSendTrigger>(account.sendTrigger ?? 'ON_CONFIRMATION')
  const [storeName, setStoreName] = useState(account.storeName ?? '')
  const [deliveryProductId, setDeliveryProductId] = useState(account.deliveryProductExternalId ?? '')
  const serviceMode = account.serviceMode ?? 'FULFILLMENT'
  const confirmationBy = account.confirmationBy ?? 'AFTER_LEAD'
  const deliveryOnly = serviceMode === 'DELIVERY_ONLY'

  useEffect(() => {
    setTrigger(account.sendTrigger ?? 'ON_CONFIRMATION')
  }, [account.sendTrigger])

  useEffect(() => {
    setDeliveryProductId(account.deliveryProductExternalId ?? '')
  }, [account.deliveryProductExternalId])

  useEffect(() => {
    void fetchWorkflow(token)
      .then((catalog) =>
        setStages(catalog.stages.filter((stage) => stage.enabled && stage.globalStatus === 'CONFIRMED')),
      )
      .catch(() => setStages([]))
  }, [token])

  function chooseTrigger(next: ShipperSendTrigger) {
    setTrigger(next)
    // ON_STAGE is saved once a stage is picked (the API requires one).
    if (next !== 'ON_STAGE') onSave({ sendTrigger: next })
    else if (account.sendStageId) onSave({ sendTrigger: next, sendStageId: account.sendStageId })
  }

  return (
    <div className="space-y-4 border-t border-neutral-100 pt-4 dark:border-white/[0.06]">
      <h3 className={sx.label}>{t('shippingUi.app.settingsTitle')}</h3>

      <div className="space-y-2">
        <p className={sx.label}>{t('shippingUi.app.serviceMode')}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <SettingsChoiceCard
            selected={serviceMode === 'FULFILLMENT'}
            onSelect={() => {
              if (canManage && serviceMode !== 'FULFILLMENT') onSave({ serviceMode: 'FULFILLMENT' })
            }}
            title={t('shippingUi.app.modeFulfillment')}
            description={t('shippingUi.app.modeFulfillmentHint')}
          />
          <SettingsChoiceCard
            selected={deliveryOnly}
            onSelect={() => {
              if (!canManage || deliveryOnly) return
              const trimmed = deliveryProductId.trim()
              onSave({
                serviceMode: 'DELIVERY_ONLY',
                autoFulfill: false,
                ...(trimmed ? { deliveryProductExternalId: trimmed } : {}),
              })
            }}
            title={t('shippingUi.app.modeDelivery')}
            description={t('shippingUi.app.modeDeliveryHint')}
          />
        </div>
        <SettingsField
          label={t('shippingUi.app.deliveryProductId')}
          help={t('shippingUi.app.deliveryProductIdHint')}
        >
          <input
            className={sx.control}
            value={deliveryProductId}
            maxLength={80}
            disabled={!canManage}
            placeholder={t('shippingUi.app.deliveryProductIdPlaceholder')}
            onChange={(e) => setDeliveryProductId(e.target.value)}
            onBlur={() => {
              const trimmed = deliveryProductId.trim()
              const current = account.deliveryProductExternalId ?? ''
              if (trimmed === current) return
              onSave({
                deliveryProductExternalId: trimmed || null,
                ...(trimmed && !deliveryOnly ? { serviceMode: 'DELIVERY_ONLY', autoFulfill: false } : {}),
              })
            }}
          />
        </SettingsField>
      </div>

      <div className="space-y-2">
        <p className={sx.label}>{t('shippingUi.app.confirmationBy')}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <SettingsChoiceCard
            selected={confirmationBy === 'AFTER_LEAD'}
            onSelect={() => {
              if (canManage && confirmationBy !== 'AFTER_LEAD') onSave({ confirmationBy: 'AFTER_LEAD' })
            }}
            title={t('shippingUi.app.confirmAfterLead')}
            description={t('shippingUi.app.confirmAfterLeadHint')}
          />
          <SettingsChoiceCard
            selected={confirmationBy === 'PROVIDER'}
            onSelect={() => {
              if (canManage && confirmationBy !== 'PROVIDER') onSave({ confirmationBy: 'PROVIDER' })
            }}
            title={t('shippingUi.app.confirmShipper')}
            description={t('shippingUi.app.confirmShipperHint')}
          />
        </div>
      </div>

      <div>
        <SettingsField label={t('shippingUi.app.sendTrigger')} help={t('shippingUi.app.sendTriggerHint')}>
          <select
            className={sx.control}
            value={trigger}
            disabled={!canManage || deliveryOnly}
            onChange={(e) => chooseTrigger(e.target.value as ShipperSendTrigger)}
          >
            {TRIGGERS.map((row) => (
              <option key={row.value} value={row.value}>
                {t(`shippingUi.app.${row.label}`)}
              </option>
            ))}
          </select>
        </SettingsField>
        {trigger === 'ON_STAGE' && !deliveryOnly ? (
          <SettingsField
            label={t('shippingUi.app.sendStage')}
            help={stages.length ? t('shippingUi.app.sendStageHint') : t('shippingUi.app.noConfirmedStage')}
          >
            <select
              className={sx.control}
              value={account.sendTrigger === 'ON_STAGE' ? (account.sendStageId ?? '') : ''}
              disabled={!canManage || !stages.length}
              onChange={(e) => {
                if (e.target.value) onSave({ sendTrigger: 'ON_STAGE', sendStageId: e.target.value })
              }}
            >
              <option value="">{t('shippingUi.app.chooseStage')}</option>
              {stages.map((stage) => (
                <option key={stage.id} value={stage.id}>
                  {label(stage)}
                </option>
              ))}
            </select>
          </SettingsField>
        ) : null}
        <SettingsField label={t('shippingUi.app.storeName')} help={t('shippingUi.app.storeNameHint')}>
          <input
            className={sx.control}
            value={storeName}
            maxLength={80}
            disabled={!canManage}
            placeholder={account.defaultStoreName ?? ''}
            onChange={(e) => setStoreName(e.target.value)}
            onBlur={() => {
              if (storeName.trim() !== (account.storeName ?? '')) onSave({ storeName: storeName.trim() || null })
            }}
          />
        </SettingsField>
      </div>

      <SettingsToggleRow
        label={t('shippingUi.app.autoFulfill')}
        help={t('shippingUi.app.autoFulfillHint')}
        checked={deliveryOnly ? false : (account.autoFulfill ?? true)}
        disabled={!canManage || deliveryOnly}
        onCheckedChange={(checked) => onSave({ autoFulfill: checked })}
      />
    </div>
  )
}
