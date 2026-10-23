import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  LogOut,
  Package,
  Receipt,
  Settings2,
  ShoppingCart,
  WifiOff,
} from 'lucide-react'
import { useEffect, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useI18n } from '@/lib/i18n'
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'

const railBtn =
  'group relative flex w-full flex-col items-center gap-1 rounded-xl px-1.5 py-2.5 text-[10px] font-medium transition-all duration-200'

export function PosLayout() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { token } = useAuth()
  const { loaded, can, access } = useMyAccess(token)
  const [online, setOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  const canSell = can('pos.sell')
  if (loaded && access && !canSell) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-100 p-6 dark:bg-neutral-950">
        <p className="text-sm text-neutral-600 dark:text-neutral-300">{t('pos.forbidden')}</p>
      </div>
    )
  }

  const links = [
    { to: '/app/pos', end: true, icon: ShoppingCart, label: t('pos.nav.sell') },
    { to: '/app/pos/ventes', end: false, icon: Receipt, label: t('pos.nav.sales') },
    { to: '/app/pos/produits', end: false, icon: Package, label: t('pos.nav.products') },
    ...(can('pos.settings')
      ? [
          {
            to: '/app/pos/reglages',
            end: false,
            icon: Settings2,
            label: t('pos.nav.settings'),
          },
        ]
      : []),
  ]

  return (
    <TooltipProvider delayDuration={200}>
      <div className="flex h-dvh overflow-hidden bg-neutral-100 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-50">
        <aside className="flex w-[76px] shrink-0 flex-col border-e border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex h-12 items-center justify-center border-b border-neutral-200 text-[11px] font-bold tracking-wide text-primary dark:border-neutral-800">
            POS
          </div>
          <nav className="flex flex-1 flex-col gap-1 p-1.5" aria-label={t('pos.nav')}>
            {links.map((link) => (
              <Tooltip key={link.to}>
                <TooltipTrigger asChild>
                  <NavLink
                    to={link.to}
                    end={link.end}
                    className={({ isActive }) =>
                      cn(
                        railBtn,
                        isActive
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
                      )
                    }
                  >
                    <link.icon className="size-5" />
                    <span className="leading-tight">{link.label}</span>
                  </NavLink>
                </TooltipTrigger>
                <TooltipContent side="right">{link.label}</TooltipContent>
              </Tooltip>
            ))}
          </nav>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className={cn(
                  railBtn,
                  'mb-2 text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
                )}
                onClick={() => navigate('/app')}
              >
                <LogOut className="size-5" />
                <span className="leading-tight">{t('pos.nav.quit')}</span>
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">{t('pos.nav.quit')}</TooltipContent>
          </Tooltip>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {!online ? (
            <div
              role="status"
              className="flex min-h-11 items-center justify-center gap-2 bg-amber-500 px-3 py-2 text-[13px] font-medium text-amber-950"
            >
              <WifiOff className="size-4" />
              {t('pos.offlineBanner')}
            </div>
          ) : null}
          <Outlet context={{ online }} />
        </div>
      </div>
    </TooltipProvider>
  )
}
