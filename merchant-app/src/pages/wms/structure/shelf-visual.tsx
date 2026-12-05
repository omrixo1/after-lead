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

const NEUTRAL_FRAME = 'border-default border-default'

const LOOK: Record<WarehouseRackType, Look> = {
 SHELVING: {
 frame: NEUTRAL_FRAME,
 plank: NEUTRAL_FRAME,
 empty: 'rounded-[3px] border border-dashed border-default bg-surface/60 border-default bg-surface/[0.03]',
 filled: 'rounded-[3px] border border-tone-warning bg-tone-warning border-tone-warning/60 bg-tone-warning/40',
 },
 PALLET_RACK: {
 frame: 'border-tone-warning/80',
 plank: 'border-tone-warning/80',
 empty: 'rounded-[3px] border border-dashed border-tone-warning/80 bg-surface/60 border-tone-warning/30 bg-surface/[0.03]',
 filled: 'rounded-[3px] border-b-4 border-b-amber-700/70 bg-tone-warning dark:border-b-amber-600 bg-tone-warning/40',
 },
 FLOOR_AREA: {
 frame: 'border-transparent',
 plank: 'border-default border-dashed border-default',
 empty: 'rounded-md border-2 border-dashed border-default bg-surface-secondary border-default bg-surface/[0.03]',
 filled: 'rounded-md border-2 border-tone-warning bg-tone-warning border-tone-warning/50 bg-tone-warning/30',
 floor: true,
 },
 BIN_WALL: {
 frame: 'border-tone-info/70',
 plank: 'border-tone-info/70',
 empty: 'rounded-[3px] border border-tone-info bg-tone-info border-tone-info/40 bg-tone-info/10',
 filled: 'rounded-[3px] border border-tone-info bg-tone-info border-tone-info bg-tone-info/50',
 },
 CLOTHING_RAIL: {
 frame: NEUTRAL_FRAME,
 plank: 'border-default border-default',
 empty:
 'rounded-b-md rounded-t-[45%] border border-dashed border-tone-critical bg-surface/60 border-tone-critical/30 bg-surface/[0.03]',
 filled: 'rounded-b-md rounded-t-[45%] border border-tone-critical bg-tone-critical border-tone-critical/60 bg-tone-critical/40',
 rail: true,
 },
 DRAWER_CABINET: {
 frame: 'border-default border-default',
 plank: 'border-transparent',
 empty: 'rounded-[3px] border border-default bg-surface-secondary text-ink-disabled border-default/50 bg-surface/[0.04]',
 filled: 'rounded-[3px] border border-default bg-fill-hover text-ink-secondary border-default bg-fill/40',
 body: 'bg-fill/60 bg-surface/[0.02]',
 drawers: true,
 },
 COLD_STORAGE: {
 frame: 'border-tone-info/80',
 plank: 'border-tone-info/80',
 empty: 'rounded-[3px] border border-dashed border-tone-info bg-tone-info/70 border-tone-info/30 bg-tone-info/[0.06]',
 filled: 'rounded-[3px] border border-tone-info bg-tone-info border-tone-info/60 bg-tone-info/40',
 body: 'bg-tone-info/[0.05]',
 icon: Snowflake,
 iconClass: 'text-tone-info-fg',
 },
 SECURE_CAGE: {
 frame: 'border-default border-default',
 plank: 'border-default border-default',
 empty: 'rounded-[3px] border border-dashed border-default bg-surface/70 border-default bg-surface/[0.03]',
 filled: 'rounded-[3px] border border-default bg-fill-hover border-default bg-fill/40',
 body: 'bg-[repeating-linear-gradient(45deg,transparent_0_7px,rgba(100,116,139,0.16)_7px_8px),repeating-linear-gradient(-45deg,transparent_0_7px,rgba(100,116,139,0.16)_7px_8px)]',
 icon: Lock,
 iconClass: 'text-ink-secondary text-ink-disabled',
 },
 RETURNS_AREA: {
 frame: 'border-tone-critical/80',
 plank: 'border-tone-critical/80',
 empty: 'rounded-[3px] border border-dashed border-tone-critical bg-surface/60 border-tone-critical/30 bg-surface/[0.03]',
 filled: 'rounded-[3px] border border-tone-critical bg-tone-critical border-tone-critical/60 bg-tone-critical/40',
 icon: Undo2,
 iconClass: 'text-tone-critical-fg',
 },
 CUSTOM: {
 frame: 'border-tone-caution/80',
 plank: 'border-tone-caution/80',
 empty: 'rounded-[3px] border border-dashed border-tone-caution bg-surface/60 border-tone-caution/30 bg-surface/[0.03]',
 filled: 'rounded-[3px] border border-tone-caution bg-tone-caution border-tone-caution/60 bg-tone-caution/40',
 icon: Shapes,
 iconClass: 'text-tone-caution-fg',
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
 <span className="shrink-0 self-center text-body-xs tabular-nums text-ink-secondary">+{hidden}</span>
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
 ? 'bg-tone-caution/10 font-medium text-tone-caution-fg text-tone-caution'
 : 'text-ink-disabled',
 )}
 style={{ height: levelH }}
 >
 {i + 1}
 </motion.span>
 ))}
 {extraLevels > 0 ? <span className="text-center text-body-xs text-ink-disabled">+{extraLevels}</span> : null}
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
 look.floor ? 'border-b-4 border-default border-default' : 'border-x-4 border-t-2',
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
 !col.ghost && focus === 'levels' && !look.floor && 'bg-tone-caution/[0.08]',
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
 'border-tone-success bg-tone-success text-tone-success-fg border-tone-success/60 bg-tone-success/10 text-tone-success',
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
 !col.ghost && strong('units') ? 'font-semibold text-tone-info-fg text-tone-info' : 'text-ink-disabled',
 !col.ghost && focus === 'units' && 'bg-tone-info/10',
 )}
 >
 {pad2(col.n)}
 </span>
 ) : null}
 </motion.div>
 ))}
 </AnimatePresence>

 {extraUnits > 0 ? (
 <span className="mb-6 shrink-0 self-center rounded-full bg-fill px-2 py-0.5 text-body-xs tabular-nums text-ink bg-surface/10 text-ink-disabled">
 +{extraUnits}
 </span>
 ) : null}
 </div>
 {extraPlaces > 0 && labels && placesOverflowLabel ? (
 <span className="mt-1 text-body-xs tabular-nums text-ink-disabled">{placesOverflowLabel(extraPlaces)}</span>
 ) : null}
 </div>
 )
}

/** Legend dots for the fill colours. */
export function FillLegend({ items }: { items: Array<{ fill: StructureBinFill; label: string }> }) {
 return (
 <div className="flex flex-wrap items-center gap-3 text-body-xs text-ink-secondary">
 {items.map((i) => (
 <span key={i.fill} className="inline-flex items-center gap-1.5">
 <span className={cn('inline-block size-2.5 rounded-[3px]', FILL_BOX[i.fill])} />
 {i.label}
 </span>
 ))}
 </div>
 )
}
