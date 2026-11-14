import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { WmsPackPage } from '@/pages/wms/WmsPackPage'
import { WmsPickPage } from '@/pages/wms/WmsPickPage'
import { PrepackStockPanel } from '@/pages/wms/handouts/PrepackStockPanel'

const TABS = ['a-preparer', 'colis-prets', 'emballage'] as const

/** Entrepôt › Préparation — pick · ready parcels · pack. */
export function WmsPreparationPage() {
  const { t } = useI18n()
  const { warehouseId } = useWmsWarehouse()
  const tabs = TABS.map((id) => ({ id, label: t(`nav.tab.${id}` as MessageKey) }))

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      <UrlTabs tabs={tabs}>
        {(tab) => {
          if (tab === 'emballage') return <WmsPackPage />
          if (tab === 'colis-prets') return <PrepackStockPanel warehouseId={warehouseId} canManage />
          return <WmsPickPage />
        }}
      </UrlTabs>
    </div>
  )
}
