import type { ComponentType } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Lock, Shapes, Snowflake, Undo2 } from 'lucide-react'
import type { StructureBinFill, WarehouseRackType } from '@afterlead/shared'
import { MOTION_SPRING, MOTION_TRANSITION } from '@afterlead/ui'

import { cn } from '@/lib/utils'

import { FILL_BOX, type ShelfUnitView } from './shelf-model'

type Look = {
  frame: string
  plank: string
  empty: string
  filled: string
  /** Extra classes on the unit body (e.g. cage mesh). */
  body?: string
  /** Clothing rail: the bar is on top of each level and items hang from it. */
  rail?: boolean
  /** Drawer cabinet: places are drawers with a handle. */
  drawers?: boolean
  floor?: boolean
  icon?: ComponentType<{ className?: string }>
  iconClass?: string
}

const NEUTRAL_FRAME = 'border-neutral-400 dark:border-neutral-500'

const LOOK: Record<WarehouseRackType, Look> = {
  SHELVING: {
    frame: NEUTRAL_FRAME,
    plank: NEUTRAL_FRAME,
    empty: 'rounded-[3px] border border-dashed border-neutral-300 bg-white/60 dark:border-white/20 dark:bg-white/[0.03]',
    filled: 'rounded-[3px] border border-amber-300 bg-amber-200 dark:border-amber-500/60 dark:bg-amber-500/40',
  },
  PALLET_RACK: {
    frame: 'border-orange-500/80',
    plank: 'border-orange-500/80',
    empty: 'rounded-[3px] border border-dashed border-orange-300/80 bg-white/60 dark:border-orange-400/30 dark:bg-white/[0.03]',
    filled: 'rounded-[3px] border-b-4 border-b-amber-700/70 bg-amber-200 dark:border-b-amber-600 dark:bg-amber-500/40',
  },
  FLOOR_AREA: {
    frame: 'border-transparent',
    plank: 'border-neutral-300 border-dashed dark:border-neutral-600',
    empty: 'rounded-md border-2 border-dashed border-neutral-300 bg-neutral-50 dark:border-white/20 dark:bg-white/[0.03]',
    filled: 'rounded-md border-2 border-amber-300 bg-amber-100 dark:border-amber-500/50 dark:bg-amber-500/30',
    floor: true,
  },
  BIN_WALL: {
    frame: 'border-sky-500/70',
    plank: 'border-sky-500/70',
    empty: 'rounded-[3px] border border-sky-300 bg-sky-50 dark:border-sky-400/40 dark:bg-sky-500/10',
    filled: 'rounded-[3px] border border-sky-400 bg-sky-300 dark:border-sky-400 dark:bg-sky-500/50',
  },
  CLOTHING_RAIL: {
    frame: NEUTRAL_FRAME,
    plank: 'border-neutral-500 dark:border-neutral-400',
    empty:
      'rounded-b-md rounded-t-[45%] border border-dashed border-fuchsia-300 bg-white/60 dark:border-fuchsia-400/30 dark:bg-white/[0.03]',
    filled: 'rounded-b-md rounded-t-[45%] border border-fuchsia-300 bg-fuchsia-200 dark:border-fuchsia-400/60 dark:bg-fuchsia-500/40',
    rail: true,
  },
  DRAWER_CABINET: {
    frame: 'border-stone-400 dark:border-stone-500',
    plank: 'border-transparent',
    empty: 'rounded-[3px] border border-stone-300 bg-stone-50 text-stone-400 dark:border-stone-500/50 dark:bg-white/[0.04]',
    filled: 'rounded-[3px] border border-stone-400 bg-stone-200 text-stone-500 dark:border-stone-400 dark:bg-stone-500/40',
    body: 'bg-stone-100/60 dark:bg-white/[0.02]',
    drawers: true,
  },
  COLD_STORAGE: {
    frame: 'border-cyan-500/80',
    plank: 'border-cyan-500/80',
    empty: 'rounded-[3px] border border-dashed border-cyan-300 bg-cyan-50/70 dark:border-cyan-400/30 dark:bg-cyan-500/[0.06]',
    filled: 'rounded-[3px] border border-cyan-300 bg-cyan-200 dark:border-cyan-400/60 dark:bg-cyan-500/40',
    body: 'bg-cyan-500/[0.05]',
    icon: Snowflake,
    iconClass: 'text-cyan-500',
  },
  SECURE_CAGE: {
    frame: 'border-slate-500 dark:border-slate-400',
    plank: 'border-slate-500 dark:border-slate-400',
    empty: 'rounded-[3px] border border-dashed border-slate-300 bg-white/70 dark:border-white/20 dark:bg-white/[0.03]',
    filled: 'rounded-[3px] border border-slate-400 bg-slate-200 dark:border-slate-400 dark:bg-slate-500/40',
    body: 'bg-[repeating-linear-gradient(45deg,transparent_0_7px,rgba(100,116,139,0.16)_7px_8px),repeating-linear-gradient(-45deg,transparent_0_7px,rgba(100,116,139,0.16)_7px_8px)]',
    icon: Lock,
    iconClass: 'text-slate-500 dark:text-slate-300',
  },
  RETURNS_AREA: {
    frame: 'border-rose-400/80',
    plank: 'border-rose-400/80',
    empty: 'rounded-[3px] border border-dashed border-rose-300 bg-white/60 dark:border-rose-400/30 dark:bg-white/[0.03]',
    filled: 'rounded-[3px] border border-rose-300 bg-rose-200 dark:border-rose-400/60 dark:bg-rose-500/40',
    icon: Undo2,
    iconClass: 'text-rose-500',
  },
  CUSTOM: {
    frame: 'border-violet-400/80',
    plank: 'border-violet-400/80',
    empty: 'rounded-[3px] border border-dashed border-violet-300 bg-white/60 dark:border-violet-400/30 dark:bg-white/[0.03]',
    filled: 'rounded-[3px] border border-violet-300 bg-violet-200 dark:border-violet-400/60 dark:bg-violet-500/40',
    icon: Shapes,
    iconClass: 'text-violet-500',
  },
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
    <div dir="ltr" className={cn('flex items-end gap-1.5', className)} aria-hidden>
      {shown.map((u) => (
        <div
          key={u.id}
          className={cn(
            'flex min-w-0 max-w-[72px] flex-1 flex-col-reverse gap-px border-x-2 px-px',
            LOOK[u.type].frame,
            LOOK[u.type].floor && 'border-x-0',
          )}
        >
          {u.levels.map((bins, li) => (
            <div key={li} className={cn('flex gap-px border-b-2 pb-px pt-px', LOOK[u.type].plank)}>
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
        <span className="shrink-0 self-center text-body-xs tabular-nums text-neutral-500">+{hidden}</span>
      ) : null}
    </div>
  )
}

export type IllustrationFocus = 'type' | 'aisle' | 'units' | 'levels' | 'places' | 'review' | null
export type IllustrationPulse = { unit: number; level: number; place: number }

const CAP = { units: 6, levels: 8, places: 10, ghosts: 2 }
const pad2 = (n: number) => String(n).padStart(2, '0')

/**
 * Animated wizard / empty-state drawing (always left-to-right, also in RTL).
 * Values above the caps are drawn capped with a "+N" badge.
 * `demo` fills some places so the picture looks used; `ghostBefore` draws existing units faded
 * before the new ones (extending an aisle); `pulse` highlights one place of the new units.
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
  muted = false,
  startNumber = 1,
  ghostBefore = 0,
  pulse = null,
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
  muted?: boolean
  startNumber?: number
  ghostBefore?: number
  pulse?: IllustrationPulse | null
  placesOverflowLabel?: (n: number) => string
  className?: string
}) {
  const look = LOOK[type]
  const U = Math.max(1, Math.min(units, CAP.units))
  const L = look.floor ? 1 : Math.max(1, Math.min(levels, CAP.levels))
  const P = Math.max(1, Math.min(places, CAP.places))
  const ghosts = Math.max(0, Math.min(ghostBefore, CAP.ghosts, startNumber - 1))
  const room = height - (labels ? 28 : 6) - (look.icon ? 14 : 0)
  const levelH = look.floor
    ? Math.min(90, room / 2)
    : Math.max(12, Math.min(look.rail ? 140 : 72, room / L))
  const extraUnits = units - U
  const extraLevels = look.floor ? 0 : levels - L
  const extraPlaces = places - P
  const strong = (f: IllustrationFocus) => focus === f || focus === 'review'
  const Icon = look.icon

  const columns = [
    ...Array.from({ length: ghosts }, (_, i) => ({ key: `g${i}`, ghost: true, index: -1, n: startNumber - ghosts + i })),
    ...Array.from({ length: U }, (_, i) => ({ key: `u${i}`, ghost: false, index: i, n: startNumber + i })),
  ]

  return (
    <div
      dir="ltr"
      className={cn(
        'relative flex w-full flex-col items-center justify-end transition-opacity duration-300',
        muted && 'opacity-50',
        className,
      )}
      style={{ minHeight: height }}
      aria-hidden
    >
      <div className="flex w-full items-end justify-center gap-2.5">
        {labels && !look.floor ? (
          <div className={cn('flex flex-col-reverse', look.rail ? 'pb-7' : 'pb-5')}>
            {Array.from({ length: L }, (_, i) => (
              <motion.span
                key={i}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={MOTION_TRANSITION.base}
                className={cn(
                  'flex w-5 items-center justify-center rounded text-body-xs tabular-nums transition-colors',
                  focus === 'levels'
                    ? 'bg-violet-500/10 font-medium text-violet-600 dark:text-violet-300'
                    : 'text-neutral-400',
                )}
                style={{ height: levelH }}
              >
                {i + 1}
              </motion.span>
            ))}
            {extraLevels > 0 ? <span className="text-center text-body-xs text-neutral-400">+{extraLevels}</span> : null}
          </div>
        ) : null}

        <AnimatePresence initial={false}>
          {columns.map((col) => (
            <motion.div
              key={col.key}
              layout
              initial={{ opacity: 0, scale: 0.85, y: 8 }}
              animate={{ opacity: col.ghost ? 0.35 : 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={MOTION_SPRING.gentle}
              className={cn(
                'relative flex min-w-0 flex-1 flex-col items-stretch',
                columns.length === 1 ? 'max-w-64' : columns.length <= 3 ? 'max-w-48' : 'max-w-40',
              )}
            >
              {Icon ? (
                <span className="mx-auto mb-0.5 flex size-5 items-center justify-center rounded-full bg-surface-2 shadow-sm">
                  <Icon className={cn('size-3.5', look.iconClass)} />
                </span>
              ) : null}
              <div
                className={cn(
                  'flex flex-col-reverse rounded-t-sm transition-shadow duration-300',
                  look.floor ? 'border-b-4 border-neutral-300 dark:border-neutral-600' : 'border-x-4 border-t-2',
                  look.rail && 'border-t-0',
                  look.drawers && 'rounded-md border-4 p-[3px]',
                  look.frame,
                  look.body,
                  !col.ghost && focus === 'units' && 'shadow-[0_0_0_4px_rgba(14,165,233,0.3)]',
                )}
              >
                <AnimatePresence initial={false}>
                  {Array.from({ length: L }, (_, l) => (
                    <motion.div
                      key={l}
                      layout
                      initial={{ opacity: 0, scaleY: 0 }}
                      animate={{ opacity: 1, scaleY: 1 }}
                      exit={{ opacity: 0, scaleY: 0 }}
                      transition={MOTION_SPRING.gentle}
                      style={{ height: levelH, originY: 1 }}
                      className={cn(
                        'flex gap-[3px] px-[3px] transition-colors',
                        look.rail ? 'items-start border-t-4 pt-0.5 pb-1' : 'items-end pb-[3px] pt-1',
                        !look.floor && !look.rail && !look.drawers && 'border-b-4',
                        look.drawers && 'items-stretch py-[2px]',
                        look.plank,
                        !col.ghost && focus === 'levels' && !look.floor && 'bg-violet-500/[0.08]',
                      )}
                    >
                      <AnimatePresence initial={false}>
                        {Array.from({ length: P }, (_, p) => {
                          const filled = (demo || col.ghost) && ((col.ghost ? col.n : col.index) * 7 + l * 5 + p * 2) % 3 !== 0
                          const pulsing =
                            !col.ghost && pulse && pulse.unit === col.index && pulse.level === l && pulse.place === p
                          const placeFocus = !col.ghost && focus === 'places' && !filled
                          return (
                            <motion.span
                              key={p}
                              layout
                              initial={{ opacity: 0, scaleX: 0.4 }}
                              animate={{ opacity: 1, scaleX: 1 }}
                              exit={{ opacity: 0, scaleX: 0.4 }}
                              transition={MOTION_TRANSITION.base}
                              className={cn(
                                // typography-ignore: icon/badge glyph size
                                'relative flex min-w-0 flex-1 items-center justify-center text-[9px] font-semibold tabular-nums',
                                look.rail ? 'h-[85%]' : 'h-full',
                                filled ? look.filled : look.empty,
                                placeFocus &&
                                  'border-emerald-400 bg-emerald-50 text-emerald-700 dark:border-emerald-400/60 dark:bg-emerald-500/10 dark:text-emerald-300',
                                pulsing &&
                                  'border-primary bg-primary/25 z-10 animate-pulse ring-2 ring-primary ring-offset-2 dark:ring-offset-neutral-900',
                              )}
                            >
                              {look.drawers ? <span className="h-0.5 w-1/3 rounded-full bg-current opacity-70" /> : null}
                              {!look.drawers && labels && focus === 'places' && col.index === 0 && l === 0 && levelH >= 20
                                ? p + 1
                                : null}
                            </motion.span>
                          )
                        })}
                      </AnimatePresence>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
              {look.rail ? <span className={cn('mx-1 h-2 border-x-4', look.frame)} /> : null}
              {labels ? (
                <span
                  className={cn(
                    'mt-1 rounded text-center font-mono text-body-xs tabular-nums transition-colors',
                    !col.ghost && strong('units') ? 'font-semibold text-sky-600 dark:text-sky-300' : 'text-neutral-400',
                    !col.ghost && focus === 'units' && 'bg-sky-500/10',
                  )}
                >
                  {pad2(col.n)}
                </span>
              ) : null}
            </motion.div>
          ))}
        </AnimatePresence>

        {extraUnits > 0 ? (
          <span className="mb-6 shrink-0 self-center rounded-full bg-neutral-100 px-2 py-0.5 text-body-xs tabular-nums text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
            +{extraUnits}
          </span>
        ) : null}
      </div>
      {extraPlaces > 0 && labels && placesOverflowLabel ? (
        <span className="mt-1 text-body-xs tabular-nums text-neutral-400">{placesOverflowLabel(extraPlaces)}</span>
      ) : null}
    </div>
  )
}

/** Legend dots for the fill colours. */
export function FillLegend({ items }: { items: Array<{ fill: StructureBinFill; label: string }> }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-body-xs text-neutral-500">
      {items.map((i) => (
        <span key={i.fill} className="inline-flex items-center gap-1.5">
          <span className={cn('inline-block size-2.5 rounded-[3px]', FILL_BOX[i.fill])} />
          {i.label}
        </span>
      ))}
    </div>
  )
}
