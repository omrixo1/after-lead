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
  Undo2,
  Warehouse,
} from 'lucide-react'
import { useLocation } from 'react-router-dom'

import { shopifyFont } from '@/components/layout/shell-frame'
import { LanguageMenu } from '@/components/layout/language-menu'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { GlobalScanner } from '@/components/scan/GlobalScanner'
import { useI18n } from '@/lib/i18n'

const PAGE_TITLES = [
  { prefix: '/app/orders/confirmation', key: 'nav.orders.confirmation' as const, icon: CircleCheck },
  { prefix: '/app/orders/supervision', key: 'nav.orders.supervision' as const, icon: CircleCheck },
  { prefix: '/app/orders/returns', key: 'nav.orders.returns' as const, icon: Undo2 },
  { prefix: '/app/orders/manifests', key: 'nav.orders.manifests' as const, icon: ClipboardList },
  { prefix: '/app/orders', key: 'nav.orders.list' as const, icon: ShoppingCart },
  { prefix: '/app/products/inventory', key: 'nav.products.inventory' as const, icon: Warehouse },
  { prefix: '/app/products/stock-sync', key: 'nav.products.stockSync' as const, icon: RefreshCw },
  { prefix: '/app/products/categories', key: 'nav.products.categories' as const, icon: Folder },
  { prefix: '/app/products/locations', key: 'nav.products.locations' as const, icon: MapPin },
  { prefix: '/app/products/catalog-sync', key: 'nav.products.catalogSync' as const, icon: Link2 },
  { prefix: '/app/products/movements', key: 'nav.products.movements' as const, icon: History },
  { prefix: '/app/products', key: 'nav.products.catalog' as const, icon: Package },
  { prefix: '/app/analytics/commandes', key: 'analytics.orders.title' as const, icon: BarChart3 },
  { prefix: '/app/analytics/produits', key: 'analytics.products.title' as const, icon: BarChart3 },
  { prefix: '/app/analytics/agents', key: 'analytics.agents.title' as const, icon: BarChart3 },
  { prefix: '/app/analytics/equipes', key: 'analytics.teams.title' as const, icon: BarChart3 },
  { prefix: '/app/analytics/confirmations', key: 'analytics.confirmations.title' as const, icon: BarChart3 },
  { prefix: '/app/analytics/presence', key: 'analytics.presence.title' as const, icon: BarChart3 },
  { prefix: '/app/analytics/livraison', key: 'analytics.delivery.title' as const, icon: BarChart3 },
  { prefix: '/app/analytics', key: 'analytics.overview.title' as const, icon: BarChart3 },
  { prefix: '/app/settings', key: 'nav.settings' as const, icon: Settings },
  { prefix: '/app', key: 'nav.home' as const, icon: House },
] as const

export function ShellTopbar() {
  const { pathname } = useLocation()
  const { t } = useI18n()
  const match = PAGE_TITLES.find(
    (entry) => pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`),
  )
  const Icon = match?.icon ?? House

  return (
    <header
      className="flex h-12 shrink-0 items-center gap-3 border-b border-neutral-200 bg-white px-4 dark:border-white/[0.08] dark:bg-[#1a1a1a]"
      style={shopifyFont}
    >
      <div className="flex min-w-0 items-center gap-2">
        <Icon className="size-4 shrink-0 text-neutral-500" />
        <h1 className="truncate text-[14px] font-semibold">{match ? t(match.key) : 'After Lead'}</h1>
      </div>
      <div className="ms-auto flex items-center gap-1">
        <GlobalScanner />
        <LanguageMenu />
        <ThemeToggle />
      </div>
    </header>
  )
}
