import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { AnimatePresence, usePresence } from 'motion/react'

import { cn } from '../cn'
import { useMotionEnabled } from '../motion/motion-env'
import { MOTION_DURATION, MOTION_EASE, MOTION_MAX_ANIMATED_ROWS } from '../motion/tokens'

import { dt, dtDensity, dtFont, type TableDensity } from './tokens'

export type DataColumn = {
  id: string
  header: ReactNode
  width: string
  align?: 'end'
  sticky?: boolean
}

const DensityCtx = createContext<TableDensity>('comfortable')

/** Au-delà de ce nombre de lignes ajoutées/retirées d’un coup (filtre, page), pas d’animation. */
const ROW_BURST_LIMIT = 5

type RowMotion = { enter: boolean; exit: boolean; keyed: boolean }
const RowMotionCtx = createContext<RowMotion>({ enter: false, exit: false, keyed: false })

/**
 * Diff des clés de lignes entre deux rendus : les petites mises à jour (SSE, ajout,
 * suppression) animent ; les remplacements massifs et les grandes listes non.
 */
function useRowMotion(children: ReactNode | null, enabled: boolean): RowMotion {
  const keys: string[] = []
  let keyed = children != null
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return
    if (child.key == null) keyed = false
    else keys.push(child.key)
  })
  if (new Set(keys).size !== keys.length) keyed = false
  const previous = useRef<Set<string> | null>(null)
  const prev = previous.current
  let added = 0
  let removed = 0
  if (prev) {
    const current = new Set(keys)
    for (const key of current) if (!prev.has(key)) added += 1
    for (const key of prev) if (!current.has(key)) removed += 1
  }
  useLayoutEffect(() => {
    previous.current = children == null ? null : new Set(keys)
  })
  const animatable = keyed && enabled && prev != null && keys.length <= MOTION_MAX_ANIMATED_ROWS
  return {
    enter: animatable && added <= ROW_BURST_LIMIT,
    exit: animatable && removed <= ROW_BURST_LIMIT,
    keyed,
  }
}

export function DataTable({
  columns,
  loading = false,
  skeletonRows = 8,
  isEmpty = false,
  empty,
  footer,
  children,
  label,
  bare = false,
  density = 'comfortable',
  renderSkeletonCell,
}: {
  columns: DataColumn[]
  loading?: boolean
  skeletonRows?: number
  isEmpty?: boolean
  empty?: ReactNode
  footer?: ReactNode
  children: ReactNode
  label: string
  bare?: boolean
  density?: TableDensity
  /** Contenu de chargement par colonne (sinon avatar + deux lignes). */
  renderSkeletonCell?: (column: DataColumn, rowIndex: number) => ReactNode
}) {
  const sizes = dtDensity[density]
  const motionEnabled = useMotionEnabled()
  const rows = loading || isEmpty ? null : children
  const rowMotion = useRowMotion(rows, motionEnabled)
  let stickyLeft = 0
  const stickyOffsets = columns.map((column) => {
    if (!column.sticky) return null
    const offset = stickyLeft
    const px = column.width.endsWith('px') ? Number.parseInt(column.width, 10) : 0
    stickyLeft += Number.isFinite(px) ? px : 0
    return offset
  })

  return (
    <DensityCtx.Provider value={density}>
      <div
        className={cn(
          !bare && 'overflow-hidden rounded-xl border shadow-card',
          !bare && dt.headerLine,
          dt.surface,
        )}
        style={dtFont}
      >
        <div className="overflow-x-auto">
          <table
            className="w-full table-fixed border-separate border-spacing-0 text-[13px] leading-5 font-normal"
            aria-label={label}
            aria-busy={loading}
          >
            <colgroup>
              {columns.map((column) => (
                <col key={column.id} style={{ width: column.width }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {columns.map((column, index) => (
                  <th
                    key={column.id}
                    scope="col"
                    style={column.sticky ? { left: stickyOffsets[index] ?? 0 } : undefined}
                    className={cn(
                      'sticky top-0 z-20 border-b px-4 text-start align-middle',
                      sizes.header,
                      dt.header,
                      dt.headerLine,
                      dt.headerBg,
                      dt.nowrap,
                      column.align === 'end' && 'text-end',
                      column.sticky && 'z-30',
                    )}
                  >
                    {column.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading
                ? Array.from({ length: skeletonRows }, (_, index) => (
                    <tr key={index} className={cn(sizes.row, 'border-b', dt.line)}>
                      {columns.map((column, colIndex) => (
                        <td
                          key={column.id}
                          style={column.sticky ? { left: stickyOffsets[colIndex] ?? 0 } : undefined}
                          className={cn(
                            'px-4 align-middle',
                            sizes.cell,
                            column.sticky && cn(dt.stickyCell, dt.surface),
                          )}
                        >
                          {renderSkeletonCell ? (
                            renderSkeletonCell(column, index)
                          ) : (
                            <div className="flex items-center gap-2.5">
                              <div className="size-8 shrink-0 animate-pulse rounded-full bg-neutral-100 motion-reduce:animate-none dark:bg-white/10" />
                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="h-3 max-w-[70%] animate-pulse rounded-md bg-neutral-100 motion-reduce:animate-none dark:bg-white/10" />
                                <div className="h-2.5 max-w-[40%] animate-pulse rounded-md bg-neutral-100 motion-reduce:animate-none dark:bg-white/10" />
                              </div>
                            </div>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))
                : isEmpty
                  ? (
                      <tr>
                        <td colSpan={columns.length} className="px-4 py-16 text-center text-[13px] leading-5 text-neutral-500">
                          {empty}
                        </td>
                      </tr>
                    )
                  : (
                      <RowMotionCtx.Provider value={rowMotion}>
                        {rowMotion.keyed ? (
                          <AnimatePresence initial={false}>{children}</AnimatePresence>
                        ) : (
                          children
                        )}
                      </RowMotionCtx.Provider>
                    )}
            </tbody>
          </table>
        </div>
        {footer ? <div className={cn('border-t px-4 py-2.5', dt.headerLine, dt.headerBg)}>{footer}</div> : null}
      </div>
    </DensityCtx.Provider>
  )
}

export function DataTableRow({
  selected = false,
  onOpen,
  onMouseEnter,
  onMouseLeave,
  onMouseOver,
  className,
  style,
  children,
}: {
  selected?: boolean
  onOpen?: () => void
  onMouseEnter?: (event: React.MouseEvent<HTMLTableRowElement>) => void
  onMouseLeave?: () => void
  onMouseOver?: (event: React.MouseEvent<HTMLTableRowElement>) => void
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  const density = useContext(DensityCtx)
  const sizes = dtDensity[density]
  const rowMotion = useContext(RowMotionCtx)
  const [isPresent, safeToRemove] = usePresence()
  const [entering] = useState(() => rowMotion.enter)
  const rowRef = useRef<HTMLTableRowElement>(null)
  const removeRef = useRef(safeToRemove)
  const exiting = !isPresent && rowMotion.exit

  useLayoutEffect(() => {
    removeRef.current = safeToRemove
  })

  useLayoutEffect(() => {
    if (isPresent) return
    const remove = () => removeRef.current?.()
    const row = rowRef.current
    if (!exiting || !row || typeof row.animate !== 'function') {
      remove()
      return
    }
    // Repli FLIP : les lignes suivantes remontent (transform seulement) pendant le fondu.
    const height = row.offsetHeight
    const followers: Element[] = []
    for (let el = row.nextElementSibling; el && followers.length < 40; el = el.nextElementSibling) {
      followers.push(el)
    }
    const duration = MOTION_DURATION.base * 1000
    const animations = followers.map((el) =>
      el.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${-height}px)` }], {
        duration,
        easing: `cubic-bezier(${MOTION_EASE.standard.join(',')})`,
        fill: 'forwards',
      }),
    )
    const timer = window.setTimeout(remove, duration)
    return () => {
      window.clearTimeout(timer)
      for (const animation of animations) animation.cancel()
    }
  }, [isPresent, exiting])

  return (
    <tr
      ref={rowRef}
      tabIndex={0}
      data-state={selected ? 'selected' : undefined}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onMouseOver={onMouseOver}
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea, label')) return
        onOpen?.()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target === event.currentTarget) onOpen?.()
      }}
      style={style}
      className={cn(
        'group relative cursor-pointer bg-surface-2 outline-none transition-colors duration-[120ms] ease-out [&>td]:border-b [&>td]:border-neutral-100 focus-visible:bg-surface-hover focus-visible:ring-2 focus-visible:ring-neutral-300 focus-visible:ring-inset dark:[&>td]:border-white/[0.06] dark:focus-visible:ring-neutral-600',
        sizes.row,
        dt.hover,
        entering && !exiting && 'motion-row-enter motion-row-highlight',
        exiting && 'al-row-exit',
        selected && dt.selected,
        selected &&
          // Sur le <tr>, un ::before devient une cellule anonyme (Chromium) et décale la ligne.
          '[&>td:first-child]:before:pointer-events-none [&>td:first-child]:before:absolute [&>td:first-child]:before:inset-y-0 [&>td:first-child]:before:start-0 [&>td:first-child]:before:z-[3] [&>td:first-child]:before:w-0.5 [&>td:first-child]:before:bg-blue-600 dark:[&>td:first-child]:before:bg-blue-400',
        className,
      )}
    >
      {children}
    </tr>
  )
}

export function DataTableCell({
  align,
  className,
  sticky,
  stickyLeft,
  children,
}: {
  align?: 'end'
  className?: string
  sticky?: boolean
  stickyLeft?: number
  children: ReactNode
}) {
  const density = useContext(DensityCtx)
  const sizes = dtDensity[density]
  return (
    <td
      style={sticky ? { left: stickyLeft ?? 0 } : undefined}
      className={cn(
        'overflow-hidden px-4 align-middle',
        sizes.cell,
        dt.nowrap,
        align === 'end' && 'text-end',
        sticky && dt.stickyCell,
        className,
      )}
    >
      {children}
    </td>
  )
}
