import { Outlet } from 'react-router-dom'

import { useI18n } from '@/lib/i18n'
import { SettingsPageHeader, sx } from '@/pages/settings/settings-ui'

/** Groupe « Inventaire & WMS » : Source · Règles de stock · Alertes · Entrepôt · Codes d’emplacement. */
export function InventoryGroupLayout() {
  const { t } = useI18n()
  return (
    <div className={sx.page}>
      <SettingsPageHeader title={t('settings.nav.inventory')} description={t('settings.inv.groupDesc')} />
      <Outlet />
    </div>
  )
}
