import {
  Children,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { Columns3 } from 'lucide-react'
import { AnimatePresence, usePresence } from 'motion/react'

import { cn } from '../cn'
import { IconButton } from '../components/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../components/menu'
import { useUiStrings } from '../components/ui-strings'
import { useMotionEnabled } from '../motion/motion-env'
import { MOTION_DURATION, MOTION_EASE, MOTION_MAX_ANIMATED_ROWS } from '../motion/tokens'

import { dt, dtDensity, dtFont, type TableDensity } from './tokens'

export type DataColumn = {
  id: string
  header: ReactNode
  width: string
  align?: 'end'
  sticky?: boolean
  /** Stick to the inline-end (⋯ actions). Mutually exclusive with `sticky`. */
  stickyEnd?: boolean
  /** Label in the column picker when `header` is not plain text. */
  pickerLabel?: string
  /** Can be hidden from the column picker (default: true unless sticky or without a header label). */
  hideable?: boolean
  /** Hidden until the user shows it from the column picker. */
  defaultHidden?: boolean
  /** Every row is empty for this column: hidden while `hideEmptyColumns` is on. */
  empty?: boolean
}

const DensityCtx = createContext<TableDensity>('compact')
/** Indexes of the rendered columns, or null when every column is shown. */
const VisibleColumnsCtx = createContext<readonly number[] | null>(null)

const COLUMNS_STORAGE_PREFIX = 'al.dt.columns.'

type ColumnPrefs = { hidden: string[]; shown: string[] }

function readColumnPrefs(key: string | undefined): ColumnPrefs {
  if (!key || typeof window === 'undefined') return { hidden: [], shown: [] }
  try {
    const raw = JSON.parse(window.localStorage.getItem(COLUMNS_STORAGE_PREFIX + key) ?? 'null') as Partial<ColumnPrefs> | null
    return {
      hidden: Array.isArray(raw?.hidden) ? raw.hidden.filter((v): v is string => typeof v === 'string') : [],
      shown: Array.isArray(raw?.shown) ? raw.shown.filter((v): v is string => typeof v === 'string') : [],
    }
  } catch {
    return { hidden: [], shown: [] }
  }
}

function columnLabel(column: DataColumn): string {
  if (column.pickerLabel) return column.pickerLabel
  return typeof column.header === 'string' ? column.header : ''
}

function isHideable(column: DataColumn): boolean {
  return column.hideable ?? (!column.sticky && !column.stickyEnd && columnLabel(column) !== '')
}

/** True when `value` has nothing to show for every row (null, undefined, '', '—', empty array). */
export function isColumnEmpty<T>(rows: readonly T[], value: (row: T) => unknown): boolean {
  if (rows.length === 0) return false
  return rows.every((row) => {
    const v = value(row)
    if (v == null) return true
    if (typeof v === 'string') return v.trim() === '' || v.trim() === '—'
    if (Array.isArray(v)) return v.length === 0
    return false
  })
}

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
  density = 'compact',
  renderSkeletonCell,
  columnsKey,
  hideEmptyColumns = true,
  dimmed = false,
  stickyTop = 0,
}: {
  columns: DataColumn[]
  loading?: boolean
  /** Rows are a placeholder (e.g. previous page) until fresh data arrives: shown faded, not clickable. */
  dimmed?: boolean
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
  /**
   * Enables the column picker; the user's choice is remembered per table under this key.
   * Rows must render one DataTableCell per column, in column order.
   */
  columnsKey?: string
  /** Hide columns flagged `empty` (no value on any row). */
  hideEmptyColumns?: boolean
  /**
   * Vertical offset for sticky column headers (px or CSS length).
   * Use when a page header / toolbar is also sticky above the table in the same scrollport.
   * Default `0` sticks under the top of the scroll container.
   */
  stickyTop?: number | string
}) {
  const sizes = dtDensity[density]
  const strings = useUiStrings()
  const motionEnabled = useMotionEnabled()
  const [prefs, setPrefs] = useState<ColumnPrefs>(() => readColumnPrefs(columnsKey))
  const savePrefs = useCallback(
    (next: ColumnPrefs) => {
      setPrefs(next)
      if (!columnsKey) return
      try {
        window.localStorage.setItem(COLUMNS_STORAGE_PREFIX + columnsKey, JSON.stringify(next))
      } catch {
        /* storage full or blocked: the choice lasts for this page only */
      }
    },
    [columnsKey],
  )
  const isUserHidden = useCallback(
    (column: DataColumn) =>
      isHideable(column) &&
      (prefs.hidden.includes(column.id) || (column.defaultHidden === true && !prefs.shown.includes(column.id))),
    [prefs],
  )
  const visibleIndexes = useMemo(() => {
    const out: number[] = []
    columns.forEach((column, index) => {
      if (isUserHidden(column)) return
      if (hideEmptyColumns && column.empty && isHideable(column) && !loading) return
      out.push(index)
    })
    return out
  }, [columns, isUserHidden, hideEmptyColumns, loading])
  const allVisible = visibleIndexes.length === columns.length
  const shownColumns = allVisible ? columns : visibleIndexes.map((index) => columns[index]!)
  const pickable = columnsKey ? columns.filter(isHideable) : []
  const toggleColumn = (column: DataColumn, visible: boolean) => {
    const hidden = prefs.hidden.filter((id) => id !== column.id)
    const shown = prefs.shown.filter((id) => id !== column.id)
    if (visible) shown.push(column.id)
    else hidden.push(column.id)
    savePrefs({ hidden, shown })
  }
  const rows = loading || isEmpty ? null : children
  const rowMotion = useRowMotion(rows, motionEnabled)
  let stickyLeft = 0
  const stickyOffsets = shownColumns.map((column) => {
    if (!column.sticky) return null
    const offset = stickyLeft
    const px = column.width.endsWith('px') ? Number.parseInt(column.width, 10) : 0
    stickyLeft += Number.isFinite(px) ? px : 0
    return offset
  })
  const headerTopStyle: CSSProperties['top'] = stickyTop

  return (
    <DensityCtx.Provider value={density}>
      <VisibleColumnsCtx.Provider value={allVisible ? null : visibleIndexes}>
      <div
        className={cn(
          'relative',
          !bare && 'overflow-hidden rounded-xl shadow-card',
          !bare && dt.headerLine,
          dt.surface,
        )}
        style={dtFont}
      >
        {pickable.length > 0 ? (
          <div className="absolute end-1.5 top-1.5 z-40">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <IconButton size="icon-sm" label={strings.columns} icon={<Columns3 />} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" searchable={false}>
                {pickable.map((column) => {
                  const autoHidden = hideEmptyColumns && column.empty === true
                  return (
                    <DropdownMenuCheckboxItem
                      key={column.id}
                      checked={!isUserHidden(column) && !autoHidden}
                      disabled={autoHidden}
                      onSelect={(event) => event.preventDefault()}
                      onCheckedChange={(checked) => toggleColumn(column, checked === true)}
                    >
                      {columnLabel(column)}
                      {autoHidden ? (
                        <span className="ms-1 text-neutral-400 dark:text-neutral-500">({strings.emptyColumn})</span>
                      ) : null}
                    </DropdownMenuCheckboxItem>
                  )
                })}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => savePrefs({ hidden: [], shown: [] })}>
                  {strings.resetColumns}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
        {/*
          Horizontal scroll only: overflow-y:clip so this wrapper is not a Y scrollport
          (overflow-x:auto + overflow-y:visible would compute to auto/auto and break sticky thead).
        */}
        <div className="overflow-x-auto overflow-y-clip">
          <table
            className="w-full table-fixed border-separate border-spacing-0 text-[13px] leading-5 font-normal"
            aria-label={label}
            aria-busy={loading || dimmed}
          >
            <colgroup>
              {shownColumns.map((column) => (
                <col key={column.id} style={{ width: column.width }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {shownColumns.map((column, index) => (
                  <th
                    key={column.id}
                    scope="col"
                    style={{
                      top: headerTopStyle,
                      ...(column.stickyEnd
                        ? { right: 0 }
                        : column.sticky
                          ? { left: stickyOffsets[index] ?? 0 }
                          : null),
                    }}
                    className={cn(
                      'sticky z-10 border-b px-4 text-start align-middle',
                      sizes.header,
                      dt.header,
                      dt.headerLine,
                      dt.headerBg,
                      dt.nowrap,
                      !bare && index === 0 && 'rounded-ss-lg',
                      !bare && index === shownColumns.length - 1 && 'rounded-se-lg',
                      column.align === 'end' && 'text-end',
                      (column.sticky || column.stickyEnd) && 'z-20',
                      column.stickyEnd && cn(dt.stickyCell, 'end-0 px-0'),
                      pickable.length > 0 && index === shownColumns.length - 1 && 'pe-11',
                    )}
                  >
                    {column.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody
              data-dimmed={dimmed && !loading ? '' : undefined}
              className={cn(
                'transition-opacity duration-150 motion-reduce:transition-none',
                dimmed && !loading && 'pointer-events-none opacity-50',
              )}
            >
              {loading
                ? Array.from({ length: skeletonRows }, (_, index) => (
                    <tr key={index} className={cn(sizes.row, 'border-b', dt.line)}>
                      {shownColumns.map((column, colIndex) => (
                        <td
                          key={column.id}
                          style={
                            column.stickyEnd
                              ? { right: 0 }
                              : column.sticky
                                ? { left: stickyOffsets[colIndex] ?? 0 }
                                : undefined
                          }
                          className={cn(
                            'px-4 align-middle',
                            sizes.cell,
                            (column.sticky || column.stickyEnd) && cn(dt.stickyCell, dt.surface),
                            column.stickyEnd && 'end-0 px-0',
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
                        <td colSpan={shownColumns.length} className="px-4 py-16 text-center text-[13px] leading-5 text-neutral-500">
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
      </VisibleColumnsCtx.Provider>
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
  const visibleColumns = useContext(VisibleColumnsCtx)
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
      {visibleColumns
        ? Children.map(children, (child, index) => (visibleColumns.includes(index) ? child : null))
        : children}
    </tr>
  )
}

export function DataTableCell({
  align,
  className,
  sticky,
  stickyEnd,
  stickyLeft,
  children,
}: {
  align?: 'end'
  className?: string
  sticky?: boolean
  stickyEnd?: boolean
  stickyLeft?: number
  children: ReactNode
}) {
  const density = useContext(DensityCtx)
  const sizes = dtDensity[density]
  return (
    <td
      style={stickyEnd ? { right: 0 } : sticky ? { left: stickyLeft ?? 0 } : undefined}
      className={cn(
        'overflow-hidden px-4 align-middle',
        sizes.cell,
        dt.nowrap,
        align === 'end' && 'text-end',
        (sticky || stickyEnd) && dt.stickyCell,
        stickyEnd && 'end-0',
        className,
      )}
    >
      {children}
    </td>
  )
}
