import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n } from '@/lib/i18n'
import { SETTINGS_TEAM_TABS } from '@/lib/nav-config'
import { SettingsPresencePage } from '@/pages/settings/SettingsPresencePage'
import { SettingsTeamsPage } from '@/pages/settings/SettingsTeamsPage'
import { SettingsUsersPage } from '@/pages/settings/SettingsUsersPage'
import { SettingsPageHeader, sx } from '@/pages/settings/settings-ui'

export function SettingsTeamWorkspace() {
  const { t } = useI18n()
  const tabs = SETTINGS_TEAM_TABS.map((x) => ({ id: x.id, label: t(x.labelKey) }))
  return (
    <div className={sx.page}>
      <UrlTabs
        tabs={tabs}
        variant="track"
        header={<SettingsPageHeader title={t('settings.nav.usersTeamsGroup')} subtitle={t('settings.teamHub.desc')} />}
      >
        {(tab) => {
          if (tab === 'teams') return <SettingsTeamsPage />
          if (tab === 'presence') return <SettingsPresencePage />
          return <SettingsUsersPage />
        }}
      </UrlTabs>
    </div>
  )
}
