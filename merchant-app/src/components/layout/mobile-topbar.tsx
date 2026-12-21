import { Menu, X } from 'lucide-react'
import { useLocation } from 'react-router-dom'

import { AlertPillsTopbar } from '@/components/alerts/AlertPillsTopbar'
import { AccountSwitcher } from '@/components/layout/account-switcher'
import { SidebarStateProvider } from '@/components/layout/shell-frame'
import { GlobalScanner } from '@/components/scan/GlobalScanner'
import { useI18n } from '@/lib/i18n'
import { resolveNav } from '@/lib/nav-config'
import { cn } from '@/lib/utils'

/** Phone-only top bar (48 px, #0a0a0a): hamburger · title · Scanner · account. */
export function MobileTopbar({
  menuOpen,
  onMenuToggle,
  menuButtonRef,
}: {
  menuOpen: boolean
  onMenuToggle: () => void
  menuButtonRef?: React.RefObject<HTMLButtonElement | null>
}) {
  const { t } = useI18n()
  const { pathname, search } = useLocation()
  const title = t(resolveNav(pathname, search).sectionLabelKey)

  return (
    <header className="relative z-40 flex h-12 shrink-0 items-center gap-2 bg-[#0a0a0a] px-3 text-neutral-100 md:hidden">
      <button
        ref={menuButtonRef}
        type="button"
        className={cn(
          'flex size-10 shrink-0 items-center justify-center rounded-[10px] text-neutral-100 outline-none',
          'hover:bg-white/[0.07] focus-visible:ring-2 focus-visible:ring-white/30',
        )}
        aria-label={menuOpen ? t('nav.closeMenu') : t('nav.openMenu')}
        aria-expanded={menuOpen}
        aria-controls="app-nav-drawer"
        onClick={onMenuToggle}
      >
        {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
      </button>
      <h1 className="min-w-0 flex-1 truncate text-page-title text-neutral-100">{title}</h1>
      <AlertPillsTopbar />
      <GlobalScanner compact />
      <SidebarStateProvider value={{ collapsed: true, toggle: () => undefined }}>
        <AccountSwitcher />
      </SidebarStateProvider>
    </header>
  )
}
