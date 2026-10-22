import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Loader2 } from 'lucide-react'

import { canManageTeam } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { Switch } from '@/components/ui/switch'
import { useI18n } from '@/lib/i18n'
import { fetchPresenceSettings, savePresenceSettings } from '@/lib/team-api'
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'
import {
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsReadonlyBanner,
  SettingsSection,
  SettingsToast,
  sx,
  useSettingsToast,
} from '@/pages/settings/settings-ui'

export function SettingsPresencePage() {
  const { token, user } = useAuth()
  const { t } = useI18n()
  const { can: canPerm } = useMyAccess(token)
  const manage = canManageTeam(user) || canPerm('users.manage')
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()
  const [enabled, setEnabled] = useState(false)
  const [idleMinutes, setIdleMinutes] = useState(15)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!token) return
    fetchPresenceSettings(token)
      .then((res) => {
        setEnabled(res.autoAbsentEnabled)
        setIdleMinutes(res.idleMinutes)
      })
      .catch((err) => showError(err instanceof Error ? err.message : t('common.error')))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  if (!manage) {
    return (
      <div className={sx.page}>
        <SettingsPageHeader title={t('settings.presence.title')} description={t('settings.presence.readonlyDesc')} />
        <SettingsReadonlyBanner />
      </div>
    )
  }
  if (loading) return <SettingsPageSkeleton variant="form" />

  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title={t('settings.presence.title')}
        description={t('settings.presence.desc')}
      />

      <SettingsSection
        title={t('settings.presence.autoAbsent')}
        description={t('settings.presence.autoAbsentDesc')}
      >
        <div className="flex items-center justify-between gap-4 border-b border-neutral-200 py-3.5 dark:border-neutral-700">
          <div className="min-w-0">
            <div className={sx.label}>{t('settings.presence.autoAbsentIdle')}</div>
            <p className={sx.help}>
              {t('settings.presence.autoAbsentIdleHelp')}
            </p>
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

        <div className="flex justify-end pt-1">
          <Button variant="primary" type="button"
            disabled={saving}
            onClick={async () => {
              if (!token) return
              setSaving(true)
              try {
                await savePresenceSettings(token, { autoAbsentEnabled: enabled, idleMinutes })
                showSuccess(t('settings.presence.saved'))
              } catch (err) {
                showError(err instanceof Error ? err.message : t('common.error'))
              } finally {
                setSaving(false)
              }
            }}
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {t('common.save')}
          </Button>
        </div>
      </SettingsSection>

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
    </div>
  )
}
