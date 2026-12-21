import { Navigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n } from '@/lib/i18n'
import { STOCK_PAGE_TABS } from '@/lib/nav-config'
import { useMyAccess } from '@/lib/use-my-access'
import { InventoryPage } from '@/pages/products/InventoryPage'
import { MovementsPage } from '@/pages/products/MovementsPage'
import { legacyStockTab } from '@/pages/products/stock-tabs'

/** Produits › Stock — available · movements · counts · damaged (the one stock page). */
export function StockWorkspacePage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const { can } = useMyAccess(token)
  const [params] = useSearchParams()

  const legacy = legacyStockTab(params)
  if (legacy === 'warehouses') return <Navigate to="/app/settings/inventaire/entrepots" replace />
  if (legacy) {
    const next = new URLSearchParams(params)
    next.delete('vue')
    next.set('tab', legacy)
    return <Navigate to={`/app/products/inventory?${next.toString()}`} replace />
  }

  const canView = can('inventory.view') || user?.membershipRole === 'PREPARATEUR'
  const canCount = can('wms.counts') || can('inventory.adjust') || user?.membershipRole === 'PREPARATEUR'
  const visible = STOCK_PAGE_TABS.filter((tab) => (tab.id === 'comptage' ? canCount : canView))
  const tabs = (visible.length ? visible : STOCK_PAGE_TABS).map((tab) => ({
    id: tab.id,
    label: t(tab.labelKey),
  }))

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-surface-1 px-3 pt-3 sm:px-4 sm:pt-4">
      <UrlTabs tabs={tabs} className="min-h-0 flex-1 gap-3">
        {(active) => {
          if (active === 'mouvements') return <MovementsPage />
          if (active === 'comptage') return <InventoryPage key="counts" mode="counts" />
          if (active === 'endommage') return <InventoryPage key="damaged" mode="damaged" />
          return <InventoryPage key="inventory" />
        }}
      </UrlTabs>
    </div>
  )
}
