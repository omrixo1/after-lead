import { MOTION_SPRING, useMotionEnabled } from '@afterlead/ui'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { motion } from 'motion/react'
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'

import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { RailTooltip } from '@/components/layout/sidebar-rail'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { academyShell } from '@/lib/academy-ui'
import { cachedAppearance } from '@/lib/appearance'
import { SIDEBAR_TOGGLE_ARIA, SIDEBAR_TOGGLE_SHORTCUT } from '@/lib/keyboard-shortcuts'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const SIDEBAR_COLLAPSED_KEY = 'erp-sidebar-collapsed'

/** Width of the collapsed icon rail (px). */
export const SIDEBAR_RAIL_WIDTH = 64
const SIDEBAR_WIDTH = 240

function storageKey(userId: string | null | undefined) {
  return userId ? `${SIDEBAR_COLLAPSED_KEY}:${userId}` : SIDEBAR_COLLAPSED_KEY
}

function readCollapsed(userId: string | null | undefined): boolean {
  try {
    const stored = localStorage.getItem(storageKey(userId)) ?? localStorage.getItem(SIDEBAR_COLLAPSED_KEY)
    if (stored != null) return stored === '1'
    // « Repliée par défaut » (Réglages → Apparence) tant que l’utilisateur
    // n’a pas basculé manuellement la barre latérale.
    return cachedAppearance().sidebarCollapsedDefault
  } catch {
    return false
  }
}

export function readDeviceSidebarCollapsed(): boolean {
  return readCollapsed(null)
}

/** Collapsed state remembered per user on this device. */
export function useSidebarCollapsedState(userId: string | null | undefined) {
  const [collapsed, setCollapsed] = useState(() => readCollapsed(userId))
  const [forUser, setForUser] = useState(userId)
  if (forUser !== userId) {
    setForUser(userId)
    setCollapsed(readCollapsed(userId))
  }

  const toggle = useCallback(() => {
    setCollapsed((current) => {
      const next = !current
      try {
        localStorage.setItem(storageKey(userId), next ? '1' : '0')
        // Last state on this device: drives the boot skeleton before the user is known.
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0')
      } catch {
        /* ignore private mode */
      }
      return next
    })
  }, [userId])

  return { collapsed, toggle }
}

type SidebarState = { collapsed: boolean; toggle: () => void }

const SidebarStateContext = createContext<SidebarState>({ collapsed: false, toggle: () => undefined })

export const SidebarStateProvider = SidebarStateContext.Provider

/** Effective sidebar state (rail when collapsed or below lg). */
export function useSidebarCollapsed(): SidebarState {
  return useContext(SidebarStateContext)
}

const sidebarEase = 'duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none'

/** Même famille que `--font-sans` (Nunito) — plus d’Inter dédié sidebar (~200 Ko). */
export const shopifyFont = {
  fontFamily: 'var(--font-sans)',
  fontSynthesis: 'none',
} as const

export function shellNavClass({ isActive, collapsed }: { isActive: boolean; collapsed?: boolean }) {
  return cn(
    'relative flex h-[32px] items-center rounded-[8px] text-[13px] font-[450] leading-[20px] tracking-normal text-[#b5b5b5] hover:bg-white/[0.04] hover:text-[#e3e3e3] [&_svg]:size-4 [&_svg]:shrink-0',
    collapsed ? 'justify-center px-0' : 'gap-[8px] px-[8px]',
    isActive && 'font-[550] sidebar-row-active',
  )
}

export function sidebarFadeClass(collapsed: boolean) {
  return cn(
    'min-w-0 flex-1 truncate whitespace-nowrap transition-opacity motion-reduce:transition-none',
    collapsed ? 'pointer-events-none opacity-0 duration-150' : 'opacity-100 delay-75 duration-200',
  )
}

export function SidebarBrand({
  collapsed,
  onToggle,
  canExpand = true,
}: {
  collapsed: boolean
  onToggle: () => void
  /** False below lg, where the rail is forced and cannot expand. */
  canExpand?: boolean
}) {
  const { t, locale } = useI18n()
  return (
    <div className={cn('mb-[8px] flex h-12 shrink-0 items-center', collapsed ? 'justify-center' : 'gap-[8px] px-[8px]')}>
      {collapsed && !canExpand ? (
        <AfterLeadLogo markOnly onDark className="h-[20px] w-auto" />
      ) : collapsed ? (
        <RailTooltip label={t('nav.expand')} hint={SIDEBAR_TOGGLE_SHORTCUT}>
          <button
            type="button"
            onClick={onToggle}
            aria-label={t('nav.expand')}
            aria-keyshortcuts={SIDEBAR_TOGGLE_ARIA}
            className="group relative mx-auto flex size-[40px] shrink-0 items-center justify-center rounded-[10px] text-neutral-100 outline-none transition-colors duration-150 hover:bg-white/[0.07] focus-visible:bg-white/[0.07] focus-visible:ring-2 focus-visible:ring-white/30 motion-reduce:transition-none"
          >
            <AfterLeadLogo
              markOnly
              onDark
              className="h-[20px] w-auto transition-opacity duration-150 group-hover:opacity-0 group-focus-visible:opacity-0 motion-reduce:transition-none"
            />
            <PanelLeftOpen
              aria-hidden
              className="pointer-events-none absolute size-[20px] !opacity-0 transition-opacity duration-150 [stroke-width:1.75] group-hover:!opacity-100 group-focus-visible:!opacity-100 motion-reduce:transition-none rtl:-scale-x-100"
            />
          </button>
        </RailTooltip>
      ) : (
        <>
          <div className="min-w-0 flex-1 overflow-hidden">
            <AfterLeadLogo onDark className="h-[18px] w-[151px] max-w-none" />
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={onToggle}
                aria-label={t('nav.collapse')}
                aria-keyshortcuts={SIDEBAR_TOGGLE_ARIA}
                className={cn(
                  'flex size-[28px] shrink-0 items-center justify-center rounded-[8px] text-[#e3e3e3] transition-colors hover:bg-white/10 hover:text-white motion-reduce:transition-none',
                  sidebarEase,
                )}
              >
                <PanelLeftClose className="size-4 rtl:-scale-x-100" />
              </button>
            </TooltipTrigger>
            <TooltipContent side={locale === 'ar' ? 'left' : 'right'} sideOffset={8}>
              {t('nav.collapse')}
              <span className="opacity-60">{SIDEBAR_TOGGLE_SHORTCUT}</span>
            </TooltipContent>
          </Tooltip>
        </>
      )}
    </div>
  )
}

export function ShellFrame({
  sidebar,
  children,
  collapsed = false,
}: {
  sidebar: ReactNode
  children: ReactNode
  collapsed?: boolean
}) {
  const motionEnabled = useMotionEnabled()

  return (
    <div className={cn(academyShell, 'flex h-svh bg-surface-0')}>
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? SIDEBAR_RAIL_WIDTH : SIDEBAR_WIDTH }}
        transition={motionEnabled ? MOTION_SPRING.snappy : { duration: 0 }}
        className="flex h-full min-h-0 shrink-0 flex-col overflow-hidden bg-surface-0 px-[8px] pb-[8px] pt-[8px] text-[13px] leading-[20px] font-[450] tracking-normal text-[#e3e3e3] antialiased"
        style={shopifyFont}
      >
        {sidebar}
      </motion.aside>
      {/* §9: white main panel radius 16px floating inside dark shell (8px gap) */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden pe-2 pb-2 pt-2">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-surface-1 shadow-card">
          {children}
        </div>
      </div>
    </div>
  )
}
