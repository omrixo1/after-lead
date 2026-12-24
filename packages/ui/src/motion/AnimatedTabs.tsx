import { motion } from 'motion/react'
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'

import { cn } from '../cn'
import { formatBadgeCount } from '../format-badge-count'
import { useMotionEnabled } from './motion-env'
import { MOTION_SPRING } from './tokens'

export type AnimatedTabItem = {
  id: string
  label: string
  count?: number
  /** Exact count for title / aria when the visible badge is capped (e.g. « 1 248 »). */
  countLabel?: string
}

/**
 * Onglets / contrôle segmenté partagés : la pastille (ou le soulignement)
 * glisse entre les onglets via un `layoutId` commun.
 * Variante `underline` = sélecteur de page (bordure basse + indicateur),
 * horizontal scroller with edge fades; active tab scrolls into view.
 */
export function AnimatedTabs({
  items,
  value,
  onChange,
  variant = 'pill',
  ariaLabel,
  className,
  itemClassName,
  indicatorClassName,
}: {
  items: AnimatedTabItem[]
  value: string
  onChange: (id: string) => void
  variant?: 'pill' | 'underline' | 'track'
  ariaLabel?: string
  className?: string
  /** Taille/espacement des onglets (ex. onglets de page plus grands). */
  itemClassName?: string
  /** Couleur de l’indicateur glissant (ex. `bg-primary`). */
  indicatorClassName?: string
}) {
  const enabled = useMotionEnabled()
  const layoutId = useId()
  const listRef = useRef<HTMLDivElement>(null)
  const underline = variant === 'underline'
  const track = variant === 'track'
  const [fade, setFade] = useState({ start: false, end: false })

  const focusTab = useCallback((id: string) => {
    const root = listRef.current
    if (!root) return
    const el = root.querySelector<HTMLButtonElement>(`[data-tab-id="${CSS.escape(id)}"]`)
    el?.focus()
  }, [])

  const updateFades = useCallback(() => {
    const root = listRef.current
    if (!root || !underline) return
    const { scrollLeft, scrollWidth, clientWidth } = root
    const max = scrollWidth - clientWidth
    setFade({
      start: scrollLeft > 2,
      end: max > 2 && scrollLeft < max - 2,
    })
  }, [underline])

  useEffect(() => {
    const root = listRef.current
    if (!root || !underline) return
    updateFades()
    root.addEventListener('scroll', updateFades, { passive: true })
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateFades) : null
    ro?.observe(root)
    return () => {
      root.removeEventListener('scroll', updateFades)
      ro?.disconnect()
    }
  }, [underline, items.length, updateFades])

  useEffect(() => {
    const root = listRef.current
    if (!root) return
    const el = root.querySelector<HTMLButtonElement>(`[data-tab-id="${CSS.escape(value)}"]`)
    el?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
  }, [value, items])

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (!items.length) return
      const idx = items.findIndex((it) => it.id === value)
      if (idx < 0) return
      const last = items.length - 1
      let next = -1
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = idx === last ? 0 : idx + 1
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = idx === 0 ? last : idx - 1
      else if (e.key === 'Home') next = 0
      else if (e.key === 'End') next = last
      if (next < 0) return
      e.preventDefault()
      const id = items[next]!.id
      onChange(id)
      focusTab(id)
    },
    [items, value, onChange, focusTab],
  )

  const list = (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn(
        underline
          ? 'flex w-full min-w-0 items-center gap-0.5 overflow-x-auto border-b border-neutral-200/90 dark:border-white/[0.08] [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden'
          : track
            ? 'inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-[10px] bg-[#ececee] p-[3px] dark:bg-white/10 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden'
            : 'inline-flex items-center gap-0.5 rounded-full bg-neutral-100 p-0.5 dark:bg-white/10',
        !underline && className,
      )}
    >
      {items.map((item) => {
        const active = item.id === value
        const badge = formatBadgeCount(item.count)
        const exact =
          item.countLabel ??
          (item.count != null && item.count > 0
            ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(item.count)
            : null)
        const a11y =
          exact != null ? `${item.label} · ${exact}` : item.label
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            data-tab-id={item.id}
            aria-selected={active}
            aria-label={a11y}
            title={exact ?? undefined}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.id)}
            className={cn(
              'text-button relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap outline-none transition-colors duration-200',
              'focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              underline
                ? cn(
                    'text-body-md rounded-t-md px-3.5 py-2.5',
                    active
                      ? 'text-neutral-950 dark:text-white'
                      : 'text-neutral-500 hover:bg-neutral-50 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-white/[0.04] dark:hover:text-neutral-100',
                  )
                : track
                  ? cn(
                      'text-button rounded-[8px] px-3 py-1.5',
                      active
                        ? 'text-neutral-950 dark:text-white'
                        : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white',
                    )
                  : cn(
                    'rounded-full px-2.5 py-1',
                    active
                      ? 'text-white dark:text-neutral-900'
                      : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white',
                  ),
              itemClassName,
            )}
          >
            {active ? (
              <motion.span
                layoutId={layoutId}
                aria-hidden
                className={cn(
                  'absolute',
                  underline
                    ? 'inset-x-2 -bottom-px h-[2px] rounded-full bg-primary'
                    : track
                      ? 'inset-0 rounded-[8px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] dark:bg-neutral-100'
                      : 'inset-0 rounded-full bg-neutral-900 dark:bg-neutral-100',
                  indicatorClassName,
                )}
                transition={
                  enabled
                    ? underline
                      ? MOTION_SPRING.gentle
                      : MOTION_SPRING.snappy
                    : { duration: 0 }
                }
              />
            ) : null}
            <span className="relative z-10" aria-hidden>
              {item.label}
            </span>
            {badge ? (
              <span
                aria-hidden
                className={cn(
                  'relative z-10 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-body-xs',
                  underline
                    ? active
                      ? 'bg-primary/12 text-primary'
                      : 'bg-neutral-100 text-neutral-500 dark:bg-white/10 dark:text-neutral-400'
                    : track
                      ? 'bg-black/10 dark:bg-white/15'
                      : 'bg-black/10 dark:bg-white/15',
                )}
              >
                {badge}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )

  if (!underline) return list

  return (
    <div
      className={cn(
        'relative min-w-0 flex-1',
        fade.start &&
          'before:pointer-events-none before:absolute before:inset-y-0 before:start-0 before:z-10 before:w-8 before:bg-gradient-to-r before:from-surface-1 before:to-transparent dark:before:from-surface-1',
        fade.end &&
          'after:pointer-events-none after:absolute after:inset-y-0 after:end-0 after:z-10 after:w-8 after:bg-gradient-to-l after:from-surface-1 after:to-transparent dark:after:from-surface-1',
        className,
      )}
    >
      {list}
    </div>
  )
}
