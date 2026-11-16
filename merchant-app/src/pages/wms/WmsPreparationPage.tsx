import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { Settings2 } from 'lucide-react'

import { UrlTabs } from '@/components/layout/UrlTabs'
import { useAuth } from '@/auth/auth-context'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useQueryScope } from '@/lib/use-query-scope'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { WmsPackPage } from '@/pages/wms/WmsPackPage'
import { WmsPickPage } from '@/pages/wms/WmsPickPage'
import { WmsWaveBoard } from '@/pages/wms/WmsWaveBoard'
import { PrepackStockPanel } from '@/pages/wms/handouts/PrepackStockPanel'
import { WmsEtiquetagePanel } from '@/pages/wms/handouts/WmsEtiquetagePanel'
import { WmsHandoutsPage } from '@/pages/wms/handouts/WmsHandoutsPage'

const CLASSIC_TABS = ['vagues', 'commande-seule', 'colis-prets', 'emballage'] as const
const PARCEL_TABS = ['emballage', 'colis-prets', 'etiquetage'] as const

const TAB_LABEL: Record<(typeof CLASSIC_TABS)[number] | 'etiquetage', MessageKey> = {
  vagues: 'wmsWave.list',
  'commande-seule': 'wmsWave.fallback',
  'colis-prets': 'nav.tab.colis-prets',
  emballage: 'nav.tab.emballage',
  etiquetage: 'nav.tab.etiquetage',
}

/** Entrepôt › Préparation — classic waves/pack OR parcel Emballage / Colis prêts / Étiquetage. */
export function WmsPreparationPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const queryScope = useQueryScope()
  const { warehouseId } = useWmsWarehouse()
  const [params] = useSearchParams()
  const invQ = useInventorySettingsQuery(token, queryScope)
  const parcelOnly = invQ.data?.reservationMode === 'PARCEL_ONLY'
  const tabIds = parcelOnly ? PARCEL_TABS : CLASSIC_TABS
  const tabs = tabIds.map((id) => ({ id, label: t(TAB_LABEL[id]) }))

  // Legacy parcel-mode tab ids → new Emballage / Étiquetage home.
  const tab = params.get('tab')
  if (parcelOnly && (tab === 'vagues' || tab === 'commande-seule')) {
    return <Navigate to="/app/wms/preparation?tab=etiquetage" replace />
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      <div className="flex shrink-0 justify-end">
        <Link
          to="/app/settings/inventaire/entrepot"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-300 dark:hover:bg-white/10 dark:hover:text-neutral-50"
        >
          <Settings2 className="size-3.5" />
          {t('wmsWave.reservationSettings')}
        </Link>
      </div>
      <UrlTabs tabs={tabs}>
        {(active) => {
          if (parcelOnly) {
            if (active === 'emballage') return <WmsHandoutsPage embedded />
            if (active === 'colis-prets') return <PrepackStockPanel warehouseId={warehouseId} canManage />
            if (active === 'etiquetage') return <WmsEtiquetagePanel />
            return <WmsHandoutsPage embedded />
          }
          if (active === 'emballage') return <WmsPackPage />
          if (active === 'colis-prets') return <PrepackStockPanel warehouseId={warehouseId} canManage />
          if (active === 'commande-seule') return <WmsPickPage />
          return <WmsWaveBoard parcelOnly={false} />
        }}
      </UrlTabs>
    </div>
  )
}
