import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { SettingsAppearancePage } from '@/pages/settings/SettingsAppearancePage'
import { SettingsNotificationsPage } from '@/pages/settings/SettingsNotificationsPage'
import { SettingsProfilePage } from '@/pages/settings/SettingsProfilePage'
import { SettingsSecurityPage } from '@/pages/settings/SettingsSecurityPage'

const TABS = [
  { id: 'profil', key: 'settings.nav.account' as MessageKey },
  { id: 'apparence', key: 'settings.nav.appearance' as MessageKey },
  { id: 'notifications', key: 'settings.nav.notifications' as MessageKey },
  { id: 'securite', key: 'settings.nav.security' as MessageKey },
] as const

export function SettingsAccountWorkspace() {
  const { t } = useI18n()
  const tabs = TABS.map((x) => ({ id: x.id, label: t(x.key) }))
  return (
    <UrlTabs tabs={tabs} listClassName="flex-wrap">
      {(tab) => {
        if (tab === 'apparence') return <SettingsAppearancePage />
        if (tab === 'notifications') return <SettingsNotificationsPage />
        if (tab === 'securite') return <SettingsSecurityPage />
        return <SettingsProfilePage />
      }}
    </UrlTabs>
  )
}
