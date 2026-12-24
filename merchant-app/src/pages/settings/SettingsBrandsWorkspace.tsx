import { Link, useSearchParams } from 'react-router-dom'

import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n } from '@/lib/i18n'
import { SETTINGS_BRANDS_TABS } from '@/lib/nav-config'
import { CatalogSyncPage } from '@/pages/products/CatalogSyncPage'
import { StockSyncPage } from '@/pages/products/StockSyncPage'
import { SettingsAdvanced, SettingsPageHeader, sx } from '@/pages/settings/settings-ui'
import { SettingsBoutiquesPage } from '@/pages/settings/SettingsBoutiquesPage'
import { SettingsSalesChannelsPage } from '@/pages/settings/SettingsSalesChannelsPage'

const MAIN_TABS = SETTINGS_BRANDS_TABS.filter((tab) => tab.id === 'marques' || tab.id === 'canaux')
const EXTRA_TAB_IDS = SETTINGS_BRANDS_TABS.filter((tab) => tab.id === 'sync-stock' || tab.id === 'sync-catalogue').map(
  (tab) => tab.id,
)

function BrandsMarquesTab() {
  const { t } = useI18n()
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <SettingsBoutiquesPage />
      <SettingsAdvanced>
        <div className="flex flex-col gap-2">
          <Link
            to="?tab=sync-stock"
            className="text-button text-neutral-800 underline-offset-2 hover:underline dark:text-neutral-100"
          >
            {t('nav.products.stockSync')}
          </Link>
          <Link
            to="?tab=sync-catalogue"
            className="text-button text-neutral-800 underline-offset-2 hover:underline dark:text-neutral-100"
          >
            {t('nav.products.catalogSync')}
          </Link>
        </div>
      </SettingsAdvanced>
    </div>
  )
}

export function SettingsBrandsWorkspace() {
  const { t } = useI18n()
  const [searchParams] = useSearchParams()
  const webhooksWarn = searchParams.get('webhooks') === 'warn'
  const tabs = MAIN_TABS.map((x) => ({ id: x.id, label: t(x.labelKey) }))
  return (
    <div className={sx.page}>
      {webhooksWarn ? (
        <p className="mb-4 rounded-[10px] bg-amber-50 px-3 py-2 text-body-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {t('apps.flow.shopify.webhooksWarn')}
        </p>
      ) : null}
      <UrlTabs
        tabs={tabs}
        extraTabIds={EXTRA_TAB_IDS}
        variant="track"
        header={<SettingsPageHeader title={t('settings.nav.brands')} subtitle={t('channelsUi.description')} />}
      >
        {(tab) => {
          if (tab === 'canaux') return <SettingsSalesChannelsPage />
          if (tab === 'sync-stock') return <StockSyncPage />
          if (tab === 'sync-catalogue') return <CatalogSyncPage />
          return <BrandsMarquesTab />
        }}
      </UrlTabs>
    </div>
  )
}