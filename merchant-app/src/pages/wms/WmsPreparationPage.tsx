import { Navigate, useSearchParams } from 'react-router-dom'

import { UrlTabs } from '@/components/layout/UrlTabs'
import { OverdueHandoutsBanner } from '@/components/wms/OverdueHandoutsBanner'
import { useAuth } from '@/auth/auth-context'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useQueryScope } from '@/lib/use-query-scope'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { WmsPackPage } from '@/pages/wms/WmsPackPage'
import { WmsPickPage } from '@/pages/wms/WmsPickPage'
import { WmsWaveBoard } from '@/pages/wms/WmsWaveBoard'
import { PrepackStockPanel } from '@/pages/wms/handouts/PrepackStockPanel'
import { WmsHandoutsPage } from '@/pages/wms/handouts/WmsHandoutsPage'
import { WmsPreparationSkeleton } from '@/components/skeletons/page-skeletons'

const CLASSIC_TABS = ['vagues', 'commande-seule', 'colis-prets', 'emballage'] as const
const PARCEL_TABS = ['emballage', 'colis-prets'] as const

const TAB_LABEL: Record<(typeof CLASSIC_TABS)[number], MessageKey> = {
  vagues: 'wmsWave.list',
  'commande-seule': 'wmsWave.fallback',
  'colis-prets': 'nav.tab.colis-prets',
  emballage: 'nav.tab.emballage',
}

/** Entrepôt › Préparation — classic waves/pack OR parcel Emballage / Colis prêts (labels are printed on Expédition › Expédier). */
export function WmsPreparationPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const queryScope = useQueryScope()
  const { warehouseId } = useWmsWarehouse()
  const [params] = useSearchParams()
  const invQ = useInventorySettingsQuery(token, queryScope)
  const settingsPending = invQ.isPending
  const parcelOnly = invQ.data?.reservationMode === 'PARCEL_ONLY'
  const tabIds = parcelOnly ? PARCEL_TABS : CLASSIC_TABS
  const tabs = tabIds.map((id) => ({ id, label: t(TAB_LABEL[id]) }))

  const tab = settingsPending ? null : params.get('tab')
  if (!settingsPending && tab === 'etiquetage') return <Navigate to="/app/orders/expedition" replace />
  if (!settingsPending && parcelOnly && (tab === 'vagues' || tab === 'commande-seule')) {
    return <Navigate to="/app/wms/preparation?tab=emballage" replace />
  }

  const emballageTab = !tab || tab === 'emballage'
  // Emballage shows its own slim overdue notice on the page; keep the banner for other tabs / classic.
  const showOverdueBanner = !settingsPending && !(parcelOnly && emballageTab)

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      {settingsPending ? (
        // Default Emballage frame (2 tabs); classic tenants swap after settings without a second body phase.
        <WmsPreparationSkeleton banner={false} tabs={2} />
      ) : (
        <>
          {showOverdueBanner ? <OverdueHandoutsBanner warehouseId={warehouseId} inline /> : null}
          <UrlTabs tabs={tabs}>
            {(active) => {
              if (parcelOnly) {
                if (active === 'emballage') return <WmsHandoutsPage embedded />
                if (active === 'colis-prets') {
                  return <PrepackStockPanel warehouseId={warehouseId} canManage showToPack />
                }
                return <WmsHandoutsPage embedded />
              }
              if (active === 'emballage') return <WmsPackPage />
              if (active === 'colis-prets') return <PrepackStockPanel warehouseId={warehouseId} canManage />
              if (active === 'commande-seule') return <WmsPickPage />
              return <WmsWaveBoard parcelOnly={false} />
            }}
          </UrlTabs>
        </>
      )}
    </div>
  )
}
