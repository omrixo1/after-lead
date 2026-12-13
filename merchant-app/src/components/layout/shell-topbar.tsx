import {
  BarChart3,
  CalendarDays,
  CircleCheck,
  House,
  MapPin,
  Package,
  RefreshCw,
  Settings,
  ShoppingCart,
  Store,
  Truck,
  Undo2,
  Users,
  Wallet,
  Warehouse,
} from 'lucide-react'
import { useLocation } from 'react-router-dom'

import { AlertPillsTopbar } from '@/components/alerts/AlertPillsTopbar'
import { AskAiTopbarButton } from '@/components/ask-ai/ask-ai-panel'
import { shopifyFont } from '@/components/layout/shell-frame'
import { LanguageMenu } from '@/components/layout/language-menu'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { GlobalScanner } from '@/components/scan/GlobalScanner'
import { WarehouseSwitcher } from '@/components/wms/WarehouseSwitcher'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useStoreScope } from '@/lib/use-store-scope'

type Crumb = {
  prefix: string
  moduleKey: MessageKey
  pageKey: MessageKey
  icon: typeof House
}

/** Plus spécifique en premier — jamais Accueil hors de `/app` exact. */
export function buildShellCrumbs(): Crumb[] {
  return [
    {
      prefix: '/app/calendar',
      moduleKey: 'nav.calendar',
      pageKey: 'nav.calendar',
      icon: CalendarDays,
    },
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
      prefix: '/app/orders/expedition',
      moduleKey: 'nav.shipping',
      pageKey: 'nav.orders.expedition',
      icon: Truck,
    },
    {
      prefix: '/app/orders/returns',
      moduleKey: 'nav.shipping',
      pageKey: 'nav.orders.returns',
      icon: Undo2,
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
    { prefix: '/app/products', moduleKey: 'nav.products', pageKey: 'nav.products.catalog', icon: Package },
    { prefix: '/app/analytics', moduleKey: 'nav.analytics', pageKey: 'nav.analytics', icon: BarChart3 },
    { prefix: '/app/finance', moduleKey: 'nav.finance', pageKey: 'nav.finance', icon: Wallet },
    { prefix: '/app/hr/employees', moduleKey: 'nav.hr', pageKey: 'nav.hr.employees', icon: Users },
    { prefix: '/app/hr/leaves', moduleKey: 'nav.hr', pageKey: 'nav.hr.leaves', icon: Users },
    { prefix: '/app/hr/presence', moduleKey: 'nav.hr', pageKey: 'nav.hr.presence', icon: Users },
    { prefix: '/app/hr/payroll', moduleKey: 'nav.hr', pageKey: 'nav.hr.payroll', icon: Users },
    // payroll/:runId shares the same breadcrumb prefix above
    { prefix: '/app/hr/parametres', moduleKey: 'nav.hr', pageKey: 'nav.hr.settings', icon: Users },
    { prefix: '/app/hr', moduleKey: 'nav.hr', pageKey: 'nav.hr', icon: Users },
    { prefix: '/app/pos', moduleKey: 'nav.pos', pageKey: 'nav.pos', icon: Store },
    { prefix: '/app/settings', moduleKey: 'nav.settings', pageKey: 'nav.settings', icon: Settings },
  ]
}

export function ShellTopbar() {
  const { pathname } = useLocation()
  const { t } = useI18n()
  const { boutique } = useStoreScope()
  const isHome = pathname === '/app' || pathname === '/app/'
  const crumbs = buildShellCrumbs()
  const match = isHome
    ? null
    : crumbs.find((entry) => pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`))
  const Icon = match?.icon ?? House
  const moduleLabel = match ? t(match.moduleKey) : null
  const pageLabel = match ? t(match.pageKey) : null
  /** Avoid « Commandes / Commandes » when module and page share the same label. */
  const sameModulePage =
    Boolean(match) && (match!.moduleKey === match!.pageKey || moduleLabel === pageLabel)
  const onWms = pathname.startsWith('/app/wms')
  const accent = boutique?.color || null

  return (
    <header
      className="relative z-40 flex h-12 shrink-0 items-center gap-3 border-b border-surface-border-subtle bg-surface-1 px-4 max-md:hidden"
      style={shopifyFont}
    >
      {accent ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-0.5"
          style={{ backgroundColor: accent }}
        />
      ) : null}
      <div className="flex min-w-0 items-center gap-2">
        <Icon className="size-4 shrink-0 text-neutral-500" />
        {isHome ? (
          <h1 className="text-page-title truncate">{t('nav.home')}</h1>
        ) : match ? (
          <h1 className="text-page-title flex min-w-0 items-center gap-1.5 truncate">
            <span className={sameModulePage ? undefined : 'text-neutral-500'}>{moduleLabel}</span>
            {!sameModulePage ? (
              <>
                <span className="font-normal text-neutral-400">/</span>
                <span>{pageLabel}</span>
              </>
            ) : null}
          </h1>
        ) : (
          <h1 className="text-page-title truncate">After Lead</h1>
        )}
        {onWms ? (
          <>
            <span className="h-4 w-px shrink-0 bg-neutral-200 dark:bg-white/10" aria-hidden />
            <WarehouseSwitcher />
          </>
        ) : null}
      </div>
      <div className="ms-auto flex items-center gap-1">
        <AskAiTopbarButton />
        <AlertPillsTopbar />
        <GlobalScanner />
        <LanguageMenu />
        <ThemeToggle />
      </div>
    </header>
  )
}
