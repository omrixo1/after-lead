import { Navigate, useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { LayoutContentOutlet } from '@/components/layout/LayoutContentOutlet'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { useI18n } from '@/lib/i18n'
import { useQueryScope } from '@/lib/use-query-scope'
import {
  INVENTORY_STRUCTURE_TAB_IDS,
  inventoryHubTabId,
  inventoryHubTabsFor,
} from '@/pages/settings/settings-hub-tabs'
import { SettingsPageSkeleton } from '@/pages/settings/settings-page-skeleton'
import { SettingsHubPage } from '@/pages/settings/settings-ui'

/** Groupe « Stock & entrepôts » : onglets URL sur les sous-pages inventaire. */
export function InventoryGroupLayout() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { token } = useAuth()
  const scope = useQueryScope()
  const settingsQ = useInventorySettingsQuery(token, scope)
  const wmsEnabled = settingsQ.data?.wmsEnabled
  const tabs = inventoryHubTabsFor(wmsEnabled)
  const active = inventoryHubTabId(pathname)
  if (
    settingsQ.data &&
    !settingsQ.data.wmsEnabled &&
    (INVENTORY_STRUCTURE_TAB_IDS as readonly string[]).includes(active)
  ) {
    return <Navigate to="/app/settings/inventaire/entrepot" replace />
  }

  return (
    <SettingsHubPage
      title={t('settings.nav.stockHub')}
      subtitle={t('settings.inv.groupDesc')}
      tabs={tabs.map((tab) => ({ id: tab.id, label: t(tab.label) }))}
      tabValue={active}
      onTabChange={(id) => {
        const tab = tabs.find((x) => x.id === id)
        if (tab) void navigate(tab.to)
      }}
    >
      <LayoutContentOutlet fade="settings" fallback={<SettingsPageSkeleton variant="form" withHeader={false} />} />
    </SettingsHubPage>
  )
}
