import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { CatalogSyncPage } from '@/pages/products/CatalogSyncPage'
import { CategoriesPage } from '@/pages/products/CategoriesPage'
import { ProductsPage } from '@/pages/products/ProductsPage'
import { PackTemplatesPanel } from '@/pages/wms/handouts/PackTemplatesPanel'

const TABS = ['produits', 'categories', 'a-lier', 'modeles'] as const

/** Produits › Catalogue — products · categories · unmapped · pack templates. */
export function CatalogWorkspacePage() {
  const { t } = useI18n()
  const { warehouseId } = useWmsWarehouse()
  const tabs = TABS.map((id) => ({ id, label: t(`nav.tab.${id}` as MessageKey) }))

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      <UrlTabs tabs={tabs}>
        {(tab) => {
          if (tab === 'categories') return <CategoriesPage />
          if (tab === 'a-lier') return <CatalogSyncPage />
          if (tab === 'modeles') return <PackTemplatesPanel warehouseId={warehouseId} />
          return <ProductsPage />
        }}
      </UrlTabs>
    </div>
  )
}
