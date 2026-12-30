import { useCallback, useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import {
  fetchInventorySettings,
  patchInventorySettings,
  type InventorySettings,
  type WarehouseSelectionMode,
} from '@/lib/inventory-api'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { useSettingsDirty, useSettingsToast, useUnsavedGuard } from '@/pages/settings/settings-ui'

export type InventoryDraft = {
  allowConfirmUnmapped: boolean
  lowStockNotify: boolean
  defaultReorderPoint: number
  qcAlertHours: number
  channelInventoryLocationId: string | null
  warehouseSelectionMode: WarehouseSelectionMode
  wmsEnabled: boolean
  wmsPackVerify: boolean
  wmsWavePicking: boolean
  wmsIssueRule: 'FIFO' | 'FEFO'
  reservationMode: 'SHELF' | 'PARCEL_ONLY'
  allowConfirmWithoutParcel: boolean
}

export function toInventoryDraft(s: InventorySettings): InventoryDraft {
  return {
    allowConfirmUnmapped: s.allowConfirmUnmapped,
    lowStockNotify: s.lowStockNotify,
    defaultReorderPoint: s.defaultReorderPoint ?? 0,
    qcAlertHours: s.qcAlertHours ?? 48,
    channelInventoryLocationId: s.channelInventoryLocationId,
    warehouseSelectionMode: s.warehouseSelectionMode ?? 'DEFAULT',
    wmsEnabled: s.wmsEnabled === true,
    wmsPackVerify: s.wmsPackVerify === true,
    wmsWavePicking: s.wmsWavePicking === true,
    wmsIssueRule: s.wmsIssueRule === 'FEFO' ? 'FEFO' : 'FIFO',
    reservationMode: s.reservationMode === 'PARCEL_ONLY' ? 'PARCEL_ONLY' : 'SHELF',
    allowConfirmWithoutParcel: s.allowConfirmWithoutParcel === true,
  }
}

function draftsEqual(a: InventoryDraft, b: InventoryDraft) {
  return (Object.keys(a) as Array<keyof InventoryDraft>).every((k) => a[k] === b[k])
}

/** Fields of `full` whose draft value differs from the loaded baseline. */
export function changedInventoryFields(
  full: Partial<Record<keyof InventoryDraft, unknown>>,
  draft: InventoryDraft,
  baseline: InventoryDraft | null,
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(full) as Array<keyof InventoryDraft>) {
    if (!baseline || draft[key] !== baseline[key]) out[key] = full[key]
  }
  return out
}

/**
 * Load / edit / save `InventorySettings` for one Inventory & WMS sub-page.
 * Saves only the fields that changed since load.
 */
export function useInventorySettingsForm() {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const qc = useQueryClient()
  const scope = useQueryScope()
  const canManage = hasUiPermission('settings.inventory')
  const dirtyCtx = useSettingsDirty()
  const toastApi = useSettingsToast()
  const { showSuccess, showError } = toastApi

  const [settings, setSettings] = useState<InventorySettings | null>(null)
  const [draft, setDraft] = useState<InventoryDraft | null>(null)
  const [baseline, setBaseline] = useState<InventoryDraft | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dirty = Boolean(draft && baseline && !draftsEqual(draft, baseline))
  useUnsavedGuard(dirty)

  useEffect(() => {
    dirtyCtx?.setDirty(dirty)
    return () => dirtyCtx?.setDirty(false)
  }, [dirty, dirtyCtx])

  const applySettings = useCallback(
    (s: InventorySettings) => {
      setSettings(s)
      const d = toInventoryDraft(s)
      setDraft(d)
      setBaseline(d)
      if (scope) qc.setQueryData(queryKeys.config.settings(scope, 'inventory'), s)
    },
    [qc, scope],
  )

  useEffect(() => {
    if (!token) return
    let cancelled = false
    fetchInventorySettings(token)
      .then((s) => {
        if (!cancelled) applySettings(s)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per token; scope changes reuse it
  }, [token])

  const patchDraft = useCallback(
    (partial: Partial<InventoryDraft>) => {
      if (!canManage) return
      setDraft((prev) => (prev ? { ...prev, ...partial } : prev))
    },
    [canManage],
  )

  const save = useCallback(async () => {
    if (!token || !draft || !baseline || !settings || !canManage) return
    setSaving(true)
    setError(null)
    try {
      // Send ONLY what this form changed: a stale draft must never overwrite a setting
      // (e.g. wmsEnabled) that was changed elsewhere since the page was loaded.
      const full: Partial<Record<keyof InventoryDraft, unknown>> = {
        allowConfirmUnmapped: draft.allowConfirmUnmapped,
        lowStockNotify: draft.lowStockNotify,
        defaultReorderPoint: Math.max(0, Math.floor(draft.defaultReorderPoint || 0)),
        qcAlertHours: Math.min(720, Math.max(1, Math.floor(draft.qcAlertHours || 48))),
        channelInventoryLocationId: draft.channelInventoryLocationId,
        warehouseSelectionMode: draft.warehouseSelectionMode,
        wmsEnabled: draft.wmsEnabled,
        wmsPackVerify: draft.wmsPackVerify,
        wmsWavePicking: draft.wmsWavePicking,
        wmsIssueRule: draft.wmsIssueRule,
        allowConfirmWithoutParcel: draft.allowConfirmWithoutParcel,
      }
      const patch = changedInventoryFields(full, draft, baseline)
      const s = Object.keys(patch).length ? await patchInventorySettings(token, patch) : settings
      applySettings(s)
      showSuccess(t('settings.inv.saved'))
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('common.error')
      setError(msg)
      showError(msg)
    } finally {
      setSaving(false)
    }
  }, [token, draft, baseline, settings, canManage, applySettings, showSuccess, showError, t])

  const cancel = useCallback(() => {
    if (baseline) setDraft({ ...baseline })
    setError(null)
  }, [baseline])

  return {
    token,
    user,
    canManage,
    settings,
    draft,
    baseline,
    dirty,
    loading,
    saving,
    setSaving,
    error,
    setError,
    patchDraft,
    save,
    cancel,
    applySettings,
    toast: toastApi,
  }
}

export type InventorySettingsForm = ReturnType<typeof useInventorySettingsForm>
