import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n } from '@/lib/i18n'
import { SETTINGS_COMPANY_TABS } from '@/lib/nav-config'
import { SettingsCompanyPage } from '@/pages/settings/SettingsCompanyPage'
import { SettingsModulesPage } from '@/pages/settings/SettingsModulesPage'

export function SettingsCompanyWorkspace() {
  const { t } = useI18n()
  const tabs = SETTINGS_COMPANY_TABS.map((x) => ({ id: x.id, label: t(x.labelKey) }))
  return (
    <UrlTabs tabs={tabs}>
      {(tab) => (tab === 'modules' ? <SettingsModulesPage /> : <SettingsCompanyPage />)}
    </UrlTabs>
  )
}
