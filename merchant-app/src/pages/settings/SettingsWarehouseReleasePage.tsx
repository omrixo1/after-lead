import { useEffect, useMemo, useState } from 'react'
import { Time24Input } from '@/components/ui/time-24-input'
import { hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { fetchInventorySettings, patchInventorySettings } from '@/lib/inventory-api'
import {
  SettingsAddButton,
  SettingsDirtyBar,
  SettingsEmptyList,
  SettingsHelper,
  SettingsListChip,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsSections,
  SettingsSegmented,
  SettingsToast,
  sx,
  useSettingsToast,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'

type ReleaseMode = 'AUTO_ON_CONFIRM' | 'BATCH_SCHEDULE' | 'MANUAL'

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/

/**
 * Workflow → Transmission à l’entrepôt: when confirmed orders are handed to WMS/carriers.
 */
export function SettingsWarehouseReleasePage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const canManage = hasUiPermission('settings.inventory')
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
  useUnsavedGuard(dirty)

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

  if (loading) return <SettingsPageSkeleton variant="form" withHeader={false} />

  return (
    <div className="flex flex-col gap-4">
      {!canManage ? <SettingsReadonlyBanner /> : null}
      {error ? (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-body-md text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </p>
      ) : null}

      <SettingsSections>
      <SettingsSection span={mode === 'BATCH_SCHEDULE' ? '1' : '2'}
        title={t('settings.warehouseRelease.title')}
        tip={t('settings.warehouseRelease.help')}
      >
        <SettingsSegmented
          ariaLabel={t('settings.warehouseRelease.title')}
          disabled={!canManage}
          value={mode}
          onChange={(id) => setMode(id as ReleaseMode)}
          items={[
            { id: 'AUTO_ON_CONFIRM', label: t('settings.warehouseRelease.mode.auto') },
            { id: 'BATCH_SCHEDULE', label: t('settings.warehouseRelease.mode.batch') },
            { id: 'MANUAL', label: t('settings.warehouseRelease.mode.manual') },
          ]}
        />
        <SettingsHelper>
          {mode === 'AUTO_ON_CONFIRM'
            ? t('settings.warehouseRelease.mode.autoHelp')
            : mode === 'BATCH_SCHEDULE'
              ? t('settings.warehouseRelease.mode.batchHelp')
              : t('settings.warehouseRelease.mode.manualHelp')}
        </SettingsHelper>
      </SettingsSection>

      {mode === 'BATCH_SCHEDULE' ? (
        <SettingsSection span="1"
          title={t('settings.warehouseRelease.timesTitle')}
          tip={t('settings.warehouseRelease.timesHelp')}
        >
          {sortedTimes.length ? (
            <div>
              {sortedTimes.map((hm) => (
                <SettingsListChip
                  key={hm}
                  disabled={!canManage}
                  removeLabel={t('settings.warehouseRelease.removeTime')}
                  onRemove={canManage ? () => removeTime(hm) : undefined}
                >
                  {hm}
                </SettingsListChip>
              ))}
            </div>
          ) : (
            <SettingsEmptyList
              action={
                canManage ? (
                  <SettingsAddButton onClick={addTime}>{t('settings.warehouseRelease.addTime')}</SettingsAddButton>
                ) : null
              }
            >
              {t('settings.warehouseRelease.timesEmpty')}
            </SettingsEmptyList>
          )}
          {canManage && sortedTimes.length ? (
            <div className="flex flex-wrap items-center gap-2">
              <Time24Input value={draftTime} onChange={setDraftTime} className={sx.control + ' ' + sx.fieldTime} />
              <SettingsAddButton onClick={addTime}>{t('settings.warehouseRelease.addTime')}</SettingsAddButton>
            </div>
          ) : null}
        </SettingsSection>
      ) : null}
      </SettingsSections>

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
      {canManage ? (
        <SettingsDirtyBar
          dirty={dirty}
          saving={saving}
          error={error}
          onCancel={() => {
            setMode(savedMode)
            setTimes(savedTimes)
            setError(null)
          }}
          onSave={() => void save()}
        />
      ) : null}
    </div>
  )
}
