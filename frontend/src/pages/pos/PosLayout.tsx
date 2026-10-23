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
import { useI18n } from '@/lib/i18n'
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'

const railBtn =
  'flex w-full flex-col items-center gap-1 rounded-lg px-1.5 py-2.5 text-[10px] font-medium transition-colors'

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

  return (
    <div className="flex h-dvh overflow-hidden bg-neutral-100 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-50">
      <aside className="flex w-[72px] shrink-0 flex-col border-e border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex h-12 items-center justify-center border-b border-neutral-200 text-[11px] font-semibold text-primary dark:border-neutral-800">
          POS
        </div>
        <nav className="flex flex-1 flex-col gap-1 p-1.5" aria-label={t('pos.nav')}>
          <NavLink
            to="/app/pos"
            end
            className={({ isActive }) =>
              cn(
                railBtn,
                isActive
                  ? 'bg-primary/10 text-primary'
                  : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
              )
            }
          >
            <ShoppingCart className="size-5" />
            {t('pos.nav.sell')}
          </NavLink>
          <NavLink
            to="/app/pos/ventes"
            className={({ isActive }) =>
              cn(
                railBtn,
                isActive
                  ? 'bg-primary/10 text-primary'
                  : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
              )
            }
          >
            <Receipt className="size-5" />
            {t('pos.nav.sales')}
          </NavLink>
          <NavLink
            to="/app/pos/produits"
            className={({ isActive }) =>
              cn(
                railBtn,
                isActive
                  ? 'bg-primary/10 text-primary'
                  : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
              )
            }
          >
            <Package className="size-5" />
            {t('pos.nav.products')}
          </NavLink>
          {can('pos.settings') && (
            <NavLink
              to="/app/pos/reglages"
              className={({ isActive }) =>
                cn(
                  railBtn,
                  isActive
                    ? 'bg-primary/10 text-primary'
                    : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
                )
              }
            >
              <Settings2 className="size-5" />
              {t('pos.nav.settings')}
            </NavLink>
          )}
        </nav>
        <button
          type="button"
          className={cn(railBtn, 'mb-2 text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300')}
          onClick={() => navigate('/app')}
        >
          <LogOut className="size-5" />
          {t('pos.nav.quit')}
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {!online ? (
          <div
            role="status"
            className="flex items-center justify-center gap-2 bg-amber-500 px-3 py-2 text-[13px] font-medium text-amber-950"
          >
            <WifiOff className="size-4" />
            {t('pos.offlineBanner')}
          </div>
        ) : null}
        <Outlet context={{ online }} />
      </div>
    </div>
  )
}
