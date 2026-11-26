import {
  BarChart3,
  CircleCheck,
  ClipboardList,
  House,
  MapPin,
  Package,
  RefreshCw,
  ScanBarcode,
  Settings,
  ShoppingCart,
  Store,
  Truck,
  Undo2,
  Wallet,
  Warehouse,
} from 'lucide-react'
import { useLocation } from 'react-router-dom'

import { AskAiTopbarButton } from '@/components/ask-ai/ask-ai-panel'
import { shopifyFont } from '@/components/layout/shell-frame'
import { LanguageMenu } from '@/components/layout/language-menu'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { GlobalScanner } from '@/components/scan/GlobalScanner'
import { StoreSwitcher } from '@/components/layout/StoreSwitcher'
import { WarehouseSwitcher } from '@/components/wms/WarehouseSwitcher'
import { useI18n, type MessageKey } from '@/lib/i18n'

type Crumb = {
  prefix: string
  moduleKey: MessageKey
  pageKey: MessageKey
  icon: typeof House
}

/** Plus spécifique en premier — jamais Accueil hors de `/app` exact. */
function buildCrumbs(): Crumb[] {
  return [
    {
      prefix: '/app/orders/confirmation',
      moduleKey: 'nav.orders',
      pageKey: 'nav.orders.confirmation',
      icon: CircleCheck,
    },
    {
      prefix: '/app/orders/supervision',
      moduleKey: 'nav.orders',
      pageKey: 'nav.orders.supervision',
      icon: CircleCheck,
    },
    {
      prefix: '/app/orders/returns',
      moduleKey: 'nav.shipping',
      pageKey: 'nav.orders.returns',
      icon: Undo2,
    },
    {
      prefix: '/app/orders/manifests',
      moduleKey: 'nav.shipping',
      pageKey: 'nav.orders.manifests',
      icon: ClipboardList,
    },
    {
      prefix: '/app/orders/verification',
      moduleKey: 'nav.shipping',
      pageKey: 'nav.shipping.verification',
      icon: ScanBarcode,
    },
    {
      prefix: '/app/orders/lots',
      moduleKey: 'nav.shipping',
      pageKey: 'nav.orders.lots',
      icon: ClipboardList,
    },
    { prefix: '/app/orders', moduleKey: 'nav.orders', pageKey: 'nav.orders.list', icon: ShoppingCart },
    {
      prefix: '/app/products/achats',
      moduleKey: 'nav.products',
      pageKey: 'nav.procurement.purchasing',
      icon: Store,
    },
    {
      prefix: '/app/products/inventory',
      moduleKey: 'nav.products',
      pageKey: 'nav.products.inventory',
      icon: Warehouse,
    },
    {
      prefix: '/app/products/stock-sync',
      moduleKey: 'nav.products',
      pageKey: 'nav.products.stockSync',
      icon: RefreshCw,
    },
    { prefix: '/app/wms/structure', moduleKey: 'nav.warehouse', pageKey: 'nav.warehouse.structure', icon: Warehouse },
    { prefix: '/app/wms/locations', moduleKey: 'nav.warehouse', pageKey: 'nav.warehouse.locations', icon: MapPin },
    { prefix: '/app/wms/preparation', moduleKey: 'nav.warehouse', pageKey: 'nav.wms.preparation', icon: Warehouse },
    { prefix: '/app/wms/reception', moduleKey: 'nav.warehouse', pageKey: 'nav.wms.reception', icon: Truck },
    { prefix: '/app/wms/pick', moduleKey: 'nav.warehouse', pageKey: 'nav.wms.preparation', icon: Warehouse },
    { prefix: '/app/wms/dotations', moduleKey: 'nav.warehouse', pageKey: 'nav.wms.handouts', icon: Warehouse },
    { prefix: '/app/wms/move', moduleKey: 'nav.warehouse', pageKey: 'nav.wms.move', icon: Warehouse },
    { prefix: '/app/wms/counts', moduleKey: 'nav.warehouse', pageKey: 'nav.warehouse.counts', icon: Warehouse },
    { prefix: '/app/products', moduleKey: 'nav.products', pageKey: 'nav.products.catalog', icon: Package },
    { prefix: '/app/analytics', moduleKey: 'nav.analytics', pageKey: 'nav.analytics', icon: BarChart3 },
    { prefix: '/app/finance', moduleKey: 'nav.finance', pageKey: 'nav.finance', icon: Wallet },
    { prefix: '/app/pos', moduleKey: 'nav.pos', pageKey: 'nav.pos', icon: Store },
    { prefix: '/app/settings', moduleKey: 'nav.settings', pageKey: 'nav.settings', icon: Settings },
  ]
}

export function ShellTopbar() {
  const { pathname } = useLocation()
  const { t } = useI18n()
  const isHome = pathname === '/app' || pathname === '/app/'
  const crumbs = buildCrumbs()
  const match = isHome
    ? null
    : crumbs.find((entry) => pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`))
  const Icon = match?.icon ?? House
  const sameModulePage = match && match.moduleKey === match.pageKey
  const onWms = pathname.startsWith('/app/wms')

  return (
    <header
      className="flex h-12 shrink-0 items-center gap-3 border-b border-surface-border bg-surface-1 px-4"
      style={shopifyFont}
    >
      <div className="flex min-w-0 items-center gap-2">
        <Icon className="size-4 shrink-0 text-neutral-500" />
        {isHome ? (
          <h1 className="truncate text-[14px] font-semibold">{t('nav.home')}</h1>
        ) : match ? (
          <h1 className="flex min-w-0 items-center gap-1.5 truncate text-[14px] font-semibold">
            <span className="text-neutral-500">{t(match.moduleKey)}</span>
            {!sameModulePage ? (
              <>
                <span className="font-normal text-neutral-400">/</span>
                <span>{t(match.pageKey)}</span>
              </>
            ) : null}
          </h1>
        ) : (
          <h1 className="truncate text-[14px] font-semibold">After Lead</h1>
        )}
        {onWms ? (
          <>
            <span className="h-4 w-px shrink-0 bg-neutral-200 dark:bg-white/10" aria-hidden />
            <WarehouseSwitcher />
            <StoreSwitcher />
          </>
        ) : (
          <>
            <span className="h-4 w-px shrink-0 bg-neutral-200 dark:bg-white/10" aria-hidden />
            <StoreSwitcher />
          </>
        )}
      </div>
      <div className="ms-auto flex items-center gap-1">
        <AskAiTopbarButton />
        <GlobalScanner />
        <LanguageMenu />
        <ThemeToggle />
      </div>
    </header>
  )
}
