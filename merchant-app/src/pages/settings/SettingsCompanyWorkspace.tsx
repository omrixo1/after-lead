import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { SettingsCompanyPage } from '@/pages/settings/SettingsCompanyPage'
import { SettingsModulesPage } from '@/pages/settings/SettingsModulesPage'

const TABS = [
  { id: 'entreprise', key: 'settings.nav.company' as MessageKey },
  { id: 'modules', key: 'settings.nav.modules' as MessageKey },
] as const

export function SettingsCompanyWorkspace() {
  const { t } = useI18n()
  const tabs = TABS.map((x) => ({ id: x.id, label: t(x.key) }))
  return (
    <UrlTabs tabs={tabs}>
      {(tab) => (tab === 'modules' ? <SettingsModulesPage /> : <SettingsCompanyPage />)}
    </UrlTabs>
  )
}
