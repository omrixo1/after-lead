import {
  BarChart3,
  CalendarDays,
  House,
  Package,
  Settings,
  ShoppingCart,
  Store,
  Truck,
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
import { useI18n } from '@/lib/i18n'
import { resolveNav } from '@/lib/nav-config'
import { useStoreScope } from '@/lib/use-store-scope'

const SECTION_ICON: Record<string, typeof House> = {
  home: House,
  calendar: CalendarDays,
  orders: ShoppingCart,
  warehouse: Warehouse,
  shipping: Truck,
  products: Package,
  finance: Wallet,
  hr: Users,
  analytics: BarChart3,
  pos: Store,
  settings: Settings,
  ai: House,
  ui: House,
}

export function ShellTopbar() {
  const { pathname, search } = useLocation()
  const { t } = useI18n()
  const { boutique } = useStoreScope()
  const nav = resolveNav(pathname, search)
  const Icon = SECTION_ICON[nav.sectionId] ?? House
  const title = t(nav.sectionLabelKey)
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
        <h1 className="text-page-title truncate">{title}</h1>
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
