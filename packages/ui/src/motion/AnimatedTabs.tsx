import { motion } from 'motion/react'
import { useCallback, useId, useRef, type KeyboardEvent } from 'react'

import { cn } from '../cn'
import { useMotionEnabled } from './motion-env'
import { MOTION_SPRING } from './tokens'

export type AnimatedTabItem = {
  id: string
  label: string
  count?: number
}

/**
 * Onglets / contrôle segmenté partagés : la pastille (ou le soulignement)
 * glisse entre les onglets via un `layoutId` commun.
 * Variante `underline` = sélecteur de page (bordure basse + indicateur).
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
  variant?: 'pill' | 'underline'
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

  const focusTab = useCallback((id: string) => {
    const root = listRef.current
    if (!root) return
    const el = root.querySelector<HTMLButtonElement>(`[data-tab-id="${CSS.escape(id)}"]`)
    el?.focus()
  }, [])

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

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn(
        underline
          ? 'flex w-full items-center gap-0.5 overflow-x-auto border-b border-neutral-200/90 dark:border-white/[0.08] [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden'
          : 'inline-flex items-center gap-0.5 rounded-full bg-neutral-100 p-0.5 dark:bg-white/10',
        className,
      )}
    >
      {items.map((item) => {
        const active = item.id === value
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            data-tab-id={item.id}
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.id)}
            className={cn(
              'relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-medium outline-none transition-colors duration-200',
              'focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              underline
                ? cn(
                    'rounded-t-md px-3.5 py-2.5 text-[13.5px] tracking-[-0.01em]',
                    active
                      ? 'text-neutral-950 dark:text-white'
                      : 'text-neutral-500 hover:bg-neutral-50 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-white/[0.04] dark:hover:text-neutral-100',
                  )
                : cn(
                    'rounded-full px-2.5 py-1 text-[12px]',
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
            <span className="relative z-10">{item.label}</span>
            {item.count != null ? (
              <span
                className={cn(
                  'relative z-10 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-medium',
                  underline
                    ? active
                      ? 'bg-primary/12 text-primary'
                      : 'bg-neutral-100 text-neutral-500 dark:bg-white/10 dark:text-neutral-400'
                    : 'bg-black/10 dark:bg-white/15',
                )}
              >
                {item.count}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
