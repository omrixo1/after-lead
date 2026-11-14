import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { WmsPackPage } from '@/pages/wms/WmsPackPage'
import { WmsPickPage } from '@/pages/wms/WmsPickPage'
import { WmsWaveBoard } from '@/pages/wms/WmsWaveBoard'
import { PrepackStockPanel } from '@/pages/wms/handouts/PrepackStockPanel'

const TABS = ['vagues', 'commande-seule', 'colis-prets', 'emballage'] as const

const TAB_LABEL: Record<(typeof TABS)[number], MessageKey> = {
  vagues: 'wmsWave.list',
  'commande-seule': 'wmsWave.fallback',
  'colis-prets': 'nav.tab.colis-prets',
  emballage: 'nav.tab.emballage',
}

/** Entrepôt › Préparation — wave board · single-order fallback · ready parcels · pack. */
export function WmsPreparationPage() {
  const { t } = useI18n()
  const { warehouseId } = useWmsWarehouse()
  const tabs = TABS.map((id) => ({ id, label: t(TAB_LABEL[id]) }))

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      <UrlTabs tabs={tabs}>
        {(tab) => {
          if (tab === 'emballage') return <WmsPackPage />
          if (tab === 'colis-prets') return <PrepackStockPanel warehouseId={warehouseId} canManage />
          if (tab === 'commande-seule') return <WmsPickPage />
          return <WmsWaveBoard />
        }}
      </UrlTabs>
    </div>
  )
}
