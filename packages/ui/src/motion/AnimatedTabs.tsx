import { motion } from 'motion/react'
import { useId } from 'react'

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
 * glisse entre les onglets via un `layoutId` commun (ressort snappy).
 * Aucune animation de layout du contenu : seul l’indicateur bouge.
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

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        variant === 'pill'
          ? 'inline-flex items-center gap-0.5 rounded-full bg-neutral-100 p-0.5 dark:bg-white/10'
          : 'inline-flex items-center gap-1 border-b border-neutral-200 dark:border-white/10',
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
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={cn(
              'relative inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium transition-colors duration-[120ms]',
              variant === 'pill'
                ? cn(
                    'rounded-full px-2.5 py-1',
                    active
                      ? 'text-white dark:text-neutral-900'
                      : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white',
                  )
                : cn(
                    'px-2.5 py-1.5',
                    active
                      ? 'text-neutral-900 dark:text-neutral-50'
                      : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200',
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
                  variant === 'pill'
                    ? 'inset-0 rounded-full bg-neutral-900 dark:bg-neutral-100'
                    : 'inset-x-2 -bottom-px h-0.5 rounded-full bg-neutral-900 dark:bg-neutral-100',
                  indicatorClassName,
                )}
                transition={enabled ? MOTION_SPRING.snappy : { duration: 0 }}
              />
            ) : null}
            <span className="relative z-10">{item.label}</span>
            {item.count != null ? (
              <span className="relative z-10 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-black/10 px-1.5 text-[11px] font-medium dark:bg-white/15">
                {item.count}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
