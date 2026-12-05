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

import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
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
 <p className="text-sm text-ink text-ink-disabled">{t('pos.forbidden')}</p>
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
 <TooltipProvider delayDuration={150}>
 <div className="flex h-dvh overflow-hidden bg-surface-1 text-ink text-ink-disabled">
 <aside
 className="relative flex w-[84px] shrink-0 flex-col bg-surface-0 text-ink-disabled"
 style={{ fontFamily: 'var(--font-sans)' }}
 >
 {/* Accent rail */}
 <div
 aria-hidden
 className="pointer-events-none absolute inset-y-0 start-0 w-[2px] bg-gradient-to-b from-brand-orange via-brand-orange/40 to-transparent"
 />

 <div className="relative flex h-12 shrink-0 items-center justify-center border-b border-default/[0.06]">
 <AfterLeadLogo markOnly className="h-6 w-auto" />
 <span className="sr-only">{t('pos.nav')}</span>
 <span
 aria-hidden
 title={online ? 'En ligne' : t('pos.offlineBanner')}
 className={cn(
 'absolute end-2 top-2 size-1.5 rounded-full ring-2 ring-default',
 online ? 'bg-tone-success' : 'bg-tone-warning',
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
 ['focus-visible:outline-none', 'focus-visible:ring-2', 'focus-visible:ring-brand-orange/50'],
 isActive
 ? 'bg-surface/[0.1] text-ink shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]'
 : 'text-ink-disabled hover:bg-surface/[0.05] hover:text-ink-disabled active:scale-[0.98]',
 )
 }
 >
 {({ isActive }) => (
 <>
 {isActive ? (
 <span
 aria-hidden
 className="absolute start-0 top-1/2 h-7 w-[3px] -translate-y-1/2 rounded-e-full bg-brand-orange"
 />
 ) : null}
 <span
 className={cn(
 'flex size-10 items-center justify-center rounded-xl transition-colors duration-200',
 isActive
 ? 'bg-brand-orange text-ink shadow-[0_6px_16px_-4px_rgba(252,90,49,0.55)]'
 : 'bg-surface/[0.04] text-ink-disabled group-hover:bg-surface/[0.08] group-hover:text-ink',
 )}
 >
 <link.icon className="size-[18px]" strokeWidth={1.75} />
 </span>
 <span
 className={cn(
 'max-w-full px-0.5 text-body-xs leading-[1.15] tracking-tight',
 isActive ? 'text-ink' : 'text-ink-secondary group-hover:text-ink-disabled',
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

 <div className="mt-auto border-t border-default/[0.06] px-2 py-3">
 <Tooltip>
 <TooltipTrigger asChild>
 <button
 type="button"
 className={cn(
 'group flex w-full flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5 text-ink-secondary transition-[background,color] duration-200',
 'hover:bg-surface/[0.05] hover:text-ink-disabled',
 ['focus-visible:outline-none', 'focus-visible:ring-2', 'focus-visible:ring-white/20'],
 )}
 onClick={() => navigate('/app')}
 >
 <span className="flex size-10 items-center justify-center rounded-xl bg-surface/[0.04] transition-colors group-hover:bg-surface/[0.08]">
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
 className="flex min-h-11 items-center justify-center gap-2 bg-tone-warning px-3 py-2 text-body-md text-tone-warning-fg"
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
