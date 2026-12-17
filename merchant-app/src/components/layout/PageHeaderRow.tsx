import { motion } from 'motion/react'
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { formatBadgeCount, MOTION_SPRING, RollingNumber, useMotionEnabled } from '@afterlead/ui'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type SegmentTabItem<T extends string = string> = {
  id: T
  label: string
  count?: number | null
  /** Exact locale count for title / aria when the badge is capped. */
  countLabel?: string
  /** Mute the count (e.g. 0). */
  countMuted?: boolean
  /** Emphasize the count in critical colour (e.g. errors > 0). */
  countCritical?: boolean
  /** One-shot pulse class on the count (scan error feedback). */
  countPulse?: boolean
}

/** Commandes segmented pills: the `--segment-active` pill slides between tabs, never an underline. */
export function SegmentTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  items: ReadonlyArray<SegmentTabItem<T>>
  value: T
  onChange: (id: T) => void
  ariaLabel?: string
  className?: string
}) {
  const motionEnabled = useMotionEnabled()
  const layoutId = useId()
  const listRef = useRef<HTMLDivElement>(null)

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = items.findIndex((it) => it.id === value)
    if (idx < 0) return
    const last = items.length - 1
    const step = getComputedStyle(e.currentTarget).direction === 'rtl' ? -1 : 1
    let next = -1
    if (e.key === 'ArrowRight') next = (idx + step + items.length) % items.length
    else if (e.key === 'ArrowLeft') next = (idx - step + items.length) % items.length
    else if (e.key.toLowerCase() === 'home') next = 0
    else if (e.key.toLowerCase() === 'end') next = last
    if (next < 0) return
    e.preventDefault()
    const id = items[next]!.id
    onChange(id)
    listRef.current?.querySelector<HTMLButtonElement>(`[data-tab-id="${CSS.escape(id)}"]`)?.focus()
  }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn(
        'flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        className,
      )}
    >
      {items.map((tab) => {
        const on = tab.id === value
        const badge = formatBadgeCount(tab.count)
        const exact =
          tab.countLabel ??
          (tab.count != null && tab.count > 0
            ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(tab.count)
            : null)
        const a11y = exact != null ? `${tab.label} · ${exact}` : tab.label
        return (
          <Button
            key={tab.id}
            type="button"
            variant="tertiary"
            size="sm"
            role="tab"
            data-tab-id={tab.id}
            aria-selected={on}
            aria-label={a11y}
            title={exact ?? undefined}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={cn(
              'relative shrink-0 shadow-none',
              on ? 'text-foreground hover:bg-transparent' : 'text-muted-foreground hover:bg-surface-fill',
            )}
          >
            {on ? (
              <motion.span
                layoutId={layoutId}
                aria-hidden
                className="absolute inset-0 rounded-[inherit] bg-[var(--segment-active)]"
                transition={motionEnabled ? MOTION_SPRING.snappy : { duration: 0 }}
              />
            ) : null}
            <span className="relative" aria-hidden>
              {tab.label}
            </span>
            {badge ? (
              <RollingNumber
                value={badge}
                className={cn(
                  'relative text-erp-xs font-medium tabular-nums',
                  tab.countCritical
                    ? 'text-critical-strong'
                    : tab.countMuted
                      ? 'text-muted-foreground/50'
                      : 'text-muted-foreground',
                  tab.countPulse && 'animate-[exp-count-pulse_400ms_ease-out]',
                )}
              />
            ) : null}
          </Button>
        )
      })}
    </div>
  )
}

/** Page header row under the shell topbar (48 px, as Commandes): tabs or meta at the start, actions at the end. */
export function PageHeaderRow({
  children,
  actions,
  className,
}: {
  children?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <div
      data-skeleton-block="header"
      className={cn('flex h-12 items-center gap-2 px-5 max-md:px-3', className)}
    >
      {children}
      {actions ? <div className="ms-auto flex min-w-0 shrink-0 items-center gap-1.5">{actions}</div> : null}
    </div>
  )
}
