import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { CatalogSyncPage } from '@/pages/products/CatalogSyncPage'
import { StockSyncPage } from '@/pages/products/StockSyncPage'
import { SettingsBoutiquesPage } from '@/pages/settings/SettingsBoutiquesPage'
import { SettingsIntegrationsConnectionsPage } from '@/pages/settings/SettingsIntegrationsConnectionsPage'
import { SettingsSalesChannelsPage } from '@/pages/settings/SettingsSalesChannelsPage'

const TABS = [
  { id: 'marques', key: 'settings.nav.brands' as MessageKey },
  { id: 'canaux', key: 'settings.channelsGroup.tab.salesChannels' as MessageKey },
  { id: 'connexions', key: 'settings.integrationsGroup.tab.connections' as MessageKey },
  { id: 'sync-stock', key: 'nav.products.stockSync' as MessageKey },
  { id: 'sync-catalogue', key: 'nav.products.catalogSync' as MessageKey },
] as const

export function SettingsBrandsWorkspace() {
  const { t } = useI18n()
  const tabs = TABS.map((x) => ({ id: x.id, label: t(x.key) }))
  return (
    <UrlTabs tabs={tabs} listClassName="flex-wrap">
      {(tab) => {
        if (tab === 'canaux') return <SettingsSalesChannelsPage />
        if (tab === 'connexions') return <SettingsIntegrationsConnectionsPage />
        if (tab === 'sync-stock') return <StockSyncPage />
        if (tab === 'sync-catalogue') return <CatalogSyncPage />
        return <SettingsBoutiquesPage />
      }}
    </UrlTabs>
  )
}
