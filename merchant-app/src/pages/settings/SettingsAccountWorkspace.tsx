import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n } from '@/lib/i18n'
import { SETTINGS_ACCOUNT_TABS } from '@/lib/nav-config'
import { SettingsAppearancePage } from '@/pages/settings/SettingsAppearancePage'
import { SettingsNotificationsPage } from '@/pages/settings/SettingsNotificationsPage'
import { SettingsProfilePage } from '@/pages/settings/SettingsProfilePage'
import { SettingsSecurityPage } from '@/pages/settings/SettingsSecurityPage'

export function SettingsAccountWorkspace() {
  const { t } = useI18n()
  const tabs = SETTINGS_ACCOUNT_TABS.map((x) => ({ id: x.id, label: t(x.labelKey) }))
  return (
    <UrlTabs tabs={tabs}>
      {(tab) => {
        if (tab === 'apparence') return <SettingsAppearancePage />
        if (tab === 'notifications') return <SettingsNotificationsPage />
        if (tab === 'securite') return <SettingsSecurityPage />
        return <SettingsProfilePage />
      }}
    </UrlTabs>
  )
}
