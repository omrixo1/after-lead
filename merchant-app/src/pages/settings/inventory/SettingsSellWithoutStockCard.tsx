import { useCallback, useEffect, useState } from 'react'
import { SkeletonBar } from '@afterlead/ui'

import { hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { fetchInventorySettings, patchInventorySettings } from '@/lib/inventory-api'
import {
  SettingsDirtyBar,
  SettingsHelper,
  SettingsSection,
  SettingsSegmented,
  useSettingsToast,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'

type Mode = 'NEVER' | 'ALWAYS' | 'FOLLOW_SHOPIFY'

const MODES: Mode[] = ['ALWAYS', 'NEVER', 'FOLLOW_SHOPIFY']

function parseMode(value: unknown): Mode {
  return value === 'ALWAYS' || value === 'FOLLOW_SHOPIFY' ? value : 'NEVER'
}

/** Stock & entrepôts › Vente sans stock. Default NEVER. */
export function useSellWithoutStockForm() {
  const { token } = useAuth()
  const { t } = useI18n()
  const canManage = hasUiPermission('settings.inventory')
  const { showSuccess, showError } = useSettingsToast()
  const [mode, setMode] = useState<Mode>('NEVER')
  const [saved, setSaved] = useState<Mode>('NEVER')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const dirty = mode !== saved
  useUnsavedGuard(dirty)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    fetchInventorySettings(token)
      .then((s) => {
        if (cancelled) return
        const next = parseMode(s.sellWithoutStockMode)
        setMode(next)
        setSaved(next)
      })
      .catch((err: Error) => showError(err.message))
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const save = useCallback(async () => {
    if (!token || !canManage) return
    setSaving(true)
    try {
      const settings = await patchInventorySettings(token, { sellWithoutStockMode: mode })
      const next = parseMode(settings.sellWithoutStockMode)
      setMode(next)
      setSaved(next)
      showSuccess(t('settings.inv.saved'))
    } catch (err) {
      showError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setSaving(false)
    }
  }, [token, canManage, mode, showSuccess, showError, t])

  const cancel = useCallback(() => setMode(saved), [saved])

  return {
    t,
    canManage,
    mode,
    setMode,
    loading,
    saving,
    dirty,
    save,
    cancel,
  }
}

export function SettingsSellWithoutStockSection({
  form,
}: {
  form: ReturnType<typeof useSellWithoutStockForm>
}) {
  const { t, canManage, mode, setMode, loading } = form
  return (
    <SettingsSection span="2"
      id="sell-without-stock"
      title={t('settings.inv.sellWithoutStock.title')}
      tip={t('settings.inv.sellWithoutStock.tip')}
    >
      {loading ? (
        <div className="space-y-2">
          <SkeletonBar width="100%" />
          <SkeletonBar width="100%" />
          <SkeletonBar width="100%" />
        </div>
      ) : (
        <>
          <SettingsSegmented
            ariaLabel={t('settings.inv.sellWithoutStock.title')}
            disabled={!canManage}
            value={mode}
            onChange={(id) => setMode(id as Mode)}
            items={MODES.map((id) => ({
              id,
              label: t(`settings.inv.sellWithoutStock.${id}` as MessageKey),
            }))}
          />
          <SettingsHelper>{t(`settings.inv.sellWithoutStock.${mode}Help` as MessageKey)}</SettingsHelper>
        </>
      )}
    </SettingsSection>
  )
}

export function SettingsSellWithoutStockCard() {
  const form = useSellWithoutStockForm()
  return (
    <>
      <SettingsSellWithoutStockSection form={form} />
      {form.canManage ? (
        <SettingsDirtyBar
          dirty={form.dirty}
          saving={form.saving}
          onCancel={form.cancel}
          onSave={() => void form.save()}
        />
      ) : null}
    </>
  )
}
