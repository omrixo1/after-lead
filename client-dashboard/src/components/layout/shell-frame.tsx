import '@fontsource-variable/inter'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { MOTION_SPRING, useMotionEnabled } from '@afterlead/ui'
import { motion } from 'motion/react'
import { useCallback, useState, type ReactNode } from 'react'

import { AfterLeadLogo } from '@/components/layout/after-lead-logo'
import { Button } from '@/components/ui/button'
import { academyShell } from '@/lib/academy-ui'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const SIDEBAR_COLLAPSED_KEY = 'erp-sidebar-collapsed'

export function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1'
    } catch {
      return false
    }
  })

  const toggle = useCallback(() => {
    setCollapsed((current) => {
      const next = !current
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0')
      } catch {
        /* ignore private mode */
      }
      return next
    })
  }, [])

  return { collapsed, toggle }
}

const sidebarEase = 'duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none'

export const shopifyFont = {
  fontFamily: '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif',
  fontSynthesis: 'none',
} as const

export function shellNavClass({ isActive, collapsed }: { isActive: boolean; collapsed?: boolean }) {
  return cn(
    'flex h-[32px] items-center rounded-[8px] text-[13px] font-[450] leading-[20px] tracking-normal text-[#e3e3e3] hover:bg-white/10 hover:text-white [&_svg]:size-5 [&_svg]:shrink-0',
    collapsed ? 'justify-center px-0' : 'gap-[8px] px-[8px]',
    isActive && 'bg-[#303030] font-[550] text-white',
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
  label,
}: {
  collapsed: boolean
  onToggle: () => void
  /** Suffixe à droite du logo (ex. « Admin »). */
  label?: string
}) {
  const { t } = useI18n()
  const logoClass = label
    ? 'block h-[14px] w-auto max-w-[118px] shrink-0'
    : 'h-[18px] w-[151px] max-w-none'
  return (
    <div className={cn('mb-[8px] flex h-12 shrink-0 items-center', collapsed ? 'justify-center' : 'gap-[8px] px-[8px]')}>
      {collapsed ? (
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onToggle}
          aria-label={t('nav.expand')}
          className={cn(
            'group relative size-7 rounded-lg text-neutral-200 transition-colors hover:bg-white/10 hover:text-white motion-reduce:transition-none',
            sidebarEase,
          )}
        >
          <AfterLeadLogo
            markOnly
            onDark
            className={cn(
              'h-[18px] w-auto transition-opacity group-hover:opacity-0 motion-reduce:transition-none',
              sidebarEase,
            )}
          />
          <PanelLeftOpen
            className={cn(
              'pointer-events-none absolute size-4 !opacity-0 transition-opacity group-hover:!opacity-100 motion-reduce:transition-none',
              sidebarEase,
            )}
          />
        </Button>
      ) : (
        <>
          <div className="flex min-w-0 flex-1 items-end gap-1.5 overflow-hidden">
            <AfterLeadLogo onDark className={logoClass} />
            {label ? (
              <span className="shrink-0 text-[14px] font-light leading-none tracking-[-0.02em] text-white/70">
                {label}
              </span>
            ) : null}
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onToggle}
            aria-label={t('nav.collapse')}
            className={cn(
              'size-7 shrink-0 rounded-lg text-neutral-200 transition-colors hover:bg-white/10 hover:text-white motion-reduce:transition-none',
              sidebarEase,
            )}
          >
            <PanelLeftClose className="size-4" />
          </Button>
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
    <div className={cn(academyShell, 'flex h-svh bg-[#0a0a0a]')}>
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 52 : 240 }}
        transition={motionEnabled ? MOTION_SPRING.snappy : { duration: 0 }}
        className="flex shrink-0 flex-col overflow-x-hidden bg-[#0a0a0a] px-[8px] pb-[8px] text-[13px] leading-[20px] font-[450] tracking-normal text-white antialiased"
        style={shopifyFont}
      >
        {sidebar}
      </motion.aside>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-[12px] bg-[#f7f7f7] dark:bg-[#1a1a1a]">
        {children}
      </div>
    </div>
  )
}
