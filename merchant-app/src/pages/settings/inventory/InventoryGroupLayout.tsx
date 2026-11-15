import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { AnimatedTabs } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'
import { INVENTORY_HUB_TABS, inventoryHubTabId } from '@/pages/settings/settings-hub-tabs'
import { SettingsPageHeader, sx } from '@/pages/settings/settings-ui'

/** Groupe « Stock & entrepôts » : onglets URL sur les sous-pages inventaire. */
export function InventoryGroupLayout() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const active = inventoryHubTabId(pathname)

  return (
    <div className={sx.page}>
      <SettingsPageHeader title={t('settings.nav.stockHub')} description={t('settings.inv.groupDesc')} />
      <AnimatedTabs
        variant="underline"
        ariaLabel={t('settings.nav.stockHub')}
        className="mb-6"
        items={INVENTORY_HUB_TABS.map((tab) => ({ id: tab.id, label: t(tab.label) }))}
        value={active}
        onChange={(id) => {
          const tab = INVENTORY_HUB_TABS.find((x) => x.id === id)
          if (tab) void navigate(tab.to)
        }}
      />
      <Outlet />
    </div>
  )
}
