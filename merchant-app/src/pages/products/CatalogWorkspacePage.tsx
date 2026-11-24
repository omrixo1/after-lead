import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PackageCheck } from 'lucide-react'
import { toast } from '@afterlead/ui'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { UrlTabs } from '@/components/layout/UrlTabs'
import { dt } from '@/components/data-table'
import { Button } from '@/components/ui/button'
import { CATALOG_SYNCED_EVENT } from '@/lib/catalog-events'
import { fetchOfferCandidateCount } from '@/lib/inventory-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useWmsWarehouse } from '@/lib/use-wms-warehouse'
import { cn } from '@/lib/utils'
import { CatalogSyncPage } from '@/pages/products/CatalogSyncPage'
import { CategoriesPage } from '@/pages/products/CategoriesPage'
import { PacksPage } from '@/pages/products/PacksPage'
import { ProductsPage } from '@/pages/products/ProductsPage'
import { QuantityOffersReviewPage } from '@/pages/products/QuantityOffersReviewPage'
import { PackTemplatesPanel } from '@/pages/wms/handouts/PackTemplatesPanel'

const TABS = ['produits', 'packs', 'categories', 'a-lier', 'offres', 'modeles'] as const

/** Produits › Catalogue — products · packs · categories · unmapped · quantity offers · pack templates. */
export function CatalogWorkspacePage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const canManage = canManageApps(user)
  const { warehouseId } = useWmsWarehouse()
  const [, setParams] = useSearchParams()
  const [candidates, setCandidates] = useState(0)
  const tRef = useRef(t)
  tRef.current = t

  const refreshCandidates = useCallback(async (): Promise<number> => {
    if (!token) return 0
    try {
      const res = await fetchOfferCandidateCount(token)
      setCandidates(res.total)
      return res.total
    } catch {
      return 0
    }
  }, [token])

  useEffect(() => {
    void refreshCandidates()
  }, [refreshCandidates])

  // After a Shopify / WooCommerce sync: tell the merchant when new quantity-offer candidates appeared.
  useEffect(() => {
    const onSynced = () => {
      void refreshCandidates().then((count) => {
        if (count <= 0) return
        toast.info(tRef.current('qcand.syncToast', { count }), {
          action: { label: tRef.current('qcand.banner.cta'), onClick: () => setParams({ tab: 'offres' }) },
        })
      })
    }
    window.addEventListener(CATALOG_SYNCED_EVENT, onSynced)
    return () => window.removeEventListener(CATALOG_SYNCED_EVENT, onSynced)
  }, [refreshCandidates, setParams])

  const tabs = TABS.map((id) => ({
    id,
    label: t(`nav.tab.${id}` as MessageKey),
    ...(id === 'offres' && candidates > 0 ? { count: candidates } : {}),
  }))

  const banner = candidates > 0 ? (
    <div
      className={cn(
        'mb-3 flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-[12px] text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200',
      )}
    >
      <p className="flex min-w-0 items-center gap-2">
        <PackageCheck className="size-3.5 shrink-0" />
        <span className={dt.nums}>{t('qcand.banner', { count: candidates })}</span>
      </p>
      <Button type="button" size="sm" variant="secondary" onClick={() => setParams({ tab: 'offres' })}>
        {t('qcand.banner.cta')}
      </Button>
    </div>
  ) : null

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      <UrlTabs tabs={tabs}>
        {(tab) => {
          if (tab === 'packs') return <PacksPage />
          if (tab === 'categories') return <CategoriesPage />
          if (tab === 'a-lier')
            return (
              <>
                {banner}
                <CatalogSyncPage />
              </>
            )
          if (tab === 'offres' && token) {
            return (
              <QuantityOffersReviewPage token={token} canManage={canManage} onChanged={() => void refreshCandidates()} />
            )
          }
          if (tab === 'modeles') return <PackTemplatesPanel warehouseId={warehouseId} />
          return (
            <>
              {banner}
              <ProductsPage />
            </>
          )
        }}
      </UrlTabs>
    </div>
  )
}
