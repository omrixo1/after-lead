import { useEffect, useState } from 'react'

import { canManageTeam } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { fetchPresenceSettings, savePresenceSettings } from '@/lib/team-api'
import { useMyAccess } from '@/lib/use-my-access'
import {
  SettingsDirtyBar,
  SettingsField,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
  SettingsToggleRow,
  sx,
  useSettingsToast,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'

export function SettingsPresencePage() {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const { can: canPerm } = useMyAccess(token)
  const manage = canManageTeam(user) || canPerm('settings.users')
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
        <SettingsReadonlyBanner />
      </div>
    )
  }
  if (loading) return <SettingsPageSkeleton variant="form" withHeader={false} />

  return (
    <div className={sx.page}>
      <SettingsSection span="2"
        title={t('settings.presence.autoAbsent')}
        tip={t('settings.presence.autoAbsentDesc')}
      >
        <SettingsToggleRow
          label={t('settings.presence.autoAbsentIdle')}
          tip={t('settings.presence.autoAbsentIdleHelp')}
          checked={enabled}
          onCheckedChange={setEnabled}
        />
        <SettingsField label={t('settings.presence.idleDelay')} help={t('settings.presence.idleDefault')} kind="number">
          <input
            type="number"
            min={1}
            max={240}
            className={sx.control}
            value={idleMinutes}
            disabled={!enabled}
            onChange={(event) => setIdleMinutes(Number(event.target.value))}
          />
        </SettingsField>
      </SettingsSection>

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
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
    </div>
  )
}
