import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { useStageLabel } from '@/lib/stage-label'
import { fetchInventorySettings, patchInventorySettings } from '@/lib/inventory-api'
import { fetchWorkflow, type WorkflowStage } from '@/lib/workflow-api'
import { cn } from '@/lib/utils'
import {
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsToast,
  sx,
  useSettingsToast,
} from '@/pages/settings/settings-ui'

/**
 * « Création de commande » : défauts appliqués aux commandes créées à la main
 * (étape de départ et frais de livraison). Surchargeables à chaque création.
 */
export function SettingsOrderCreationPage() {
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
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    setLoading(true)
    Promise.all([fetchWorkflow(token), fetchInventorySettings(token)])
      .then(([workflow, settings]) => {
        if (cancelled) return
        setStages(workflow.stages)
        const sid = settings.manualOrderStageId ?? ''
        setStageId(sid)
        setSavedStageId(sid)
        const f = String(settings.manualOrderShippingFee ?? 0)
        setFee(f)
        setSavedFee(f)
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

  const dirty = stageId !== savedStageId || fee !== savedFee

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
      })
      const sid = settings.manualOrderStageId ?? ''
      setStageId(sid)
      setSavedStageId(sid)
      const f = String(settings.manualOrderShippingFee ?? 0)
      setFee(f)
      setSavedFee(f)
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
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </p>
      ) : null}

      <section className={sx.card}>
        <h2 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">
          {t('settings.orderCreation.title')}
        </h2>
        <p className="mt-1 max-w-2xl text-[13px] leading-5 text-neutral-600 dark:text-neutral-300">
          {t('settings.orderCreation.help')}
        </p>

        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <label className="block">
            <span className={sx.label}>{t('settings.orderCreation.startStage')}</span>
            <select
              className={cn(sx.control, 'mt-1.5')}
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
            <span className="mt-1 block text-[12px] text-neutral-500">
              {t('settings.orderCreation.startStageHelp')}
            </span>
          </label>

          <label className="block">
            <span className={sx.label}>{t('settings.orderCreation.shippingFee')}</span>
            <span className="relative mt-1.5 block max-w-[220px]">
              <input
                type="number"
                min={0}
                step="0.001"
                disabled={!canManage}
                value={fee}
                onChange={(e) => setFee(e.target.value)}
                className={cn(sx.control, 'pe-14')}
              />
              <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-[12px] text-neutral-500">
                TND
              </span>
            </span>
            <span className="mt-1 block text-[12px] text-neutral-500">
              {t('settings.orderCreation.feeHelp')}
            </span>
          </label>
        </div>

        <div className="mt-6 flex justify-end">
          <Button variant="primary" type="button"
            disabled={!canManage || !dirty || saving}
            onClick={() => void save()}
          >
            {saving ? t('common.saving') : t('common.save')}
          </Button>
        </div>
      </section>

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
    </div>
  )
}
