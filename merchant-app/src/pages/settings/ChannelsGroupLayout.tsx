import { useNavigate, useLocation } from 'react-router-dom'

import { LayoutContentOutlet } from '@/components/layout/LayoutContentOutlet'
import { useI18n } from '@/lib/i18n'
import { SettingsPageSkeleton } from '@/pages/settings/settings-page-skeleton'
import { SettingsHubPage } from '@/pages/settings/settings-ui'

const TABS = [
  { id: 'boutiques', to: '/app/settings/canaux', label: 'channelsUi.tab.shops' as const },
  {
    id: 'canaux-vente',
    to: '/app/settings/canaux/canaux-vente',
    label: 'channelsUi.tab.salesChannels' as const,
  },
] as const

/** Groupe « Canaux » : Boutiques (marques) · Canaux de vente. */
export function ChannelsGroupLayout() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const active = pathname.includes('/canaux-vente') ? 'canaux-vente' : 'boutiques'

  return (
    <SettingsHubPage
      title={t('channelsUi.title')}
      subtitle={t('channelsUi.description')}
      tabs={TABS.map((tab) => ({ id: tab.id, label: t(tab.label) }))}
      tabValue={active}
      onTabChange={(id) => {
        const tab = TABS.find((x) => x.id === id)
        if (tab) void navigate(tab.to)
      }}
    >
      <LayoutContentOutlet fade="settings" fallback={<SettingsPageSkeleton variant="form" withHeader={false} />} />
    </SettingsHubPage>
  )
}
