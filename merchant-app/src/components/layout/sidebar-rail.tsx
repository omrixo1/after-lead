import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useMatch, useResolvedPath } from 'react-router-dom'
import { RollingNumber } from '@afterlead/ui'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useI18n } from '@/lib/i18n'
import { groupNavByHeading } from '@/lib/merchant-nav'
import { cn } from '@/lib/utils'

/**
 * Collapsed sidebar (64 px icon rail): 40 px targets centred with 12 px gutters,
 * active section filled + accent bar on the inline-start edge, name in a tooltip,
 * sub-pages in a flyout (hover or click / tap).
 */
export function railItemClass(active: boolean) {
  return cn(
    'relative mx-auto flex size-[40px] shrink-0 items-center justify-center rounded-[10px] text-neutral-400 outline-none transition-colors duration-100',
    'hover:bg-white/[0.07] hover:text-neutral-100 focus-visible:ring-2 focus-visible:ring-white/30 [&_svg]:size-[20px] [&_svg]:shrink-0 [&_svg]:[stroke-width:1.75]',
    active &&
      'bg-erp-surface-toolbar text-erp-text-on-toolbar hover:bg-erp-surface-toolbar before:absolute before:-start-[12px] before:inset-y-[8px] before:w-[2px] before:rounded-e-full before:bg-brand-orange',
  )
}

/** Vertical stack of rail items: 8 px between targets. */
export const railStackClass = 'flex flex-col gap-[8px]'

export function RailBadge({ value, label }: { value: string | null; label?: string }) {
  if (!value) return null
  return (
    <span
      aria-label={label}
      className="pointer-events-none absolute -end-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-body-xs font-semibold leading-none text-primary-foreground tabular-nums ring-2 ring-surface-0"
    >
      <RollingNumber value={value} />
    </span>
  )
}

/** Measured from the 40 px target: clears the 12 px rail gutter plus 8 px of air. */
export const RAIL_FLYOUT_OFFSET = 20

export function useRailSide() {
  const { locale } = useI18n()
  return locale === 'ar' ? 'left' : 'right'
}

/** Rail tooltip: the item name (+ optional hint such as a shortcut or a count). */
export function RailTooltip({ label, hint, children }: { label: string; hint?: string | null; children: ReactNode }) {
  const side = useRailSide()
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side} sideOffset={RAIL_FLYOUT_OFFSET}>
        {label}
        {hint ? <span className="opacity-60">{hint}</span> : null}
      </TooltipContent>
    </Tooltip>
  )
}

export function RailLink({
  to,
  end,
  icon,
  label,
  badge,
  badgeLabel,
}: {
  to: string
  end?: boolean
  icon: ReactNode
  label: string
  badge?: string | null
  badgeLabel?: string
}) {
  const resolved = useResolvedPath(to)
  const isActive = useMatch({ path: resolved.pathname, end: Boolean(end) }) != null
  // Tooltip's Slot would stringify a className function, so the active state is resolved here.
  return (
    <RailTooltip label={label} hint={badgeLabel}>
      <NavLink to={to} end={end} aria-label={label} className={railItemClass(isActive)}>
        {icon}
        <RailBadge value={badge ?? null} />
      </NavLink>
    </RailTooltip>
  )
}

export type RailFlyoutItem = {
  id: string
  to: string
  end?: boolean
  label: string
  badge?: string | null
  /** Translated sub-heading; consecutive items sharing it are grouped under it. */
  heading?: string
}

const HOVER_OPEN_MS = 80
const HOVER_CLOSE_MS = 180

/**
 * Section icon: mouse hover opens the flyout (closes on leave); a click or tap pins it open
 * until a link is chosen, Escape, or a click outside.
 */
export function RailGroup({
  icon,
  label,
  active,
  items,
  badge,
  badgeLabel,
}: {
  icon: ReactNode
  label: string
  active: boolean
  items: RailFlyoutItem[]
  badge?: string | null
  badgeLabel?: string
}) {
  const side = useRailSide()
  const [open, setOpen] = useState(false)
  const pinned = useRef(false)
  const timer = useRef<number | null>(null)

  const clearTimer = () => {
    if (timer.current != null) window.clearTimeout(timer.current)
    timer.current = null
  }
  const schedule = (next: boolean, ms: number) => {
    clearTimer()
    timer.current = window.setTimeout(() => setOpen(next), ms)
  }
  useEffect(() => clearTimer, [])

  const onHoverEnter = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    schedule(true, HOVER_OPEN_MS)
  }
  const onHoverLeave = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || pinned.current) return
    schedule(false, HOVER_CLOSE_MS)
  }

  const renderLink = (item: RailFlyoutItem) => (
    <NavLink
      key={item.id}
      to={item.to}
      end={item.end}
      onClick={() => {
        clearTimer()
        pinned.current = false
        setOpen(false)
      }}
      className={({ isActive }) =>
        cn(
          'flex h-9 items-center gap-2 rounded-[8px] px-2 text-body-md text-foreground/80 outline-none transition-colors duration-100 hover:bg-muted hover:text-foreground focus-visible:bg-muted',
          isActive && 'bg-muted font-medium text-foreground',
        )
      }
    >
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.badge ? (
        <span className="shrink-0 rounded-full bg-primary/15 px-1.5 text-badge tabular-nums text-primary">
          {item.badge}
        </span>
      ) : null}
    </NavLink>
  )

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        clearTimer()
        if (!next) pinned.current = false
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={badgeLabel ? `${label} — ${badgeLabel}` : label}
          aria-haspopup="menu"
          className={railItemClass(active)}
          onPointerEnter={onHoverEnter}
          onPointerLeave={onHoverLeave}
          onClick={(e) => {
            clearTimer()
            if (open && !pinned.current) {
              // Opened by hover: the click pins it instead of closing it.
              pinned.current = true
              e.preventDefault()
              return
            }
            pinned.current = !open
          }}
        >
          {icon}
          <RailBadge value={badge ?? null} />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side={side}
        align="start"
        sideOffset={RAIL_FLYOUT_OFFSET}
        className="w-auto min-w-[220px] p-1.5"
        onPointerEnter={onHoverEnter}
        onPointerLeave={onHoverLeave}
        onOpenAutoFocus={(e) => {
          if (!pinned.current) e.preventDefault()
        }}
      >
        <p className="flex items-center gap-2 px-2 pb-1 pt-1.5 text-label-sm font-medium text-foreground">
          <span className="truncate">{label}</span>
          {badgeLabel ? (
            <span className="ms-auto shrink-0 text-badge text-muted-foreground">{badgeLabel}</span>
          ) : null}
        </p>
        <nav aria-label={label} className="flex flex-col gap-px">
          {groupNavByHeading(items).map((group, i) => (
            <Fragment key={group.heading ?? `_${i}`}>
              {group.heading ? (
                <p className="px-2 pb-0.5 pt-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {group.heading}
                </p>
              ) : null}
              {group.items.map(renderLink)}
            </Fragment>
          ))}
        </nav>
      </PopoverContent>
    </Popover>
  )
}
