import { PageHeader } from '@afterlead/ui'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'

import { ParcelModeChip } from './ParcelModeChip'
import { PrepackStockPanel } from './handouts/PrepackStockPanel'

/** Entrepôt › Colis prêts (PARCEL_ONLY). */
export function WmsReadyBagsPage() {
  const { t } = useI18n()
  const { user } = useAuth()
  const { warehouseId } = useWmsWarehouse()
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3 overflow-auto bg-surface-1 p-3 sm:p-4">
      <PageHeader title={t('parcelMode.readyBags.title')} help={t('parcelMode.readyBags.help')} meta={<ParcelModeChip />} className="mb-0" />
      <PrepackStockPanel warehouseId={warehouseId} canManage={canManageApps(user)} showToPack />
    </div>
  )
}
