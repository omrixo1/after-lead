import { LocationsPage } from '@/pages/products/LocationsPage'
import { useI18n } from '@/lib/i18n'
import { SettingsSection } from '@/pages/settings/settings-ui'

/** Stock & entrepôts › Entrepôts/Zones — warehouse list embedded under the inventaire hub tabs. */
export function SettingsWarehousesPage() {
  const { t } = useI18n()
  return (
    <SettingsSection span="2" title={t('settings.inv.tab.warehouses')} description={t('products.locations.subtitle')}>
      <LocationsPage embedded />
    </SettingsSection>
  )
}
