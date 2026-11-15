import { useEffect, useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { fetchInventorySettings, patchInventorySettings } from '@/lib/inventory-api'
import {
  SettingsChoiceCard,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
  useSettingsToast,
} from '@/pages/settings/settings-ui'

type ReleaseMode = 'AUTO_ON_CONFIRM' | 'BATCH_SCHEDULE' | 'MANUAL'

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/

/**
 * Workflow → Transmission à l’entrepôt: when confirmed orders are handed to WMS/carriers.
 */
export function SettingsWarehouseReleasePage() {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const canManage = canManageApps(user)
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()

  const [mode, setMode] = useState<ReleaseMode>('AUTO_ON_CONFIRM')
  const [savedMode, setSavedMode] = useState<ReleaseMode>('AUTO_ON_CONFIRM')
  const [times, setTimes] = useState<string[]>([])
  const [savedTimes, setSavedTimes] = useState<string[]>([])
  const [draftTime, setDraftTime] = useState('10:00')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    setLoading(true)
    fetchInventorySettings(token)
      .then((settings) => {
        if (cancelled) return
        const m = (settings.warehouseReleaseMode ?? 'AUTO_ON_CONFIRM') as ReleaseMode
        const ts = settings.warehouseReleaseTimes ?? []
        setMode(m)
        setSavedMode(m)
        setTimes(ts)
        setSavedTimes(ts)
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

  const timesKey = times.slice().sort().join(',')
  const savedTimesKey = savedTimes.slice().sort().join(',')
  const dirty = mode !== savedMode || timesKey !== savedTimesKey

  const sortedTimes = useMemo(() => [...times].sort(), [times])

  function addTime() {
    const v = draftTime.trim()
    if (!HHMM.test(v)) {
      showError(t('settings.warehouseRelease.timeInvalid'))
      return
    }
    if (times.includes(v)) return
    setTimes([...times, v].sort())
  }

  function removeTime(value: string) {
    setTimes(times.filter((x) => x !== value))
  }

  async function save() {
    if (!token || !canManage) return
    if (mode === 'BATCH_SCHEDULE' && times.length === 0) {
      showError(t('settings.warehouseRelease.timesRequired'))
      return
    }
    setSaving(true)
    try {
      const settings = await patchInventorySettings(token, {
        warehouseReleaseMode: mode,
        warehouseReleaseTimes: times,
      })
      const m = (settings.warehouseReleaseMode ?? 'AUTO_ON_CONFIRM') as ReleaseMode
      const ts = settings.warehouseReleaseTimes ?? []
      setMode(m)
      setSavedMode(m)
      setTimes(ts)
      setSavedTimes(ts)
      showSuccess(t('settings.warehouseRelease.saved'))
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

      <SettingsSection
        title={t('settings.warehouseRelease.title')}
        description={t('settings.warehouseRelease.help')}
      >
        <div className="grid gap-2">
          <SettingsChoiceCard
            selected={mode === 'AUTO_ON_CONFIRM'}
            onSelect={() => canManage && setMode('AUTO_ON_CONFIRM')}
            title={t('settings.warehouseRelease.mode.auto')}
            description={t('settings.warehouseRelease.mode.autoHelp')}
          />
          <SettingsChoiceCard
            selected={mode === 'BATCH_SCHEDULE'}
            onSelect={() => canManage && setMode('BATCH_SCHEDULE')}
            title={t('settings.warehouseRelease.mode.batch')}
            description={t('settings.warehouseRelease.mode.batchHelp')}
          />
          <SettingsChoiceCard
            selected={mode === 'MANUAL'}
            onSelect={() => canManage && setMode('MANUAL')}
            title={t('settings.warehouseRelease.mode.manual')}
            description={t('settings.warehouseRelease.mode.manualHelp')}
          />
        </div>
      </SettingsSection>

      {mode === 'BATCH_SCHEDULE' ? (
        <SettingsSection
          title={t('settings.warehouseRelease.timesTitle')}
          description={t('settings.warehouseRelease.timesHelp')}
        >
          <ul className="mb-3 space-y-1.5">
            {sortedTimes.map((hm) => (
              <li
                key={hm}
                className="flex items-center justify-between rounded-lg border border-neutral-200 bg-surface-2 px-3 py-2 text-[13px] dark:border-white/[0.08]"
              >
                <span className="font-medium tabular-nums">{hm}</span>
                {canManage ? (
                  <button
                    type="button"
                    className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-danger dark:hover:bg-neutral-800"
                    onClick={() => removeTime(hm)}
                    aria-label={t('settings.warehouseRelease.removeTime')}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                ) : null}
              </li>
            ))}
            {!sortedTimes.length ? (
              <li className="text-[13px] text-neutral-500">{t('settings.warehouseRelease.timesEmpty')}</li>
            ) : null}
          </ul>
          {canManage ? (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="time"
                value={draftTime}
                onChange={(e) => setDraftTime(e.target.value)}
                className="h-9 rounded-lg border border-neutral-200 bg-white px-2 text-[13px] dark:border-neutral-600 dark:bg-neutral-900"
              />
              <Button type="button" variant="outline" size="sm" onClick={addTime}>
                <Plus className="mr-1 h-4 w-4" />
                {t('settings.warehouseRelease.addTime')}
              </Button>
            </div>
          ) : null}
        </SettingsSection>
      ) : null}

      {canManage ? (
        <div className="mt-6 flex justify-end">
          <Button variant="primary" type="button" disabled={!dirty || saving} onClick={() => void save()}>
            {saving ? t('common.saving') : t('common.save')}
          </Button>
        </div>
      ) : null}

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
    </div>
  )
}
