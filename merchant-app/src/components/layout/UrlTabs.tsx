import { useMemo, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { AnimatedTabs, MOTION_TRANSITION, useMotionEnabled } from '@afterlead/ui'
import { cn } from '@/lib/utils'

export type UrlTabDef = {
  id: string
  label: string
  count?: number
}

/** URL-driven page tabs (`?tab=`) — underline bar + sliding indicator (Livraison style). */
export function UrlTabs({
  tabs,
  /** Valid `?tab=` values not shown in the tab bar (e.g. advanced sub-pages). */
  extraTabIds,
  param = 'tab',
  className,
  listClassName,
  ariaLabel,
  children,
}: {
  tabs: readonly UrlTabDef[]
  extraTabIds?: readonly string[]
  param?: string
  className?: string
  listClassName?: string
  ariaLabel?: string
  children: (tab: string) => ReactNode
}) {
  const [params, setParams] = useSearchParams()
  const motionEnabled = useMotionEnabled()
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
      <AnimatedTabs
        variant="underline"
        ariaLabel={ariaLabel}
        className={cn('mb-0 shrink-0', listClassName)}
        items={tabs.map((t) => ({ id: t.id, label: t.label, count: t.count }))}
        value={tabBarValue}
        onChange={setTab}
      />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={active}
          role="tabpanel"
          className="flex min-h-0 flex-1 flex-col outline-none"
          initial={motionEnabled ? { opacity: 0, y: 4 } : false}
          animate={{ opacity: 1, y: 0 }}
          exit={motionEnabled ? { opacity: 0, y: -2 } : undefined}
          transition={motionEnabled ? MOTION_TRANSITION.fast : { duration: 0 }}
        >
          {children(active)}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
