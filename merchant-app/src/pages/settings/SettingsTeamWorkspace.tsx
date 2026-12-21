import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n } from '@/lib/i18n'
import { SETTINGS_TEAM_TABS } from '@/lib/nav-config'
import { SettingsPresencePage } from '@/pages/settings/SettingsPresencePage'
import { SettingsTeamsPage } from '@/pages/settings/SettingsTeamsPage'
import { SettingsUsersPage } from '@/pages/settings/SettingsUsersPage'

export function SettingsTeamWorkspace() {
  const { t } = useI18n()
  const tabs = SETTINGS_TEAM_TABS.map((x) => ({ id: x.id, label: t(x.labelKey) }))
  return (
    <UrlTabs tabs={tabs}>
      {(tab) => {
        if (tab === 'teams') return <SettingsTeamsPage />
        if (tab === 'presence') return <SettingsPresencePage />
        return <SettingsUsersPage />
      }}
    </UrlTabs>
  )
}
