import { AnimatePresence, motion } from 'motion/react'
import type { StructureBinFill, WarehouseRackType } from '@afterlead/shared'
import { MOTION_SPRING, MOTION_TRANSITION } from '@afterlead/ui'

import { cn } from '@/lib/utils'

import { FILL_BOX, type ShelfUnitView } from './shelf-model'

const FRAME: Record<WarehouseRackType, string> = {
  SHELVING: 'border-neutral-400 dark:border-neutral-500',
  PALLET_RACK: 'border-orange-500/80',
  FLOOR_AREA: 'border-transparent',
  BIN_WALL: 'border-sky-500/70',
}

const PLANK: Record<WarehouseRackType, string> = {
  SHELVING: 'border-neutral-400 dark:border-neutral-500',
  PALLET_RACK: 'border-orange-500/80',
  FLOOR_AREA: 'border-neutral-300 border-dashed dark:border-neutral-600',
  BIN_WALL: 'border-sky-500/70',
}

const BOX_H = { xs: 'h-1.5', sm: 'h-2.5', md: 'h-3.5' } as const

/** Static front view: shelving units side by side, level 1 at the bottom, places coloured by fill. */
export function ShelfFront({
  units,
  size = 'sm',
  maxUnits = 8,
  highlightId,
  className,
}: {
  units: ShelfUnitView[]
  size?: keyof typeof BOX_H
  maxUnits?: number
  highlightId?: string | null
  className?: string
}) {
  const shown = units.slice(0, maxUnits)
  const hidden = units.length - shown.length
  return (
    <div className={cn('flex items-end gap-1.5', className)} aria-hidden>
      {shown.map((u) => (
        <div
          key={u.id}
          className={cn(
            'flex min-w-0 max-w-[72px] flex-1 flex-col-reverse gap-px border-x-2 px-px',
            FRAME[u.type],
            u.type === 'FLOOR_AREA' && 'border-x-0',
          )}
        >
          {u.levels.map((bins, li) => (
            <div key={li} className={cn('flex gap-px border-b-2 pb-px pt-px', PLANK[u.type])}>
              {bins.map((b) => (
                <span
                  key={b.id}
                  className={cn(
                    'min-w-[2px] flex-1 rounded-[2px] transition-colors duration-300',
                    BOX_H[size],
                    FILL_BOX[b.fill],
                    highlightId === b.id && 'ring-2 ring-primary ring-offset-1 animate-pulse dark:ring-offset-neutral-900',
                  )}
                />
              ))}
            </div>
          ))}
        </div>
      ))}
      {hidden > 0 ? (
        <span className="shrink-0 self-center text-[11px] font-medium tabular-nums text-neutral-500">+{hidden}</span>
      ) : null}
    </div>
  )
}

export type IllustrationFocus = 'type' | 'aisle' | 'units' | 'levels' | 'places' | 'done' | null

const CAP = { units: 6, levels: 8, places: 10 }
const pad2 = (n: number) => String(n).padStart(2, '0')

const PLACE_STYLE: Record<WarehouseRackType, { empty: string; filled: string }> = {
  SHELVING: {
    empty: 'border border-dashed border-neutral-300 bg-white/60 dark:border-white/20 dark:bg-white/[0.03]',
    filled: 'border border-amber-300 bg-amber-200 dark:border-amber-500/60 dark:bg-amber-500/40',
  },
  PALLET_RACK: {
    empty: 'border border-dashed border-orange-300/80 bg-white/60 dark:border-orange-400/30 dark:bg-white/[0.03]',
    filled: 'border-b-4 border-b-amber-700/70 bg-amber-200 dark:border-b-amber-600 dark:bg-amber-500/40',
  },
  FLOOR_AREA: {
    empty: 'border-2 border-dashed border-neutral-300 bg-neutral-50 dark:border-white/20 dark:bg-white/[0.03]',
    filled: 'border-2 border-amber-300 bg-amber-100 dark:border-amber-500/50 dark:bg-amber-500/30',
  },
  BIN_WALL: {
    empty: 'border border-sky-300 bg-sky-50 dark:border-sky-400/40 dark:bg-sky-500/10',
    filled: 'border border-sky-400 bg-sky-300 dark:border-sky-400 dark:bg-sky-500/50',
  },
}

/**
 * Animated wizard / empty-state drawing. Values above the caps are drawn capped with a "+N" badge.
 * `demo` fills some places so the picture looks used.
 */
export function ShelfIllustration({
  type,
  units,
  levels,
  places,
  focus = null,
  height = 260,
  demo = false,
  labels = true,
  placesOverflowLabel,
  className,
}: {
  type: WarehouseRackType
  units: number
  levels: number
  places: number
  focus?: IllustrationFocus
  height?: number
  demo?: boolean
  labels?: boolean
  placesOverflowLabel?: (n: number) => string
  className?: string
}) {
  const U = Math.max(1, Math.min(units, CAP.units))
  const L = type === 'FLOOR_AREA' ? 1 : Math.max(1, Math.min(levels, CAP.levels))
  const P = Math.max(1, Math.min(places, CAP.places))
  const levelH = type === 'FLOOR_AREA' ? Math.min(56, height / 3) : Math.max(14, Math.min(46, (height - 28) / L))
  const extraUnits = units - U
  const extraLevels = type === 'FLOOR_AREA' ? 0 : levels - L
  const extraPlaces = places - P
  const strong = (f: IllustrationFocus) => focus === f || focus === 'done'
  const style = PLACE_STYLE[type]

  return (
    <div className={cn('relative flex w-full flex-col items-center justify-end', className)} style={{ minHeight: height }}>
      <div className="flex w-full items-end justify-center gap-2.5">
        {labels && type !== 'FLOOR_AREA' ? (
          <div className="flex flex-col-reverse pb-5" aria-hidden>
            {Array.from({ length: L }, (_, i) => (
              <motion.span
                key={i}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={MOTION_TRANSITION.base}
                className={cn(
                  'flex w-5 items-center justify-center text-[11px] tabular-nums transition-colors',
                  strong('levels') ? 'font-semibold text-violet-600 dark:text-violet-300' : 'text-neutral-400',
                )}
                style={{ height: levelH }}
              >
                {i + 1}
              </motion.span>
            ))}
            {extraLevels > 0 ? <span className="text-center text-[10px] text-neutral-400">+{extraLevels}</span> : null}
          </div>
        ) : null}

        <AnimatePresence initial={false}>
          {Array.from({ length: U }, (_, u) => (
            <motion.div
              key={u}
              layout
              initial={{ opacity: 0, scale: 0.85, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={MOTION_SPRING.gentle}
              className="flex min-w-0 max-w-[150px] flex-1 flex-col items-stretch"
            >
              <div
                className={cn(
                  'flex flex-col-reverse rounded-t-sm',
                  type === 'FLOOR_AREA' ? 'border-b-4 border-neutral-300 dark:border-neutral-600' : 'border-x-4 border-t-2',
                  FRAME[type],
                  strong('units') && type !== 'FLOOR_AREA' && 'shadow-[0_0_0_3px_rgba(14,165,233,0.25)]',
                )}
              >
                <AnimatePresence initial={false}>
                  {Array.from({ length: L }, (_, l) => (
                    <motion.div
                      key={l}
                      layout
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: levelH }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={MOTION_SPRING.gentle}
                      className={cn(
                        'flex items-end gap-[3px] px-[3px] pb-[3px] pt-1',
                        type !== 'FLOOR_AREA' && 'border-b-4',
                        PLANK[type],
                        strong('levels') && type !== 'FLOOR_AREA' && 'bg-violet-500/[0.06]',
                      )}
                    >
                      <AnimatePresence initial={false}>
                        {Array.from({ length: P }, (_, p) => {
                          const filled = demo && (u * 7 + l * 3 + p) % 3 !== 0
                          return (
                            <motion.span
                              key={p}
                              layout
                              initial={{ opacity: 0, scaleX: 0.4 }}
                              animate={{ opacity: 1, scaleX: 1 }}
                              exit={{ opacity: 0, scaleX: 0.4 }}
                              transition={MOTION_TRANSITION.base}
                              className={cn(
                                'flex h-full min-w-0 flex-1 items-center justify-center rounded-[3px] text-[9px] font-semibold tabular-nums',
                                filled ? style.filled : style.empty,
                                strong('places') && !filled && 'border-emerald-400 bg-emerald-50 text-emerald-700 dark:border-emerald-400/60 dark:bg-emerald-500/10 dark:text-emerald-300',
                              )}
                            >
                              {labels && focus === 'places' && u === 0 && l === 0 && levelH >= 20 ? p + 1 : null}
                            </motion.span>
                          )
                        })}
                      </AnimatePresence>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
              {labels ? (
                <span
                  className={cn(
                    'mt-1 text-center font-mono text-[11px] tabular-nums transition-colors',
                    strong('units') ? 'font-semibold text-sky-600 dark:text-sky-300' : 'text-neutral-400',
                  )}
                >
                  {pad2(u + 1)}
                </span>
              ) : null}
            </motion.div>
          ))}
        </AnimatePresence>

        {extraUnits > 0 ? (
          <span className="mb-6 shrink-0 self-center rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
            +{extraUnits}
          </span>
        ) : null}
      </div>
      {extraPlaces > 0 && labels && placesOverflowLabel ? (
        <span className="mt-1 text-[11px] tabular-nums text-neutral-400">{placesOverflowLabel(extraPlaces)}</span>
      ) : null}
    </div>
  )
}

/** Legend dots for the fill colours. */
export function FillLegend({ items }: { items: Array<{ fill: StructureBinFill; label: string }> }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-500">
      {items.map((i) => (
        <span key={i.fill} className="inline-flex items-center gap-1.5">
          <span className={cn('inline-block size-2.5 rounded-[3px]', FILL_BOX[i.fill])} />
          {i.label}
        </span>
      ))}
    </div>
  )
}
