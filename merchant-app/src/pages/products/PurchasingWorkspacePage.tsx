import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n } from '@/lib/i18n'
import { PURCHASING_TABS } from '@/lib/nav-config'
import { PurchaseOrdersPage, SuppliersPage } from '@/pages/products/ProcurementPages'

/** Produits › Achats — suppliers · purchase orders. */
export function PurchasingWorkspacePage() {
  const { t } = useI18n()
  const tabs = PURCHASING_TABS.map((tab) => ({ id: tab.id, label: t(tab.labelKey) }))

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      <UrlTabs tabs={tabs} className="min-h-0 flex-1 gap-3">
        {(tab) => (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {tab === 'bons' ? <PurchaseOrdersPage /> : <SuppliersPage />}
          </div>
        )}
      </UrlTabs>
    </div>
  )
}
