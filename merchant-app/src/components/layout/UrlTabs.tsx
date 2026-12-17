import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { AnimatedTabs } from '@afterlead/ui'
import { cn } from '@/lib/utils'

export type UrlTabDef = {
  id: string
  label: string
  count?: number
}

/** DOM node at the end of the tab bar row (null outside UrlTabs / before mount). */
const TabBarActionsSlot = createContext<HTMLElement | null>(null)

/**
 * Page-level action buttons (create, refresh, export…). Inside a `UrlTabs` they
 * render on the tab bar row, aligned to the end, so the page does not spend a
 * separate line on them. Outside tabs (page routed standalone) they render
 * inline in a wrapper using `fallbackClassName`.
 */
export function TabBarActions({
  children,
  fallbackClassName,
}: {
  children: ReactNode
  fallbackClassName?: string
}) {
  const slot = useContext(TabBarActionsSlot)
  if (slot) return createPortal(children, slot)
  return <div className={fallbackClassName}>{children}</div>
}

/** URL-driven page tabs (`?tab=`) — underline bar + sliding indicator (Livraison style). */
export function UrlTabs({
  tabs,
  /** Valid `?tab=` values not shown in the tab bar (e.g. advanced sub-pages). */
  extraTabIds,
  param = 'tab',
  className,
  listClassName,
  /** Padding / alignment on the tab bar row only (panel scroll pads live on the scroller). */
  barClassName,
  ariaLabel,
  /** Always-visible actions at the end of the tab bar row (every tab). */
  actions,
  children,
}: {
  tabs: readonly UrlTabDef[]
  extraTabIds?: readonly string[]
  param?: string
  className?: string
  listClassName?: string
  barClassName?: string
  ariaLabel?: string
  actions?: ReactNode
  children: (tab: string) => ReactNode
}) {
  const [params, setParams] = useSearchParams()
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const raw = params.get(param)
  const validIds = useMemo(
    () => new Set([...tabs.map((t) => t.id), ...(extraTabIds ?? [])]),
    [tabs, extraTabIds],
  )
  const active = raw && validIds.has(raw) ? raw : tabs[0]!.id
  const tabBarValue = tabs.some((t) => t.id === active) ? active : tabs[0]!.id

  function setTab(id: string) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (id === tabs[0]!.id) next.delete(param)
        else next.set(param, id)
        return next
      },
      { replace: true },
    )
  }

  return (
    <div className={cn('flex min-h-0 flex-1 flex-col gap-4', className)}>
      <div data-skeleton-block="tabs" className={cn('flex shrink-0 items-stretch', barClassName)}>
        <AnimatedTabs
          variant="underline"
          ariaLabel={ariaLabel}
          className={cn('mb-0 min-w-0 flex-1', listClassName)}
          items={tabs.map((t) => ({ id: t.id, label: t.label, count: t.count }))}
          value={tabBarValue}
          onChange={setTab}
        />
        {/* Hidden while empty so the tab bar keeps the full width. */}
        <div
          ref={setSlot}
          className="flex shrink-0 items-center gap-1.5 border-b border-neutral-200/90 ps-2 empty:hidden dark:border-white/[0.08]"
        >
          {actions}
        </div>
      </div>
      <TabBarActionsSlot.Provider value={slot}>
        {/* Remount immediately on tab change — never linger on the old panel (old → skeleton → new). */}
        <div key={active} role="tabpanel" className="flex min-h-0 flex-1 flex-col outline-none">
          {children(active)}
        </div>
      </TabBarActionsSlot.Provider>
    </div>
  )
}
