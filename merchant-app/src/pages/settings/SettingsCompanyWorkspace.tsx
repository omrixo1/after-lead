import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n } from '@/lib/i18n'
import { SETTINGS_COMPANY_TABS } from '@/lib/nav-config'
import { SettingsCompanyPage } from '@/pages/settings/SettingsCompanyPage'
import { SettingsModulesPage } from '@/pages/settings/SettingsModulesPage'
import { SettingsPageHeader, sx } from '@/pages/settings/settings-ui'

export function SettingsCompanyWorkspace() {
  const { t } = useI18n()
  const tabs = SETTINGS_COMPANY_TABS.map((x) => ({ id: x.id, label: t(x.labelKey) }))
  return (
    <div className={sx.page}>
      <UrlTabs
        tabs={tabs}
        variant="track"
        header={<SettingsPageHeader title={t('settings.nav.company')} subtitle={t('settings.companyHub.desc')} />}
      >
        {(tab) => (tab === 'modules' ? <SettingsModulesPage /> : <SettingsCompanyPage />)}
      </UrlTabs>
    </div>
  )
}
