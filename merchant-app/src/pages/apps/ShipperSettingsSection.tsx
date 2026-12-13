import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import {
  type ShipperAccount,
  type ShipperSendTrigger,
  type ShipperSettings,
} from '@/lib/shipper-api'
import { useStageLabel } from '@/lib/stage-label'
import { ShipperProductLinks } from './ShipperProductLinks'
import { fetchWorkflow, type WorkflowStage } from '@/lib/workflow-api'
import {
  SettingsAdvanced,
  SettingsChoiceCard,
  SettingsField,
  SettingsToggleRow,
  sx,
} from '@/pages/settings/settings-ui'

const TRIGGERS: Array<{
  value: ShipperSendTrigger
  label: 'triggerOnConfirmation' | 'triggerManual' | 'triggerOnStage'
}> = [
  { value: 'ON_CONFIRMATION', label: 'triggerOnConfirmation' },
  { value: 'MANUAL', label: 'triggerManual' },
  { value: 'ON_STAGE', label: 'triggerOnStage' },
]

export function ShipperSettingsSection({
  token,
  account,
  canManage,
  saving,
  onSave,
  preferStock,
  onPreferStockChange,
}: {
  token: string
  account: ShipperAccount
  canManage: boolean
  /** Parent in-flight guard — disables controls while any Shipper PATCH runs. */
  saving?: boolean
  onSave: (patch: Partial<ShipperSettings>) => Promise<void>
  preferStock: boolean
  onPreferStockChange: (checked: boolean) => void
}) {
  const { t } = useI18n()
  const label = useStageLabel()
  const [stages, setStages] = useState<WorkflowStage[]>([])
  const [trigger, setTrigger] = useState<ShipperSendTrigger>(account.sendTrigger ?? 'ON_CONFIRMATION')
  const [storeName, setStoreName] = useState(account.storeName ?? '')
  const [deliveryBusy, setDeliveryBusy] = useState(false)
  const serviceMode = account.serviceMode ?? 'FULFILLMENT'
  const confirmationBy = account.confirmationBy ?? 'AFTER_LEAD'
  const deliveryOnly = serviceMode === 'DELIVERY_ONLY'
  // The 3PL mode stays hidden behind FEATURE_SHIPPER_FULFILLMENT (the backend refuses it when off).
  const SHIPPER_FULFILLMENT_UI = account.fulfillmentAvailable === true
  const locked = !canManage || saving || deliveryBusy

  useEffect(() => {
    setTrigger(account.sendTrigger ?? 'ON_CONFIRMATION')
  }, [account.sendTrigger])

  useEffect(() => {
    void fetchWorkflow(token)
      .then((catalog) =>
        setStages(catalog.stages.filter((stage) => stage.enabled && stage.globalStatus === 'CONFIRMED')),
      )
      .catch(() => setStages([]))
  }, [token])

  async function chooseTrigger(next: ShipperSendTrigger) {
    if (locked) return
    setTrigger(next)
    if (next !== 'ON_STAGE') await onSave({ sendTrigger: next })
    else if (account.sendStageId) await onSave({ sendTrigger: next, sendStageId: account.sendStageId })
  }

  async function activateDeliveryOnly() {
    if (locked || deliveryOnly) return
    setDeliveryBusy(true)
    try {
      // Nothing is required on Shipper: the real products are linked by SKU (table below). A failure is shown by the page.
      await onSave({ serviceMode: 'DELIVERY_ONLY', autoFulfill: false })
    } catch {
      /* shown by the page banner */
    } finally {
      setDeliveryBusy(false)
    }
  }

  return (
    <div className="space-y-4 border-t border-neutral-100 pt-4 dark:border-white/[0.06]">
      <h3 className={sx.label}>{t('shippingUi.app.settingsTitle')}</h3>

      <div className="space-y-2">
        <p className="flex flex-wrap items-center gap-1.5">
          <span className={sx.label}>{t('shippingUi.app.serviceMode')}</span>
        </p>
        {deliveryOnly ? (
          <div
            className="flex w-full items-start gap-3 rounded-xl border border-primary bg-orange-50 p-3.5 dark:border-primary dark:bg-primary/15"
            aria-pressed
          >
            <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-2 border-primary bg-primary text-primary-foreground">
              <Check className="size-2.5" strokeWidth={3} />
            </span>
            <span className="min-w-0">
              <span className="block text-body-md font-medium">{t('shippingUi.app.modeDelivery')}</span>
              <span className="mt-0.5 block text-body-sm text-content-secondary">
                {t('shippingUi.app.modeDeliveryHint')} {t('shippingUi.app.carrierReady')}
              </span>
            </span>
          </div>
        ) : (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-body-md text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
            <p className="font-medium">{t('shippingUi.app.mode3plTitle')}</p>
            <p className="mt-1 text-[12.5px] leading-5">{t('shippingUi.app.mode3plBody')}</p>
            <Button
              type="button"
              size="sm"
              className="mt-3"
              loading={deliveryBusy}
              disabled={locked}
              onClick={() => void activateDeliveryOnly()}
            >
              {t('shippingUi.app.switchToDelivery')}
            </Button>
          </div>
        )}

      </div>

      {deliveryOnly ? <ShipperProductLinks token={token} canManage={canManage} /> : null}

      <div className="space-y-2">
        <p className={sx.label}>{t('shippingUi.app.confirmationBy')}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <SettingsChoiceCard
            selected={confirmationBy === 'AFTER_LEAD'}
            onSelect={() => {
              if (locked || confirmationBy === 'AFTER_LEAD') return
              void onSave({ confirmationBy: 'AFTER_LEAD' })
            }}
            title={t('shippingUi.app.confirmAfterLead')}
            tip={t('shippingUi.app.confirmAfterLeadHint')}
          />
          <SettingsChoiceCard
            selected={confirmationBy === 'PROVIDER'}
            onSelect={() => {
              if (locked || confirmationBy === 'PROVIDER') return
              void onSave({ confirmationBy: 'PROVIDER' })
            }}
            title={t('shippingUi.app.confirmShipper')}
            tip={t('shippingUi.app.confirmShipperHint')}
          />
        </div>
      </div>

      <div>
        {SHIPPER_FULFILLMENT_UI ? (
          <>
        <SettingsField
          label={t('shippingUi.app.sendTrigger')}
          tip={t('shippingUi.app.sendTriggerHint')}
        >
          <select
            className={sx.control}
            value={trigger}
            disabled={locked || deliveryOnly}
            onChange={(e) => void chooseTrigger(e.target.value as ShipperSendTrigger)}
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
            tip={stages.length ? t('shippingUi.app.sendStageHint') : t('shippingUi.app.noConfirmedStage')}
          >
            <select
              className={sx.control}
              value={account.sendTrigger === 'ON_STAGE' ? (account.sendStageId ?? '') : ''}
              disabled={locked || !stages.length}
              onChange={(e) => {
                if (e.target.value) void onSave({ sendTrigger: 'ON_STAGE', sendStageId: e.target.value })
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
          </>
        ) : null}
        <SettingsField label={t('shippingUi.app.storeName')} tip={t('shippingUi.app.storeNameHint')}>
          <input
            className={sx.control}
            value={storeName}
            maxLength={80}
            disabled={locked}
            placeholder={account.defaultStoreName ?? ''}
            onChange={(e) => setStoreName(e.target.value)}
            onBlur={() => {
              if (locked) return
              if (storeName.trim() !== (account.storeName ?? '')) {
                void onSave({ storeName: storeName.trim() || null })
              }
            }}
          />
        </SettingsField>
      </div>

      {SHIPPER_FULFILLMENT_UI ? (
      <SettingsAdvanced>
        <div className="space-y-3">
          <SettingsChoiceCard
            selected={!deliveryOnly}
            onSelect={() => {
              if (locked || serviceMode === 'FULFILLMENT') return
              void onSave({ serviceMode: 'FULFILLMENT' })
            }}
            title={t('shippingUi.app.modeFulfillment')}
            tip={t('shippingUi.app.modeFulfillmentHint')}
          />
          <SettingsToggleRow
            label={t('shippingUi.app.autoFulfill')}
            tip={t('shippingUi.app.autoFulfillHint')}
            checked={deliveryOnly ? false : (account.autoFulfill ?? true)}
            disabled={locked || deliveryOnly}
            onCheckedChange={(checked) => {
              void onSave({ autoFulfill: checked })
            }}
          />
          <SettingsToggleRow
            label={t('shippingUi.app.preferStock')}
            tip={t('shippingUi.app.preferStockHint')}
            checked={preferStock}
            disabled={!canManage || saving}
            onCheckedChange={onPreferStockChange}
          />
        </div>
      </SettingsAdvanced>
      ) : null}
    </div>
  )
}
