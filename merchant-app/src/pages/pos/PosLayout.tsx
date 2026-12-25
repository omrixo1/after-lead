import { NavLink, useNavigate } from 'react-router-dom'
import {
  LogOut,
  Package,
  Receipt,
  Settings2,
  ShoppingCart,
  WifiOff,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { SkeletonBar } from '@afterlead/ui'

import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { LayoutContentOutlet } from '@/components/layout/LayoutContentOutlet'
import { PageLocationDetailProvider } from '@/components/layout/page-location-detail'
import { ShellLocation } from '@/components/layout/shell-location'
import { useAuth } from '@/auth/auth-context'
import { POS_NAV } from '@/lib/nav-config'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useI18n } from '@/lib/i18n'
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'

function PosContentSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-1 flex-col gap-3 p-4">
      <SkeletonBar className="h-8 w-48" />
      <SkeletonBar className="h-32 w-full" />
      <SkeletonBar className="h-32 w-full" />
    </div>
  )
}

export function PosLayout() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { token, user } = useAuth()
  const { loaded, can, access } = useMyAccess(token)
  const [online, setOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )

  useEffect(() => {
    const tenant = user?.tenantName?.trim()
    const prev = document.title
    document.title = tenant ? t('app.documentTitle', { workspace: tenant }) : t('app.brand')
    return () => {
      document.title = prev
    }
  }, [user?.tenantName, t])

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
      <div className="flex min-h-screen items-center justify-center bg-surface-1 p-6">
        <p className="text-sm text-neutral-600 dark:text-neutral-300">{t('pos.forbidden')}</p>
      </div>
    )
  }

  const posIcons = {
    'pos.sell': ShoppingCart,
    'pos.sales': Receipt,
    'pos.products': Package,
    'pos.settings': Settings2,
  } as const
  const links = POS_NAV.filter((item) => item.id !== 'pos.checkout')
    .filter((item) => item.id !== 'pos.settings' || can('pos.settings'))
    .map((item) => ({
      to: item.to!,
      end: Boolean(item.end),
      icon: posIcons[item.id as keyof typeof posIcons] ?? ShoppingCart,
      label: t(item.labelKey),
    }))

  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex h-dvh overflow-hidden bg-surface-1 text-neutral-900 dark:text-neutral-50">
        <aside
          className="relative flex w-[84px] shrink-0 flex-col bg-[#141416] text-neutral-200"
          style={{ fontFamily: 'var(--font-sans)' }}
        >
          {/* Accent rail */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 start-0 w-[2px] bg-gradient-to-b from-[#fc5a31] via-[#fc5a31]/40 to-transparent"
          />

          <div className="relative flex h-12 shrink-0 items-center justify-center border-b border-white/[0.06]">
            <AfterLeadLogo markOnly className="h-6 w-auto" />
            <span className="sr-only">{t('pos.nav')}</span>
            <span
              aria-hidden
              title={online ? 'En ligne' : t('pos.offlineBanner')}
              className={cn(
                'absolute end-2 top-2 size-1.5 rounded-full ring-2 ring-[#141416]',
                online ? 'bg-emerald-400' : 'bg-amber-400',
              )}
            />
          </div>

          <nav
            className="flex flex-1 flex-col gap-1.5 overflow-y-auto px-2 py-3"
            aria-label={t('pos.nav')}
          >
            {links.map((link) => (
              <Tooltip key={link.to}>
                <TooltipTrigger asChild>
                  <NavLink
                    to={link.to}
                    end={link.end}
                    className={({ isActive }) =>
                      cn(
                        'group relative flex flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5 text-center transition-[background,color,box-shadow,transform] duration-200',
                        ['focus-visible:outline-none', 'focus-visible:ring-2', 'focus-visible:ring-[#fc5a31]/50'],
                        isActive
                          ? 'bg-white/[0.1] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]'
                          : 'text-neutral-400 hover:bg-white/[0.05] hover:text-neutral-100 active:scale-[0.98]',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive ? (
                          <span
                            aria-hidden
                            className="absolute start-0 top-1/2 h-7 w-[3px] -translate-y-1/2 rounded-e-full bg-[#fc5a31]"
                          />
                        ) : null}
                        <span
                          className={cn(
                            'flex size-10 items-center justify-center rounded-xl transition-colors duration-200',
                            isActive
                              ? 'bg-[#fc5a31] text-white shadow-[0_6px_16px_-4px_rgba(252,90,49,0.55)]'
                              : 'bg-white/[0.04] text-neutral-300 group-hover:bg-white/[0.08] group-hover:text-white',
                          )}
                        >
                          <link.icon className="size-[18px]" strokeWidth={1.75} />
                        </span>
                        <span
                          className={cn(
                            'max-w-full px-0.5 text-body-xs leading-[1.15] tracking-tight',
                            isActive ? 'text-white' : 'text-neutral-500 group-hover:text-neutral-300',
                          )}
                        >
                          {link.label}
                        </span>
                      </>
                    )}
                  </NavLink>
                </TooltipTrigger>
                <TooltipContent side="right" sideOffset={8}>
                  {link.label}
                </TooltipContent>
              </Tooltip>
            ))}
          </nav>

          <div className="mt-auto border-t border-white/[0.06] px-2 py-3">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    'group flex w-full flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5 text-neutral-500 transition-[background,color] duration-200',
                    'hover:bg-white/[0.05] hover:text-neutral-200',
                    ['focus-visible:outline-none', 'focus-visible:ring-2', 'focus-visible:ring-white/20'],
                  )}
                  onClick={() => navigate('/app')}
                >
                  <span className="flex size-10 items-center justify-center rounded-xl bg-white/[0.04] transition-colors group-hover:bg-white/[0.08]">
                    <LogOut className="size-[18px]" strokeWidth={1.75} />
                  </span>
                  <span className="text-body-xs leading-tight tracking-tight">
                    {t('pos.nav.quit')}
                  </span>
                </button>
              </TooltipTrigger>
              <TooltipContent side="right" sideOffset={8}>
                {t('pos.nav.quit')}
              </TooltipContent>
            </Tooltip>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {!online ? (
            <div
              role="status"
              className="flex min-h-11 items-center justify-center gap-2 bg-amber-500 px-3 py-2 text-body-md text-amber-950"
            >
              <WifiOff className="size-4" />
              {t('pos.offlineBanner')}
            </div>
          ) : null}
          <PageLocationDetailProvider>
            <header className="flex h-12 shrink-0 items-center border-b border-surface-border-subtle px-4">
              <ShellLocation />
            </header>
            <LayoutContentOutlet
              fallback={<PosContentSkeleton />}
              className="flex min-h-0 flex-1 flex-col"
              outletContext={{ online }}
            />
          </PageLocationDetailProvider>
        </div>
      </div>
    </TooltipProvider>
  )
}
