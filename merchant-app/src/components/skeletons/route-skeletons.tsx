import type { ReactNode } from 'react'
import {
  SkeletonBar,
  SkeletonTabs,
  skeletonRootClass,
} from '@afterlead/ui'

import {
  CatalogWorkspaceSkeleton,
  ConfirmationQueueSkeleton,
  ExpeditionLotParcelsSkeleton,
  ExpeditionPageSkeleton,
  HomePageSkeleton,
  MyUpsellPointsSkeleton,
  OrdersPageSkeleton,
  SupervisionPageSkeleton,
  PosSellSkeleton,
  PurchasingWorkspaceSkeleton,
  ReturnsPageSkeleton,
  StockWorkspaceSkeleton,
  TabbedWorkspaceSkeleton,
  TablePageSkeleton,
  WmsDotationsSkeleton,
  WmsPreparationSkeleton,
  WmsReadyBagsSkeleton,
  WmsStationSkeleton,
  withPagePad,
} from '@/components/skeletons/page-skeletons'
import { PAGE_GUTTER_X, PAGE_SCROLL_PAD } from '@/lib/page-layout'
import { cn } from '@/lib/utils'
import { AnalyticsReportSkeleton } from '@/pages/analytics/analytics-ui'
import { FinanceSkeleton } from '@/pages/finance/finance-ui'
import { HrPageSkeleton } from '@/pages/hr/hr-ui'
import { SettingsPageSkeleton, SettingsTeamEditorSkeleton } from '@/pages/settings/settings-page-skeleton'

/**
 * What the main panel paints while a page's code is still on its way (cold boot / reload):
 * the page's own frame — header, tab bar, cards in their final positions — with skeleton bars
 * inside. Never an empty panel. In-app navigation never shows it (the previous page stays).
 */
export function RouteSkeleton({ pathname, search: _search }: { pathname: string; search: string }) {
  const path = pathname.replace(/\/+$/, '') || '/app'

  if (path === '/app') return <HomeRouteSkeleton />
  if (path === '/app/calendar') return <CalendarRouteSkeleton />
  if (path === '/app/orders/supervision') return <SupervisionPageSkeleton />
  if (path === '/app/orders') {
    const tab = new URLSearchParams(_search).get('tab')
    if (tab === 'supervision') return <SupervisionPageSkeleton />
    return <OrdersPageSkeleton />
  }
  if (path === '/app/orders/confirmation') return <ConfirmationQueueSkeleton />
  if (path === '/app/orders/mes-points') return <MyUpsellPointsSkeleton />
  if (path === '/app/orders/expedition') return <ExpeditionPageSkeleton />
  if (path === '/app/orders/returns') return <ReturnsPageSkeleton />
  if (path.startsWith('/app/orders/expedition/')) return <ExpeditionLotParcelsSkeleton />
  if (path === '/app/analytics') return <AnalyticsRouteSkeleton />
  if (path === '/app/finance') return <FinanceRouteSkeleton />
  if (path === '/app/hr' || path.startsWith('/app/hr/')) return <HrRouteSkeleton />
  if (path.startsWith('/app/settings/equipe/teams/')) {
    return (
      <div className="px-7 py-6">
        <div className="w-full max-w-[1360px]">
          <SettingsTeamEditorSkeleton />
        </div>
      </div>
    )
  }
  if (path.startsWith('/app/settings')) {
    return (
      <div className="px-7 py-6">
        <div className="w-full max-w-[1360px]">
          <SettingsPageSkeleton variant="form" withTabs />
        </div>
      </div>
    )
  }
  if (path === '/app/wms/preparation') {
    return <PreparationRouteSkeleton />
  }
  if (path === '/app/wms/dotations' || path.startsWith('/app/wms/dotations/')) {
    return <WmsDotationsSkeleton />
  }
  if (path === '/app/wms/colis-prets') {
    return <WmsReadyBagsSkeleton />
  }
  if (path === '/app/wms/reception') {
    return <TabbedWorkspaceSkeleton tabs={3} body="station" />
  }
  if (path.startsWith('/app/wms/')) return withPagePad(<WmsStationSkeleton />)
  // Catalogue / Stock / Achats: page skeleton owns workspace padding (same as live page root).
  if (path === '/app/products') return <CatalogWorkspaceSkeleton />
  if (path === '/app/products/inventory') {
    const tab = new URLSearchParams(_search).get('tab')
    if (tab === 'mouvements' || tab === 'historique') {
      return <StockWorkspaceSkeleton body="movements" />
    }
    return <StockWorkspaceSkeleton body="inventory" />
  }
  if (path === '/app/products/movements') return <StockWorkspaceSkeleton body="movements" />
  if (path === '/app/products/achats') return <PurchasingWorkspaceSkeleton />
  if (path === '/app/products/sorties-internes') {
    return withPagePad(
      <TablePageSkeleton columnWidths={['88px', '1.4fr', '1fr', '88px', '96px']} />,
    )
  }
  if (path.startsWith('/app/pos')) return <PosRouteSkeleton />
  return withPagePad(<TablePageSkeleton />)
}

function Root({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div aria-busy="true" className={cn(skeletonRootClass, className)}>
      {children}
    </div>
  )
}

function withWmsPad(node: ReactNode) {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      {node}
    </div>
  )
}

/** Calendrier: same gutters as CalendarPage (`p-4 px-5 pb-5`, rail 252). */
function CalendarRouteSkeleton() {
  return (
    <div className="calendar-page flex h-full min-h-0 flex-1 overflow-hidden">
      <div className="flex min-h-0 min-w-0 flex-1 gap-4 p-4 px-5 pb-5">
        <aside className="hidden w-[252px] shrink-0 flex-col gap-3 md:flex">
          <div className="h-[34px] rounded-full bg-surface-secondary/60" />
          <div className="grid grid-cols-7 gap-1 rounded-[20px] border border-surface-border p-3">
            {Array.from({ length: 35 }).map((_, i) => (
              <div key={i} className="h-6 rounded bg-surface-secondary/40" />
            ))}
          </div>
          <SkeletonBar width={120} />
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonBar key={i} width={180} />
          ))}
        </aside>
        <Root className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[20px] border border-surface-border">
          <div className="flex h-12 items-center gap-2 border-b border-surface-border px-4">
            <SkeletonBar width={28} />
            <SkeletonBar width={28} />
            <SkeletonBar width={160} />
            <SkeletonBar width={88} className="ms-auto" />
          </div>
          <div className="grid flex-1 gap-1 p-3" style={{ gridTemplateColumns: '56px repeat(7, 1fr)' }}>
            {Array.from({ length: 8 * 10 }).map((_, i) => (
              <div key={i} className="h-7 rounded bg-surface-secondary/40" />
            ))}
          </div>
        </Root>
      </div>
    </div>
  )
}

/** Empty real control (outline), same size as the button it stands for. */
function Control({ className }: { className?: string }) {
  return <div className={cn('h-8 rounded-full border border-input', className)} />
}

/** Accueil: same root as HomePage (no outer p-4 — AppShell PAGE_SCROLL_PAD owns gutters). */
function HomeRouteSkeleton() {
  return (
    <section className="flex h-full min-h-0 w-full max-w-none flex-1 flex-col gap-4 overflow-x-hidden">
      <Root className="sticky top-0 z-20 -mx-4 border-b border-surface-border bg-surface-1/95 px-4 py-2 min-[768px]:-mx-5 min-[768px]:px-5 min-[1280px]:-mx-6 min-[1280px]:px-6 min-[1920px]:-mx-8 min-[1920px]:px-8">
        <div className="flex h-8 flex-nowrap items-center gap-2 overflow-hidden">
          <div className="flex shrink-0 items-center gap-6 px-3">
            {[72, 48, 56, 64, 80, 72].map((w, i) => (
              <SkeletonBar key={i} width={w} />
            ))}
          </div>
          <Control className="w-28 shrink-0" />
          <Control className="w-20 shrink-0" />
          <Control className="w-8 shrink-0" />
        </div>
      </Root>
      <HomePageSkeleton />
    </section>
  )
}

/** @deprecated Use OrdersPageSkeleton from page-skeletons (same component). */
export function OrdersRouteSkeleton() {
  return <OrdersPageSkeleton />
}

/** Tabbed workspace frame of Analytique / Finance (same padding as the real pages). */
function TabbedFrame({ tabs, children }: { tabs: number; children: ReactNode }) {
  return (
    <Root className="flex h-full min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      <SkeletonTabs count={tabs} />
      {children}
    </Root>
  )
}

function AnalyticsRouteSkeleton() {
  return (
    <div className={cn(skeletonRootClass, 'flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-surface-1')}>
      <div className={cn('w-full shrink-0 pt-4', PAGE_GUTTER_X)}>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <SkeletonBar width={128} className="h-7 rounded-full" />
          <SkeletonBar width={148} className="h-7 rounded-full" />
          <SkeletonBar width={96} className="h-7 rounded-full" />
          <SkeletonBar width={28} className="size-7 rounded-full" />
        </div>
      </div>
      <div className="flex min-h-0 w-full flex-1 flex-col pt-3">
        <div className={PAGE_GUTTER_X}>
          <SkeletonTabs count={10} />
        </div>
        <div className={cn('min-h-0 flex-1 overflow-y-auto overflow-x-hidden', PAGE_SCROLL_PAD)}>
          <AnalyticsReportSkeleton />
        </div>
      </div>
    </div>
  )
}

function FinanceRouteSkeleton() {
  return (
    <TabbedFrame tabs={6}>
      <div className="shrink-0 border-b border-neutral-200 px-1 pb-3 dark:border-neutral-800 sm:px-2">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="size-9 rounded-xl bg-neutral-100 dark:bg-neutral-800" />
            <SkeletonBar value width={160} />
          </div>
          <Control className="w-28" />
        </div>
      </div>
      <div className="w-full pt-3">
        <FinanceSkeleton />
      </div>
    </TabbedFrame>
  )
}

function HrRouteSkeleton() {
  return <HrPageSkeleton />
}

/** Préparation: bannière + onglets + corps page-shaped dès la première image. */
function PreparationRouteSkeleton() {
  return withWmsPad(<WmsPreparationSkeleton />)
}

/** POS: content-area skeleton only — never wraps the POS sidebar chrome. */
function PosRouteSkeleton() {
  return (
    <div
      className={cn(skeletonRootClass, 'flex min-h-0 flex-1 flex-col overflow-hidden [--skeleton-delay:0ms]')}
    >
      <PosSellSkeleton />
    </div>
  )
}
