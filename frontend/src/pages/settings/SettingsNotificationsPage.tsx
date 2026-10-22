import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { Switch } from '@/components/ui/switch'
import { useI18n } from '@/lib/i18n'
import {
  getNotificationPreferences,
  updateNotificationPreferences,
  type NotificationPrefsMap,
} from '@/lib/me-api'
import {
  SettingsDirtyBar,
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsSection,
  SettingsSoonPill,
  SettingsToast,
  sx,
  useSettingsToast,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'
import type { MessageKey } from '@/lib/i18n'

type NotifType = {
  key: string
  roles: Array<'OWNER' | 'TENANT_ADMIN' | 'AGENT' | 'COURIER'> | 'all'
  soon?: boolean
}

const TYPES: NotifType[] = [
  { key: 'connection_requests', roles: ['OWNER', 'TENANT_ADMIN'] },
  { key: 'low_stock', roles: 'all' },
  { key: 'stock_available', roles: 'all' },
  { key: 'sync_alerts', roles: ['OWNER'] },
  { key: 'delivery_failures', roles: 'all' },
  { key: 'daily_reports', roles: 'all', soon: true },
]

export function SettingsNotificationsPage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()

  const [prefs, setPrefs] = useState<NotificationPrefsMap | null>(null)
  const [initial, setInitial] = useState<NotificationPrefsMap | null>(null)
  const [saving, setSaving] = useState(false)

  const role = user?.membershipRole ?? 'AGENT'
  const visibleTypes = useMemo(
    () => TYPES.filter((ty) => ty.roles === 'all' || (ty.roles as string[]).includes(role)),
    [role],
  )

  useEffect(() => {
    if (!token) return
    void (async () => {
      try {
        const res = await getNotificationPreferences(token)
        setPrefs(res.notifications)
        setInitial(res.notifications)
      } catch (e) {
        showError(e instanceof Error ? e.message : String(e))
      }
    })()
  }, [token, showError])

  const dirty = useMemo(
    () => JSON.stringify(prefs) !== JSON.stringify(initial),
    [prefs, initial],
  )
  useUnsavedGuard(dirty)

  const setChannel = useCallback((typeKey: string, channel: 'inApp' | 'email', value: boolean) => {
    setPrefs((p) => {
      if (!p) return p
      const current = p[typeKey] ?? { inApp: true, email: false }
      return { ...p, [typeKey]: { ...current, [channel]: value } }
    })
  }, [])

  const save = async () => {
    if (!token || !prefs) return
    setSaving(true)
    try {
      const res = await updateNotificationPreferences(token, prefs)
      setPrefs(res.notifications)
      setInitial(res.notifications)
      showSuccess(t('settings.notifications.saved'))
    } catch (e) {
      showError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  if (!prefs) return <SettingsPageSkeleton />

  return (
    <div className={sx.page}>
      <SettingsPageHeader
        title={t('settings.notifications.title')}
        description={t('settings.notifications.desc')}
      />
      <SettingsToast message={toast?.message ?? ''} tone={toast?.tone} onDismiss={dismiss} />

      <SettingsSection title={t('settings.notifications.title')} description={t('settings.notifications.desc')}>
        <div className="flex items-center gap-4 border-b border-neutral-200 pb-2 dark:border-neutral-700">
          <span className="min-w-0 flex-1" />
          <span className="w-24 text-center text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
            {t('settings.notifications.inApp')}
          </span>
          <span className="w-24 text-center text-[12px] font-medium text-neutral-500 dark:text-neutral-400">
            {t('settings.notifications.email')}
          </span>
        </div>
        <ul className="divide-y divide-neutral-200 dark:divide-neutral-700">
          {visibleTypes.map((ty) => {
            const value = prefs[ty.key] ?? { inApp: true, email: false }
            return (
              <li key={ty.key} className="flex items-center gap-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={sx.label}>{t(`settings.notifications.${ty.key}` as MessageKey)}</span>
                    {ty.soon ? <SettingsSoonPill /> : null}
                  </div>
                  <p className={sx.help}>{t(`settings.notifications.${ty.key}Help` as MessageKey)}</p>
                </div>
                <span className="flex w-24 justify-center">
                  <Switch
                    checked={value.inApp}
                    disabled={ty.soon}
                    onCheckedChange={(v) => setChannel(ty.key, 'inApp', v)}
                    aria-label={t('settings.notifications.inApp')}
                  />
                </span>
                <span className="flex w-24 justify-center">
                  <Switch
                    checked={value.email}
                    disabled={ty.soon}
                    onCheckedChange={(v) => setChannel(ty.key, 'email', v)}
                    aria-label={t('settings.notifications.email')}
                  />
                </span>
              </li>
            )
          })}
        </ul>
      </SettingsSection>

      <SettingsDirtyBar
        dirty={dirty}
        saving={saving}
        onCancel={() => setPrefs(initial)}
        onSave={() => void save()}
      />
    </div>
  )
}
