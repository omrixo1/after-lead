import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { PackageCheck, TriangleAlert } from 'lucide-react'
import { toast } from '@afterlead/ui'

import { canManageApps } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { UrlTabs } from '@/components/layout/UrlTabs'
import { dt } from '@/components/data-table'
import { Button } from '@/components/ui/button'
import { CATALOG_SYNCED_EVENT } from '@/lib/catalog-events'
import { fetchOfferCandidateCount } from '@/lib/inventory-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useQueryScope } from '@/lib/use-query-scope'
import { useSkuConflictCountQuery } from '@/lib/stock-queries'
import { cn } from '@/lib/utils'
import {
  CatalogHeaderActionsSlot,
  CatalogHeaderCountSlot,
} from '@/pages/products/products-ui'
import { CatalogSyncPage } from '@/pages/products/CatalogSyncPage'
import { CategoriesPage } from '@/pages/products/CategoriesPage'
import { PacksPage } from '@/pages/products/PacksPage'
import { ProductsPage } from '@/pages/products/ProductsPage'
import { QuantityOffersReviewPage } from '@/pages/products/QuantityOffersReviewPage'
import { SkuConflictsPage } from '@/pages/products/SkuConflictsPage'

const TABS = ['produits', 'packs', 'categories', 'a-lier', 'offres', 'conflits'] as const

/** Produits › Catalogue — products · kits · categories · unmapped · quantity offers · SKU conflicts. */
export function CatalogWorkspacePage() {
  const { t } = useI18n()
  const { token, user } = useAuth()
  const queryScope = useQueryScope()
  const skuConflictCountQ = useSkuConflictCountQuery(token, queryScope)
  const canManage = canManageApps(user)
  const [params, setParams] = useSearchParams()
  const [candidates, setCandidates] = useState(0)
  // Offers tab: candidates, ignored candidates (to reset them) or already-converted offer variants.
  const [offersTabVisible, setOffersTabVisible] = useState(false)
  const skuConflicts = skuConflictCountQ.data ?? 0
  const [headerCountSlot, setHeaderCountSlot] = useState<HTMLElement | null>(null)
  const [headerActionsSlot, setHeaderActionsSlot] = useState<HTMLElement | null>(null)
  const tRef = useRef(t)
  tRef.current = t

  const refreshCandidates = useCallback(async (): Promise<number> => {
    if (!token) return 0
    try {
      const res = await fetchOfferCandidateCount(token)
      setCandidates(res.total)
      setOffersTabVisible(res.total > 0 || res.ignored > 0 || res.existing > 0)
      return res.total
    } catch {
      return 0
    }
  }, [token])

  const refreshConflicts = useCallback(async (): Promise<number> => {
    const res = await skuConflictCountQ.refetch()
    return res.data ?? 0
  }, [skuConflictCountQ])

  const refreshAll = useCallback(() => Promise.all([refreshCandidates(), refreshConflicts()]), [refreshCandidates, refreshConflicts])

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
    const onSyncedConflicts = () => {
      void refreshConflicts().then((count) => {
        if (count <= 0) return
        toast.info(tRef.current('skuc.syncToast', { count }), {
          action: { label: tRef.current('skuc.banner.cta'), onClick: () => setParams({ tab: 'conflits' }) },
        })
      })
    }
    window.addEventListener(CATALOG_SYNCED_EVENT, onSynced)
    window.addEventListener(CATALOG_SYNCED_EVENT, onSyncedConflicts)
    return () => {
      window.removeEventListener(CATALOG_SYNCED_EVENT, onSynced)
      window.removeEventListener(CATALOG_SYNCED_EVENT, onSyncedConflicts)
    }
  }, [refreshCandidates, refreshConflicts, setParams])

  // Bag templates moved to Warehouse › Preparation › Ready parcels.
  if (params.get('tab') === 'modeles') return <Navigate to="/app/wms/preparation?tab=colis-prets" replace />

  // No empty tabs: offers / SKU conflicts only appear when there is something to review or manage.
  const tabs = TABS.filter((id) => (id === 'offres' ? offersTabVisible : id === 'conflits' ? skuConflicts > 0 : true)).map(
    (id) => ({
      id,
      label: t(`nav.tab.${id}` as MessageKey),
      ...(id === 'offres' && candidates > 0 ? { count: candidates } : {}),
      ...(id === 'conflits' && skuConflicts > 0 ? { count: skuConflicts } : {}),
    }),
  )

  const conflictBanner = skuConflicts > 0 ? (
    <div
      className={cn(
        'mb-3 flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-body-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200',
      )}
    >
      <p className="flex min-w-0 items-center gap-2">
        <TriangleAlert className="size-3.5 shrink-0" />
        <span className={dt.nums}>{t('skuc.banner', { count: skuConflicts })}</span>
      </p>
      <Button type="button" size="sm" variant="secondary" onClick={() => setParams({ tab: 'conflits' })}>
        {t('skuc.banner.cta')}
      </Button>
    </div>
  ) : null

  const offersBanner = candidates > 0 ? (
    <div
      className={cn(
        'mb-3 flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-body-sm text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200',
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
  const banner = (
    <>
      {conflictBanner}
      {offersBanner}
    </>
  )

  const panel = (tab: string): ReactNode => {
    if (tab === 'packs') return <PacksPage />
    if (tab === 'categories') return <CategoriesPage />
    if (tab === 'a-lier')
      return (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {banner}
          <CatalogSyncPage />
        </div>
      )
    if (tab === 'offres' && token) {
      return <QuantityOffersReviewPage token={token} canManage={canManage} onChanged={() => void refreshAll()} />
    }
    if (tab === 'conflits' && token) {
      return <SkuConflictsPage token={token} canManage={canManage} onChanged={() => void refreshAll()} />
    }
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {banner}
        <ProductsPage />
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-surface-1 px-3 pt-3 sm:px-4 sm:pt-4">
      <div
        data-skeleton-block="header"
        className="mb-3 flex h-9 shrink-0 items-center justify-between gap-3"
      >
        <div className="flex min-w-0 items-baseline gap-2">
          <h1 className={cn('shrink-0 text-page-title', dt.primary)}>{t('productsUi.title')}</h1>
          <div ref={setHeaderCountSlot} className={cn('text-body-sm', dt.secondary, dt.nums, 'empty:hidden')} />
        </div>
        <div ref={setHeaderActionsSlot} className="flex shrink-0 items-center gap-1.5 empty:hidden" />
      </div>
      <CatalogHeaderCountSlot.Provider value={headerCountSlot}>
        <CatalogHeaderActionsSlot.Provider value={headerActionsSlot}>
          <UrlTabs tabs={tabs} className="min-h-0 flex-1 gap-3" ariaLabel={t('productsUi.title')}>
            {(tab) => panel(tab)}
          </UrlTabs>
        </CatalogHeaderActionsSlot.Provider>
      </CatalogHeaderCountSlot.Provider>
    </div>
  )
}
