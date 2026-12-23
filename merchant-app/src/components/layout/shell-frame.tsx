import { MOTION_SPRING, useMotionEnabled } from '@afterlead/ui'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { motion } from 'motion/react'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode, type RefObject } from 'react'

import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { RailTooltip } from '@/components/layout/sidebar-rail'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { academyShell } from '@/lib/academy-ui'
import { cachedAppearance } from '@/lib/appearance'
import { notifyClientPrefsChanged } from '@/lib/client-prefs-sync'
import { SIDEBAR_TOGGLE_ARIA, SIDEBAR_TOGGLE_SHORTCUT } from '@/lib/keyboard-shortcuts'
import { useI18n } from '@/lib/i18n'
import { storageGet, storageSet } from '@/lib/storage'
import { cn } from '@/lib/utils'

/** Width of the collapsed icon rail (px). */
export const SIDEBAR_RAIL_WIDTH = 64
/** Settings mode: icon rail next to the 240 px settings nav. */
export const SETTINGS_RAIL_WIDTH = 60
export const SETTINGS_NAV_WIDTH = 240
/** Fallback when `--erp-sidebar-expanded-width` is unset (Shopify 2026 default). */
const SIDEBAR_WIDTH_FALLBACK = 220

function readExpandedSidebarWidth(): number {
  if (typeof document === 'undefined') return SIDEBAR_WIDTH_FALLBACK
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--erp-sidebar-expanded-width').trim()
  const n = parseFloat(raw)
  return Number.isFinite(n) && n > 0 ? n : SIDEBAR_WIDTH_FALLBACK
}

function readCollapsed(userId: string | null | undefined): boolean {
  try {
    const perUser =
      userId != null
        ? storageGet<'0' | '1'>('sidebarCollapsed', { identity: { userId } })
        : null
    const device = storageGet<'0' | '1'>('sidebarCollapsed')
    const stored = perUser ?? device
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
        const flag = next ? ('1' as const) : ('0' as const)
        if (userId) storageSet('sidebarCollapsed', flag, { identity: { userId } })
        // Last state on this device: drives the boot skeleton before the user is known.
        storageSet('sidebarCollapsed', flag)
      } catch {
        /* ignore private mode */
      }
      notifyClientPrefsChanged(userId ?? null, null)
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

const sidebarEase = 'duration-300 ease-[var(--motion-ease-enter)] motion-reduce:transition-none'

/** Même famille que `--font-sans` (Nunito) — plus d’Inter dédié sidebar (~200 Ko). */
export const shopifyFont = {
  fontFamily: 'var(--font-sans)',
  fontSynthesis: 'none',
} as const

/** Primary sidebar row — Shopify 2026 §6 (30×13px pill, #dcdcdc). */
export function shellNavClass({ isActive, collapsed }: { isActive: boolean; collapsed?: boolean }) {
  return cn(
    'text-nav relative flex h-[30px] items-center rounded-[13px] px-[8px] text-[#dcdcdc] transition-[background-color,color,box-shadow] duration-150 ease-[var(--motion-ease-enter)] motion-reduce:transition-none',
    'hover:bg-white/[0.06] hover:text-[#dcdcdc] [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-[#dcdcdc]',
    collapsed ? 'justify-center px-0' : 'gap-[8px]',
    isActive && 'sidebar-row-active',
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
  expanded,
  toggleRef,
}: {
  collapsed: boolean
  onToggle: () => void
  /** False when the control must not open anything (rare). */
  canExpand?: boolean
  /** When the control opens an overlay drawer, reflect open state for a11y. */
  expanded?: boolean
  /** Focus target after closing the overlay drawer (tablet brand control). */
  toggleRef?: RefObject<HTMLButtonElement | null>
}) {
  const { t, locale } = useI18n()
  return (
    <div className={cn('mb-[8px] flex h-12 shrink-0 items-center', collapsed ? 'justify-center' : 'gap-[8px] px-[8px]')}>
      {collapsed && !canExpand ? (
        <AfterLeadLogo markOnly onDark className="h-[20px] w-auto" />
      ) : collapsed ? (
        <RailTooltip label={t('nav.expand')} hint={SIDEBAR_TOGGLE_SHORTCUT}>
          <button
            ref={toggleRef}
            type="button"
            onClick={onToggle}
            aria-label={expanded ? t('nav.closeMenu') : t('nav.openMenu')}
            aria-expanded={expanded}
            aria-controls={expanded != null ? 'app-nav-drawer' : undefined}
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

export type ShellLayoutMode = 'desktop' | 'tablet' | 'phone'

export function ShellFrame({
  sidebar,
  children,
  collapsed = false,
  layoutMode = 'desktop',
  settingsRail = false,
  settingsNav,
  settingsNavOpen = false,
}: {
  sidebar?: ReactNode
  children: ReactNode
  collapsed?: boolean
  /** phone = no rail, flush panel; tablet = 64 px rail + drawer overlays; desktop = current. */
  layoutMode?: ShellLayoutMode
  /** Settings chrome: 60 px rail (width animates 250 ms). */
  settingsRail?: boolean
  settingsNav?: ReactNode
  settingsNavOpen?: boolean
}) {
  const motionEnabled = useMotionEnabled()
  const [expandedWidth, setExpandedWidth] = useState(readExpandedSidebarWidth)
  const phone = layoutMode === 'phone'
  const tablet = layoutMode === 'tablet'

  useEffect(() => {
    const sync = () => setExpandedWidth(readExpandedSidebarWidth())
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] })
    return () => observer.disconnect()
  }, [])

  const railWidth = settingsRail ? SETTINGS_RAIL_WIDTH : SIDEBAR_RAIL_WIDTH
  const asideWidth = phone ? 0 : tablet || collapsed || settingsRail ? railWidth : expandedWidth
  const navWidth = !phone && settingsNavOpen ? SETTINGS_NAV_WIDTH : 0

  return (
    <div className={cn(academyShell, 'flex h-svh bg-surface-0')}>
      {!phone ? (
        <motion.aside
          initial={false}
          animate={{ width: asideWidth }}
          transition={
            settingsRail || !motionEnabled
              ? { duration: motionEnabled ? 0.25 : 0, ease: [0.2, 0.8, 0, 1] }
              : MOTION_SPRING.snappy
          }
          className={cn(
            'flex h-full min-h-0 shrink-0 flex-col overflow-hidden bg-sidebar px-[8px] pb-[8px] pt-[8px] text-nav font-[450] tracking-[-0.13px] text-sidebar-foreground antialiased',
            settingsRail && 'shell-rail-settings',
          )}
          style={shopifyFont}
        >
          {sidebar}
        </motion.aside>
      ) : null}
      {!phone ? (
        <div
          data-testid="settings-nav-slot"
          className="shell-settings-nav h-full min-h-0 shrink-0 overflow-hidden bg-[var(--sidebar)]"
          style={{ width: navWidth }}
        >
          {settingsNavOpen ? settingsNav : null}
        </div>
      ) : null}
      {/* §5: main panel radius 16px, 4px inset — phone: full bleed, no top radius */}
      <div
        className={cn(
          'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden',
          phone
            ? 'p-0'
            : 'pb-[var(--panel-inset)] pt-[var(--panel-inset)] pe-[var(--panel-inset)]',
        )}
      >
        <div
          className={cn(
            'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface-1 shadow-card',
            phone ? 'rounded-none' : 'rounded-[var(--radius-panel)]',
          )}
        >
          {children}
        </div>
      </div>
    </div>
  )
}
