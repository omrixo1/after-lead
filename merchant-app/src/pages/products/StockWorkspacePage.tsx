import { Navigate, useSearchParams } from 'react-router-dom'

import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { InventoryPage } from '@/pages/products/InventoryPage'
import { LocationsPage } from '@/pages/products/LocationsPage'
import { MovementsPage } from '@/pages/products/MovementsPage'

const TABS = ['disponible', 'historique', 'emplacements', 'endommage'] as const

/** Produits › Stock — available · movements · locations · QC/damaged. */
export function StockWorkspacePage() {
  const { t } = useI18n()
  const [params] = useSearchParams()
  const tabs = TABS.map((id) => ({ id, label: t(`nav.tab.${id}` as MessageKey) }))
  const tab = TABS.includes(params.get('tab') as (typeof TABS)[number])
    ? (params.get('tab') as (typeof TABS)[number])
    : 'disponible'

  // InventoryPage already keys QC view off `?vue=qc`.
  if (tab === 'endommage' && params.get('vue') !== 'qc') {
    const next = new URLSearchParams(params)
    next.set('tab', 'endommage')
    next.set('vue', 'qc')
    return <Navigate to={`/app/products/inventory?${next.toString()}`} replace />
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      <UrlTabs tabs={tabs}>
        {(active) => {
          if (active === 'historique') return <MovementsPage />
          if (active === 'emplacements') return <LocationsPage />
          return <InventoryPage />
        }}
      </UrlTabs>
    </div>
  )
}
