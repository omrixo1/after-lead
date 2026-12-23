import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AnimatedTabs } from '@afterlead/ui'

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
import { SettingsPageHeader, sx } from '@/pages/settings/settings-ui'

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
  // Locations off: the structure tabs are gone, so a direct link to one lands on the Warehouse tab.
  if (
    settingsQ.data &&
    !settingsQ.data.wmsEnabled &&
    (INVENTORY_STRUCTURE_TAB_IDS as readonly string[]).includes(active)
  ) {
    return <Navigate to="/app/settings/inventaire/entrepot" replace />
  }

  return (
    <div className={sx.page}>
      <SettingsPageHeader title={t('settings.nav.stockHub')} description={t('settings.inv.groupDesc')} />
      <AnimatedTabs
        variant="underline"
        ariaLabel={t('settings.nav.stockHub')}
        className="mb-6"
        items={tabs.map((tab) => ({ id: tab.id, label: t(tab.label) }))}
        value={active}
        onChange={(id) => {
          const tab = tabs.find((x) => x.id === id)
          if (tab) void navigate(tab.to)
        }}
      />
      <LayoutContentOutlet fade="settings" fallback={<SettingsPageSkeleton variant="inventory" withHeader={false} />} />
    </div>
  )
}
