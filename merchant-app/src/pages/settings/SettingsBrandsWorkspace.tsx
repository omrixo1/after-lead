import { Link, useSearchParams } from 'react-router-dom'

import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { CatalogSyncPage } from '@/pages/products/CatalogSyncPage'
import { StockSyncPage } from '@/pages/products/StockSyncPage'
import { SettingsAdvanced } from '@/pages/settings/settings-ui'
import { SettingsBoutiquesPage } from '@/pages/settings/SettingsBoutiquesPage'
import { SettingsSalesChannelsPage } from '@/pages/settings/SettingsSalesChannelsPage'

const MAIN_TABS = [
  { id: 'marques', key: 'settings.nav.brands' as MessageKey },
  { id: 'canaux', key: 'settings.channelsGroup.tab.salesChannels' as MessageKey },
] as const

const EXTRA_TAB_IDS = ['sync-stock', 'sync-catalogue'] as const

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
  const tabs = MAIN_TABS.map((x) => ({ id: x.id, label: t(x.key) }))
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {webhooksWarn ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-body-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {t('apps.flow.shopify.webhooksWarn')}
        </p>
      ) : null}
      <UrlTabs tabs={tabs} extraTabIds={EXTRA_TAB_IDS}>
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