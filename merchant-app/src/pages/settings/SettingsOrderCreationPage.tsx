import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { useStageLabel } from '@/lib/stage-label'
import { fetchInventorySettings, patchInventorySettings } from '@/lib/inventory-api'
import { fetchWorkflow, type WorkflowStage } from '@/lib/workflow-api'
import { fetchOfferDefaults, saveOfferDefaults } from '@/lib/offers-api'
import { invalidateVariantOffers } from '@/lib/use-variant-offers'
import { useQueryClient } from '@tanstack/react-query'
import { cn } from '@/lib/utils'
import {
  SettingsField,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
  SettingsToggleRow,
  sx,
  useSettingsToast,
} from '@/pages/settings/settings-ui'

/**
 * « Création de commande » : défauts appliqués aux commandes créées à la main
 * (étape de départ et frais de livraison). Surchargeables à chaque création.
 */
/** Sizes whose default discount the merchant can edit (×2 −20 %, ×3 −30 % until changed). */
const OFFER_DEFAULT_SIZES = [2, 3, 4, 5] as const

export function SettingsOrderCreationPage() {
  const qc = useQueryClient()
  const { token, user } = useAuth()
  const { t } = useI18n()
  const stageLabel = useStageLabel()
  const canManage = canManageApps(user)
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()

  const [stages, setStages] = useState<WorkflowStage[]>([])
  const [stageId, setStageId] = useState('')
  const [savedStageId, setSavedStageId] = useState('')
  const [fee, setFee] = useState('0')
  const [savedFee, setSavedFee] = useState('0')
  const [addFree, setAddFree] = useState(false)
  const [savedAddFree, setSavedAddFree] = useState(false)
  const [blockNoStock, setBlockNoStock] = useState(false)
  const [savedBlockNoStock, setSavedBlockNoStock] = useState(false)
  const [offerPct, setOfferPct] = useState<Record<number, string>>({})
  const [savedOfferPct, setSavedOfferPct] = useState<Record<number, string>>({})
  const [savingOffers, setSavingOffers] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    setLoading(true)
    Promise.all([fetchWorkflow(token), fetchInventorySettings(token), fetchOfferDefaults(token).catch(() => ({ items: [] }))])
      .then(([workflow, settings, defaults]) => {
        if (cancelled) return
        const pct: Record<number, string> = {}
        for (const d of defaults.items) pct[d.units] = String(d.discountPct)
        setOfferPct(pct)
        setSavedOfferPct(pct)
        setStages(workflow.stages)
        const sid = settings.manualOrderStageId ?? ''
        setStageId(sid)
        setSavedStageId(sid)
        const f = String(settings.manualOrderShippingFee ?? 0)
        setFee(f)
        setSavedFee(f)
        setAddFree(Boolean(settings.addShippingToFreeChannelOrders))
        setSavedAddFree(Boolean(settings.addShippingToFreeChannelOrders))
        setBlockNoStock(Boolean(settings.blockOrdersWithoutStockBeforeConfirm))
        setSavedBlockNoStock(Boolean(settings.blockOrdersWithoutStockBeforeConfirm))
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token])

  const pendingStages = useMemo(
    () =>
      stages
        .filter((s) => s.enabled && s.globalStatus === 'PENDING')
        .sort((a, b) => a.position - b.position),
    [stages],
  )

  const dirty =
    stageId !== savedStageId || fee !== savedFee || addFree !== savedAddFree || blockNoStock !== savedBlockNoStock

  const offersDirty = OFFER_DEFAULT_SIZES.some((n) => (offerPct[n] ?? '') !== (savedOfferPct[n] ?? ''))

  async function saveOffers() {
    if (!token || !canManage) return
    const items: Array<{ units: number; discountPct: number }> = []
    for (const n of OFFER_DEFAULT_SIZES) {
      const raw = (offerPct[n] ?? '').trim()
      const value = raw === '' ? (n <= 3 ? 0 : null) : Number(raw.replace(',', '.'))
      if (value === null) continue
      if (!Number.isFinite(value) || value < 0 || value > 100) {
        showError(t('offers.card.error'))
        return
      }
      items.push({ units: n, discountPct: value })
    }
    setSavingOffers(true)
    try {
      const res = await saveOfferDefaults(token, items)
      const pct: Record<number, string> = {}
      for (const d of res.items) pct[d.units] = String(d.discountPct)
      setOfferPct(pct)
      setSavedOfferPct(pct)
      await invalidateVariantOffers(qc)
      showSuccess(t('offers.settings.saved'))
    } catch (err) {
      showError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setSavingOffers(false)
    }
  }

  async function save() {
    if (!token || !canManage) return
    const feeValue = Number(String(fee).replace(',', '.'))
    if (!Number.isFinite(feeValue) || feeValue < 0) {
      showError(t('settings.orderCreation.feeInvalid'))
      return
    }
    setSaving(true)
    try {
      const settings = await patchInventorySettings(token, {
        manualOrderStageId: stageId || null,
        manualOrderShippingFee: feeValue,
        addShippingToFreeChannelOrders: addFree,
        blockOrdersWithoutStockBeforeConfirm: blockNoStock,
      })
      const sid = settings.manualOrderStageId ?? ''
      setStageId(sid)
      setSavedStageId(sid)
      const f = String(settings.manualOrderShippingFee ?? 0)
      setFee(f)
      setSavedFee(f)
      setAddFree(Boolean(settings.addShippingToFreeChannelOrders))
      setSavedAddFree(Boolean(settings.addShippingToFreeChannelOrders))
      setBlockNoStock(Boolean(settings.blockOrdersWithoutStockBeforeConfirm))
      setSavedBlockNoStock(Boolean(settings.blockOrdersWithoutStockBeforeConfirm))
      showSuccess(t('settings.orderCreation.saved'))
    } catch (err) {
      showError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <SettingsPageSkeleton variant="form" />

  return (
    <div>
      {!canManage ? <SettingsReadonlyBanner /> : null}
      {error ? (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-body-md text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </p>
      ) : null}

      <SettingsSection title={t('settings.orderCreation.title')} tip={t('settings.orderCreation.help')}>
        <div className="grid gap-5 md:grid-cols-2">
          <SettingsField label={t('settings.orderCreation.startStage')} tip={t('settings.orderCreation.startStageHelp')}>
            <select
              className={sx.control}
              disabled={!canManage}
              value={stageId}
              onChange={(e) => setStageId(e.target.value)}
            >
              <option value="">{t('settings.orderCreation.defaultPending', { status: t('workflow.status.PENDING') })}</option>
              {pendingStages.map((stage) => (
                <option key={stage.id} value={stage.id}>
                  {stageLabel(stage)}
                </option>
              ))}
            </select>
          </SettingsField>

          <SettingsField label={t('settings.orderCreation.shippingFee')} tip={t('settings.orderCreation.feeHelp')}>
            <span className="relative block max-w-[220px]">
              <input
                type="number"
                min={0}
                step="0.001"
                disabled={!canManage}
                value={fee}
                onChange={(e) => setFee(e.target.value)}
                className={cn(sx.control, 'pe-14')}
              />
              <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-body-sm text-neutral-500">
                TND
              </span>
            </span>
          </SettingsField>
        </div>

        <div className="mt-4">
          <SettingsToggleRow
            label={t('settings.orderCreation.addFreeShipping')}
            tip={t('settings.orderCreation.addFreeShippingHelp')}
            checked={addFree}
            onCheckedChange={setAddFree}
            disabled={!canManage}
          />
        </div>

        <div className="mt-4">
          <SettingsToggleRow
            label={t('settings.orderCreation.blockNoStock')}
            tip={t('settings.orderCreation.blockNoStockHelp')}
            checked={blockNoStock}
            onCheckedChange={setBlockNoStock}
            disabled={!canManage}
          />
        </div>

        <div className="mt-6 flex justify-end">
          <Button variant="primary" type="button"
            disabled={!canManage || !dirty || saving}
            onClick={() => void save()}
          >
            {saving ? t('common.saving') : t('common.save')}
          </Button>
        </div>
      </SettingsSection>

      <SettingsSection title={t('offers.settings.title')} tip={t('offers.settings.help')}>
        <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-4">
          {OFFER_DEFAULT_SIZES.map((n) => (
            <SettingsField key={n} label={t('offers.settings.row', { units: n })}>
              <span className="relative block max-w-[160px]">
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  disabled={!canManage}
                  value={offerPct[n] ?? ''}
                  onChange={(e) => setOfferPct((cur) => ({ ...cur, [n]: e.target.value }))}
                  className={cn(sx.control, 'pe-10')}
                />
                <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-body-sm text-neutral-500">
                  %
                </span>
              </span>
            </SettingsField>
          ))}
        </div>
        <div className="mt-6 flex justify-end">
          <Button variant="primary" type="button"
            disabled={!canManage || !offersDirty || savingOffers}
            onClick={() => void saveOffers()}
          >
            {savingOffers ? t('common.saving') : t('offers.settings.save')}
          </Button>
        </div>
      </SettingsSection>

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
    </div>
  )
}
