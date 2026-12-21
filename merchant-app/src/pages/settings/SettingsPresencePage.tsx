import { useEffect, useState } from 'react'

import { canManageTeam } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Switch } from '@/components/ui/switch'
import { useI18n } from '@/lib/i18n'
import { fetchPresenceSettings, savePresenceSettings } from '@/lib/team-api'
import { useMyAccess } from '@/lib/use-my-access'
import { InfoTip } from '@afterlead/ui'
import { cn } from '@/lib/utils'
import {
  SettingsDirtyBar,
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
  sx,
  useSettingsToast,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'

export function SettingsPresencePage() {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const { can: canPerm } = useMyAccess(token)
  const manage = canManageTeam(user) || canPerm('users.manage')
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()
  const [enabled, setEnabled] = useState(false)
  const [idleMinutes, setIdleMinutes] = useState(15)
  const [savedEnabled, setSavedEnabled] = useState(false)
  const [savedIdle, setSavedIdle] = useState(15)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const dirty = enabled !== savedEnabled || idleMinutes !== savedIdle
  useUnsavedGuard(dirty)

  useEffect(() => {
    if (!token) return
    fetchPresenceSettings(token)
      .then((res) => {
        setEnabled(res.autoAbsentEnabled)
        setIdleMinutes(res.idleMinutes)
        setSavedEnabled(res.autoAbsentEnabled)
        setSavedIdle(res.idleMinutes)
      })
      .catch((err) => showError(err instanceof Error ? err.message : t('common.error')))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  if (!manage) {
    return (
      <div className={sx.page}>
        <SettingsPageHeader title={t('settings.presence.title')} tip={t('settings.presence.readonlyDesc')} />
        <SettingsReadonlyBanner />
      </div>
    )
  }
  if (loading) return <SettingsPageSkeleton variant="form" />

  return (
    <div className={sx.page}>
      <SettingsDirtyBar
        dirty={dirty}
        saving={saving}
        onCancel={() => {
          setEnabled(savedEnabled)
          setIdleMinutes(savedIdle)
        }}
        onSave={async () => {
          if (!token) return
          setSaving(true)
          try {
            await savePresenceSettings(token, { autoAbsentEnabled: enabled, idleMinutes })
            setSavedEnabled(enabled)
            setSavedIdle(idleMinutes)
            showSuccess(t('settings.presence.saved'))
          } catch (err) {
            showError(err instanceof Error ? err.message : t('common.error'))
          } finally {
            setSaving(false)
          }
        }}
      />
      <SettingsPageHeader
        title={t('settings.presence.title')}
        tip={t('settings.presence.desc')}
      />

      <SettingsSection
        title={t('settings.presence.autoAbsent')}
        tip={t('settings.presence.autoAbsentDesc')}
      >
        <div className="flex items-center justify-between gap-4 border-b border-neutral-200 py-3.5 dark:border-neutral-700">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={sx.label}>{t('settings.presence.autoAbsentIdle')}</span>
              <InfoTip text={t('settings.presence.autoAbsentIdleHelp')} />
            </div>
          </div>
          <Switch checked={enabled} onCheckedChange={setEnabled} aria-label={t('settings.presence.autoAbsentIdle')} />
        </div>

        <div className="py-3.5">
          <label className="block">
            <span className={sx.label}>{t('settings.presence.idleDelay')}</span>
            <input
              type="number"
              min={1}
              max={240}
              className={cn(sx.control, 'mt-1.5 max-w-[160px]')}
              value={idleMinutes}
              disabled={!enabled}
              onChange={(event) => setIdleMinutes(Number(event.target.value))}
            />
            <span className={sx.help}>{t('settings.presence.idleDefault')}</span>
          </label>
        </div>
      </SettingsSection>

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
    </div>
  )
}
