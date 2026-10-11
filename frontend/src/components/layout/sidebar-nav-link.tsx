import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'

import { topbarTabIconActiveClass, topbarTabIconClass } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

const SIDEBAR_MOTION =
  'transition-[background-color,color,box-shadow,transform] duration-200 ease-out motion-reduce:transition-none'

export function sidebarNavSubLinkClass(isActive: boolean) {
  return cn(
    'relative z-10 flex w-full items-center rounded-lg py-1.5 pl-9 pr-2 text-sm outline-none',
    SIDEBAR_MOTION,
    'focus-visible:ring-2 focus-visible:ring-slate-300/50',
    isActive
      ? cn('font-medium', topbarTabIconActiveClass)
      : 'text-[#525866] hover:text-[#121212] dark:text-muted-foreground dark:hover:text-foreground',
  )
}

export function sidebarNavExpandedClass(isActive: boolean) {
  return cn(
    'relative z-10 flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm font-medium outline-none',
    SIDEBAR_MOTION,
    'focus-visible:ring-2 focus-visible:ring-slate-300/50',
    isActive
      ? 'bg-transparent text-[#121212] dark:text-foreground'
      : 'text-[#525866] hover:bg-[#F5F5F5]/90 dark:text-muted-foreground dark:hover:bg-white/5',
  )
}

export function sidebarNavRailClass(isActive: boolean) {
  return cn(
    'relative z-10 mx-auto flex size-9 min-h-9 shrink-0 items-center justify-center rounded-lg px-0 py-0 outline-none',
    SIDEBAR_MOTION,
    'focus-visible:ring-2 focus-visible:ring-slate-300/70 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-border dark:focus-visible:ring-offset-card',
    isActive
      ? 'bg-transparent text-[#121212] dark:text-foreground'
      : 'text-[#525866] hover:bg-[#F5F5F5]/90 dark:text-muted-foreground dark:hover:bg-white/5',
  )
}

type SidebarNavItemGroupProps = {
  children: ReactNode
  className?: string
  /** Réévalue la position de l’indicateur (ex. recherche, sections repliables). */
  layoutKey?: string
}

export function SidebarNavItemGroup({ children, className, layoutKey }: SidebarNavItemGroupProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const location = useLocation()
  const [indicator, setIndicator] = useState({ top: 0, left: 0, width: 0, height: 0, opacity: 0 })

  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return

    const update = () => {
      const activeEl =
        container.querySelector<HTMLElement>('[data-sidebar-nav-active="true"]') ??
        container.querySelector<HTMLElement>('a[aria-current="page"]')
      if (!activeEl) {
        setIndicator((prev) => (prev.opacity === 0 ? prev : { ...prev, opacity: 0 }))
        return
      }
      const containerRect = container.getBoundingClientRect()
      const activeRect = activeEl.getBoundingClientRect()
      setIndicator({
        top: activeRect.top - containerRect.top + container.scrollTop,
        left: activeRect.left - containerRect.left + container.scrollLeft,
        width: activeRect.width,
        height: activeRect.height,
        opacity: 1,
      })
    }

    update()
    const observer = new ResizeObserver(update)
    observer.observe(container)
    for (const child of container.querySelectorAll('a, button')) {
      observer.observe(child)
    }
    return () => observer.disconnect()
  }, [location.pathname, location.search, layoutKey])

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <div
        aria-hidden
        className={cn(
          'pointer-events-none absolute rounded-lg bg-[#E5E8EC] dark:bg-white/10',
          'transition-[top,left,width,height,opacity] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none',
        )}
        style={{
          top: indicator.top,
          left: indicator.left,
          width: indicator.width,
          height: indicator.height,
          opacity: indicator.opacity,
        }}
      />
      {children}
    </div>
  )
}

export function sidebarNavIconClass(isActive: boolean) {
  return cn(
    'size-[18px] shrink-0 stroke-[1.75] transition-colors duration-200 ease-out motion-reduce:transition-none',
    isActive ? topbarTabIconActiveClass : topbarTabIconClass,
  )
}

export const sidebarNavBrandIconClass =
  'size-[18px] shrink-0 text-[#0081FB] transition-colors duration-200 ease-out motion-reduce:transition-none dark:text-[#60A5FA]'

export function brandNavIconClass(size: 'xs' | 'sm' | 'md' | 'lg' = 'md') {
  const sizeClass =
    size === 'xs'
      ? 'size-3'
      : size === 'sm'
        ? 'size-4'
        : size === 'lg'
          ? 'size-6'
          : 'size-[18px]'
  return cn(
    sizeClass,
    'shrink-0 text-[#0081FB] transition-colors duration-200 ease-out motion-reduce:transition-none dark:text-[#60A5FA]',
  )
}

export function resolveSidebarNavIconClass(isActive: boolean, brandIcon?: boolean) {
  return brandIcon ? sidebarNavBrandIconClass : sidebarNavIconClass(isActive)
}
