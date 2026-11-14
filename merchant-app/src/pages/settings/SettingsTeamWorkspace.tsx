import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { SettingsPresencePage } from '@/pages/settings/SettingsPresencePage'
import { SettingsTeamsPage } from '@/pages/settings/SettingsTeamsPage'
import { SettingsUsersPage } from '@/pages/settings/SettingsUsersPage'

const TABS = [
  { id: 'users', key: 'settings.nav.users' as MessageKey },
  { id: 'teams', key: 'settings.nav.teams' as MessageKey },
  { id: 'presence', key: 'settings.nav.presence' as MessageKey },
] as const

export function SettingsTeamWorkspace() {
  const { t } = useI18n()
  const tabs = TABS.map((x) => ({ id: x.id, label: t(x.key) }))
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
