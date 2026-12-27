import { Navigate, useSearchParams } from 'react-router-dom'

import { UrlTabs } from '@/components/layout/UrlTabs'
import { NoActiveCarrierBanner } from '@/components/livreur/NoActiveCarrierBanner'
import { SenderAddressBanner } from '@/components/sender/SenderAddressBanner'
import { OverdueHandoutsBanner } from '@/components/wms/OverdueHandoutsBanner'
import { useAuth } from '@/auth/auth-context'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { useI18n } from '@/lib/i18n'
import { PREP_CLASSIC_TABS } from '@/lib/nav-config'
import { useQueryScope } from '@/lib/use-query-scope'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { WmsPackPage } from '@/pages/wms/WmsPackPage'
import { WmsPickPage } from '@/pages/wms/WmsPickPage'
import { WmsToLabelPage } from '@/pages/wms/WmsToLabelPage'
import { WmsWaveBoard } from '@/pages/wms/WmsWaveBoard'
import { PrepackStockPanel } from '@/pages/wms/handouts/PrepackStockPanel'
import { WmsPreparationSkeleton } from '@/components/skeletons/page-skeletons'
import { UnreleasedOrdersPanel } from '@/pages/wms/UnreleasedOrdersPanel'

const CLASSIC_TABS = PREP_CLASSIC_TABS

/** Entrepôt › Préparation (classic) or À étiqueter (PARCEL_ONLY). */
export function WmsPreparationPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const queryScope = useQueryScope()
  const { warehouseId } = useWmsWarehouse()
  const [params] = useSearchParams()
  const invQ = useInventorySettingsQuery(token, queryScope)
  const settingsPending = invQ.isPending && !invQ.data
  const parcelOnly = invQ.data?.reservationMode === 'PARCEL_ONLY'
  const tabs = CLASSIC_TABS.map((tab) => ({ id: tab.id, label: t(tab.labelKey) }))

  const tab = settingsPending ? null : params.get('tab')
  if (!settingsPending && tab === 'etiquetage') return <Navigate to="/app/orders/expedition" replace />
  if (!settingsPending && parcelOnly && tab === 'colis-prets') {
    return <Navigate to="/app/wms/colis-prets" replace />
  }
  if (!settingsPending && parcelOnly && (tab === 'emballage' || tab === 'vagues' || tab === 'commande-seule')) {
    return <Navigate to={tab === 'emballage' ? '/app/wms/dotations' : '/app/wms/preparation'} replace />
  }

  if (settingsPending) {
    return <WmsPreparationSkeleton tabs={4} />
  }
  if (parcelOnly) return <WmsToLabelPage />

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      <SenderAddressBanner />
      <NoActiveCarrierBanner />
      <OverdueHandoutsBanner warehouseId={warehouseId} inline />
      <UnreleasedOrdersPanel />
      <UrlTabs tabs={tabs}>
        {(active) => {
          if (active === 'emballage') return <WmsPackPage />
          if (active === 'colis-prets') return <PrepackStockPanel warehouseId={warehouseId} canManage />
          if (active === 'commande-seule') return <WmsPickPage />
          return <WmsWaveBoard parcelOnly={false} />
        }}
      </UrlTabs>
    </div>
  )
}
