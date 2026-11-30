import { useEffect, useState } from 'react'
import { ExternalLink, RefreshCw } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import {
  syncShipperDeliveryProduct,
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

const SHIPPER_DASHBOARD_URL = 'https://dashboard.shipper.network'

function deliveryMessageCode(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null
  const body = err.body
  if (!body || typeof body !== 'object') return null
  const code = (body as { messageCode?: unknown }).messageCode
  return typeof code === 'string' ? code : null
}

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
  const [deliveryProductId, setDeliveryProductId] = useState(account.deliveryProductExternalId ?? '')
  const [deliveryError, setDeliveryError] = useState<string | null>(null)
  const [deliveryErrorCode, setDeliveryErrorCode] = useState<string | null>(null)
  const [deliveryBusy, setDeliveryBusy] = useState(false)
  const serviceMode = account.serviceMode ?? 'FULFILLMENT'
  const confirmationBy = account.confirmationBy ?? 'AFTER_LEAD'
  const deliveryOnly = serviceMode === 'DELIVERY_ONLY'
  // The 3PL mode stays hidden behind FEATURE_SHIPPER_FULFILLMENT (the backend refuses it when off).
  const SHIPPER_FULFILLMENT_UI = account.fulfillmentAvailable === true
  const genericParcel = account.genericParcel === true
  // « Colis After Lead » only matters for the generic parcel; real products are linked in the table below.
  const productMissing = deliveryOnly && genericParcel && !account.deliveryProductExternalId
  const locked = !canManage || saving || deliveryBusy
  const needManualUuid = Boolean(deliveryError) || productMissing

  useEffect(() => {
    setTrigger(account.sendTrigger ?? 'ON_CONFIRMATION')
  }, [account.sendTrigger])

  useEffect(() => {
    setDeliveryProductId(account.deliveryProductExternalId ?? '')
    if (account.deliveryProductExternalId) {
      setDeliveryError(null)
      setDeliveryErrorCode(null)
    }
  }, [account.deliveryProductExternalId])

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

  async function activateDeliveryOnly(opts?: { productId?: string }) {
    if (locked || deliveryOnly) return
    setDeliveryBusy(true)
    setDeliveryError(null)
    setDeliveryErrorCode(null)
    try {
      const trimmed = (opts?.productId ?? deliveryProductId).trim()
      await onSave({
        serviceMode: 'DELIVERY_ONLY',
        autoFulfill: false,
        ...(trimmed ? { deliveryProductExternalId: trimmed } : {}),
      })
    } catch (err) {
      setDeliveryError(err instanceof Error ? err.message : t('common.error'))
      setDeliveryErrorCode(deliveryMessageCode(err))
    } finally {
      setDeliveryBusy(false)
    }
  }

  async function retryDeliveryProduct() {
    if (locked) return
    setDeliveryBusy(true)
    setDeliveryError(null)
    setDeliveryErrorCode(null)
    try {
      const trimmed = deliveryProductId.trim()
      if (trimmed) {
        await onSave({
          serviceMode: 'DELIVERY_ONLY',
          autoFulfill: false,
          deliveryProductExternalId: trimmed,
        })
        return
      }
      const synced = await syncShipperDeliveryProduct(token)
      setDeliveryProductId(synced.deliveryProductExternalId)
      await onSave({
        serviceMode: 'DELIVERY_ONLY',
        autoFulfill: false,
        deliveryProductExternalId: synced.deliveryProductExternalId,
      })
    } catch (err) {
      setDeliveryError(err instanceof Error ? err.message : t('common.error'))
      setDeliveryErrorCode(deliveryMessageCode(err))
    } finally {
      setDeliveryBusy(false)
    }
  }

  async function toggleGenericParcel(next: boolean) {
    if (locked) return
    setDeliveryBusy(true)
    setDeliveryError(null)
    setDeliveryErrorCode(null)
    try {
      await onSave({ genericParcel: next })
    } catch (err) {
      setDeliveryError(err instanceof Error ? err.message : t('common.error'))
      setDeliveryErrorCode(deliveryMessageCode(err))
    } finally {
      setDeliveryBusy(false)
    }
  }

  async function saveManualUuid() {
    if (locked) return
    const trimmed = deliveryProductId.trim()
    const current = account.deliveryProductExternalId ?? ''
    if (trimmed === current) return
    setDeliveryBusy(true)
    setDeliveryError(null)
    setDeliveryErrorCode(null)
    try {
      await onSave({
        deliveryProductExternalId: trimmed || null,
        ...(trimmed && !deliveryOnly ? { serviceMode: 'DELIVERY_ONLY', autoFulfill: false } : {}),
      })
    } catch (err) {
      setDeliveryError(err instanceof Error ? err.message : t('common.error'))
      setDeliveryErrorCode(deliveryMessageCode(err))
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
          <SettingsChoiceCard
            selected
            onSelect={() => undefined}
            title={t('shippingUi.app.modeDelivery')}
            tip={`${t('shippingUi.app.modeDeliveryHint')} ${t('shippingUi.app.carrierReady')}`}
          />
        ) : (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[13px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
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

        {deliveryError || productMissing ? (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-[13px] text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
            <p className="font-medium">{t('shippingUi.app.deliveryProductMissingTitle')}</p>
            {productMissing || deliveryErrorCode === 'apps.shipperDeliveryProductMissing' ? (
              <ol className="mt-2 list-decimal space-y-1 ps-4 text-[12.5px] leading-5">
                <li>{t('shippingUi.app.deliveryProductStep1')}</li>
                <li>{t('shippingUi.app.deliveryProductStep2')}</li>
                <li>{t('shippingUi.app.deliveryProductStep3')}</li>
              </ol>
            ) : (
              <p className="mt-1 text-[12.5px] leading-5">{deliveryError}</p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={deliveryBusy}
                disabled={locked}
                onClick={() => void retryDeliveryProduct()}
              >
                <RefreshCw className="size-3.5" />
                {t('shippingUi.app.deliveryProductRetry')}
              </Button>
              <a
                href={SHIPPER_DASHBOARD_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-200 bg-surface-2 px-3 text-[12.5px] font-medium text-neutral-800 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-100 dark:hover:bg-neutral-800"
              >
                <ExternalLink className="size-3.5" />
                {t('shippingUi.app.openShipperDashboard')}
              </a>
            </div>
          </div>
        ) : null}

        {(deliveryOnly || Boolean(deliveryError)) && needManualUuid ? (
          <SettingsField
            label={t('shippingUi.app.deliveryProductId')}
            tip={t('shippingUi.app.deliveryProductIdHint')}
          >
            <input
              className={sx.control}
              value={deliveryProductId}
              maxLength={80}
              disabled={locked}
              placeholder={t('shippingUi.app.deliveryProductIdPlaceholder')}
              onChange={(e) => setDeliveryProductId(e.target.value)}
              onBlur={() => {
                void saveManualUuid()
              }}
            />
          </SettingsField>
        ) : null}

        {deliveryOnly && genericParcel && account.deliveryProductExternalId && !deliveryError ? (
          <p className="text-[12px] text-neutral-500">
            {t('shippingUi.app.deliveryProductLinked', { id: account.deliveryProductExternalId })}
          </p>
        ) : null}
      </div>

      {deliveryOnly && !genericParcel ? <ShipperProductLinks token={token} canManage={canManage} /> : null}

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

      {deliveryOnly ? (
        <SettingsAdvanced>
          <SettingsToggleRow
            label={t('shipperProducts.genericParcel')}
            tip={t('shipperProducts.genericParcelHint')}
            checked={genericParcel}
            disabled={locked}
            onCheckedChange={(checked) => void toggleGenericParcel(checked)}
          />
        </SettingsAdvanced>
      ) : null}

      {SHIPPER_FULFILLMENT_UI ? (
      <SettingsAdvanced>
        <div className="space-y-3">
          <SettingsChoiceCard
            selected={!deliveryOnly}
            onSelect={() => {
              if (locked || serviceMode === 'FULFILLMENT') return
              setDeliveryError(null)
              setDeliveryErrorCode(null)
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
