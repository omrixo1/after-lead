import {
  BarChart3,
  CircleCheck,
  ClipboardList,
  Folder,
  History,
  House,
  Link2,
  MapPin,
  Package,
  RefreshCw,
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
import { WarehouseSwitcher } from '@/components/wms/WarehouseSwitcher'
import { useI18n, type MessageKey } from '@/lib/i18n'

type Crumb = {
  prefix: string
  moduleKey: MessageKey
  pageKey: MessageKey
  icon: typeof House
}

type Props = {
  wmsEnabled?: boolean
}

/** Plus spécifique en premier — jamais Accueil hors de `/app` exact. */
function buildCrumbs(wmsEnabled: boolean): Crumb[] {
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
      prefix: '/app/orders/lots',
      moduleKey: 'nav.shipping',
      pageKey: 'nav.orders.lots',
      icon: ClipboardList,
    },
    { prefix: '/app/orders', moduleKey: 'nav.orders', pageKey: 'nav.orders.list', icon: ShoppingCart },
    {
      prefix: '/app/products/approvisionnement/fournisseurs',
      moduleKey: 'nav.procurement',
      pageKey: 'nav.procurement.suppliers',
      icon: Store,
    },
    {
      prefix: '/app/products/approvisionnement/bons-de-commande',
      moduleKey: 'nav.procurement',
      pageKey: 'nav.procurement.purchaseOrders',
      icon: ClipboardList,
    },
    {
      prefix: '/app/products/approvisionnement/receptions',
      moduleKey: 'nav.procurement',
      pageKey: 'nav.procurement.receipts',
      icon: Truck,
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
    {
      prefix: '/app/products/categories',
      moduleKey: 'nav.products',
      pageKey: 'nav.products.categories',
      icon: Folder,
    },
    {
      prefix: '/app/products/locations',
      moduleKey: wmsEnabled ? 'nav.warehouse' : 'nav.products',
      pageKey: wmsEnabled ? 'nav.warehouse.locations' : 'nav.products.warehouses',
      icon: MapPin,
    },
    {
      prefix: '/app/products/catalog-sync',
      moduleKey: 'nav.products',
      pageKey: 'nav.products.catalogSync',
      icon: Link2,
    },
    {
      prefix: '/app/products/movements',
      moduleKey: 'nav.products',
      pageKey: 'nav.products.movements',
      icon: History,
    },
    { prefix: '/app/wms/structure', moduleKey: 'nav.warehouse', pageKey: 'nav.warehouse.structure', icon: Warehouse },
    { prefix: '/app/wms/locations', moduleKey: 'nav.warehouse', pageKey: 'nav.warehouse.locations', icon: MapPin },
    { prefix: '/app/wms/putaway', moduleKey: 'nav.warehouse', pageKey: 'nav.wms.putaway', icon: Warehouse },
    { prefix: '/app/wms/pick', moduleKey: 'nav.warehouse', pageKey: 'nav.wms.pick', icon: Warehouse },
    { prefix: '/app/wms/pack', moduleKey: 'nav.warehouse', pageKey: 'nav.wms.pack', icon: Warehouse },
    { prefix: '/app/wms/labels', moduleKey: 'nav.warehouse', pageKey: 'nav.wms.labels', icon: MapPin },
    { prefix: '/app/wms/move', moduleKey: 'nav.warehouse', pageKey: 'nav.wms.move', icon: Warehouse },
    { prefix: '/app/wms/counts', moduleKey: 'nav.warehouse', pageKey: 'nav.warehouse.counts', icon: Warehouse },
    { prefix: '/app/products', moduleKey: 'nav.products', pageKey: 'nav.products.catalog', icon: Package },
    {
      prefix: '/app/analytics/commandes',
      moduleKey: 'nav.analytics',
      pageKey: 'nav.analytics.orders',
      icon: BarChart3,
    },
    {
      prefix: '/app/analytics/produits',
      moduleKey: 'nav.analytics',
      pageKey: 'nav.analytics.products',
      icon: BarChart3,
    },
    {
      prefix: '/app/analytics/agents',
      moduleKey: 'nav.analytics',
      pageKey: 'nav.analytics.agents',
      icon: BarChart3,
    },
    {
      prefix: '/app/analytics/equipes',
      moduleKey: 'nav.analytics',
      pageKey: 'nav.analytics.teams',
      icon: BarChart3,
    },
    {
      prefix: '/app/analytics/confirmations',
      moduleKey: 'nav.analytics',
      pageKey: 'nav.analytics.confirmations',
      icon: BarChart3,
    },
    {
      prefix: '/app/analytics/presence',
      moduleKey: 'nav.analytics',
      pageKey: 'nav.analytics.presence',
      icon: BarChart3,
    },
    {
      prefix: '/app/analytics/livraison',
      moduleKey: 'nav.analytics',
      pageKey: 'nav.analytics.delivery',
      icon: BarChart3,
    },
    { prefix: '/app/analytics', moduleKey: 'nav.analytics', pageKey: 'nav.analytics', icon: BarChart3 },
    {
      prefix: '/app/finance/vue-ensemble',
      moduleKey: 'nav.finance',
      pageKey: 'nav.finance.overview',
      icon: Wallet,
    },
    {
      prefix: '/app/finance/encaissements',
      moduleKey: 'nav.finance',
      pageKey: 'nav.finance.remittances',
      icon: Wallet,
    },
    {
      prefix: '/app/finance/depenses',
      moduleKey: 'nav.finance',
      pageKey: 'nav.finance.expenses',
      icon: Wallet,
    },
    {
      prefix: '/app/finance/salaires',
      moduleKey: 'nav.finance',
      pageKey: 'nav.finance.payroll',
      icon: Wallet,
    },
    {
      prefix: '/app/finance/fournisseurs-a-payer',
      moduleKey: 'nav.finance',
      pageKey: 'nav.finance.payables',
      icon: Wallet,
    },
    {
      prefix: '/app/finance/achats',
      moduleKey: 'nav.finance',
      pageKey: 'nav.finance.payables',
      icon: Wallet,
    },
    {
      prefix: '/app/finance/rapports',
      moduleKey: 'nav.finance',
      pageKey: 'nav.finance.reports',
      icon: Wallet,
    },
    { prefix: '/app/finance', moduleKey: 'nav.finance', pageKey: 'nav.finance.overview', icon: Wallet },
    { prefix: '/app/pos', moduleKey: 'nav.pos', pageKey: 'nav.pos', icon: Store },
    { prefix: '/app/settings', moduleKey: 'nav.settings', pageKey: 'nav.settings', icon: Settings },
  ]
}

export function ShellTopbar({ wmsEnabled = false }: Props) {
  const { pathname } = useLocation()
  const { t } = useI18n()
  const isHome = pathname === '/app' || pathname === '/app/'
  const crumbs = buildCrumbs(wmsEnabled)
  const match = isHome
    ? null
    : crumbs.find((entry) => pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`))
  const Icon = match?.icon ?? House
  const sameModulePage = match && match.moduleKey === match.pageKey
  const onWms = wmsEnabled && pathname.startsWith('/app/wms')

  return (
    <header
      className="flex h-12 shrink-0 items-center gap-3 border-b border-neutral-200 bg-white px-4 dark:border-white/[0.08] dark:bg-[#1a1a1a]"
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
          </>
        ) : null}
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
