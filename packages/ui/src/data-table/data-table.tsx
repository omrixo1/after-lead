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
  type Ref,
} from 'react'
import { Columns3 } from 'lucide-react'
import { AnimatePresence, usePresence } from 'motion/react'

import { cn } from '../cn'
import { IconButton } from '../components/button'
import { useBatchedReveal } from '../components/reveal-batch'
import { SkeletonBar, skeletonBarWidth } from '../components/skeleton'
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
  loading: loadingProp = false,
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
  stickyAddon,
  stickyChromeRef,
  stickyChromeClassName,
  stickyChromeStuck = false,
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
   * Vertical offset for sticky chrome / thead (px or CSS length).
   * With `stickyAddon`, offsets the unified toolbar+header block.
   * Without it, offsets each `<th>`.
   */
  stickyTop?: number | string
  /**
   * When set, toolbar/addon + column header share ONE sticky block (no gap possible).
   * Body rows live in a separate horizontal scroller synced with the header.
   */
  stickyAddon?: ReactNode
  /** Ref to the unified sticky chrome (toolbar + header). */
  stickyChromeRef?: Ref<HTMLDivElement>
  stickyChromeClassName?: string
  /** Stuck visual (divider / shadow) for the unified chrome. */
  stickyChromeStuck?: boolean
}) {
  const loading = useBatchedReveal(loadingProp)
  const sizes = dtDensity[density]
  const strings = useUiStrings()
  const motionEnabled = useMotionEnabled()
  const [prefs, setPrefs] = useState<ColumnPrefs>(() => readColumnPrefs(columnsKey))
  const headerScrollRef = useRef<HTMLDivElement | null>(null)
  const bodyScrollRef = useRef<HTMLDivElement | null>(null)
  const syncingScroll = useRef(false)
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
  // Skeleton rows that were on screen fade out over the first real rows (same column grid).
  const loadingSinceRef = useRef<number | null>(null)
  const [skeletonFading, setSkeletonFading] = useState(false)
  useLayoutEffect(() => {
    if (loading) {
      if (loadingSinceRef.current == null) loadingSinceRef.current = Date.now()
      setSkeletonFading(false)
      return
    }
    const since = loadingSinceRef.current
    loadingSinceRef.current = null
    if (since == null || !motionEnabled || Date.now() - since < 250) return
    setSkeletonFading(true)
    const id = setTimeout(() => setSkeletonFading(false), 150)
    return () => clearTimeout(id)
  }, [loading, motionEnabled])
  let stickyLeft = 0
  const stickyOffsets = shownColumns.map((column) => {
    if (!column.sticky) return null
    const offset = stickyLeft
    const px = column.width.endsWith('px') ? Number.parseInt(column.width, 10) : 0
    stickyLeft += Number.isFinite(px) ? px : 0
    return offset
  })
  const unified = stickyAddon != null
  const headerTopStyle: CSSProperties['top'] = unified ? undefined : stickyTop

  const syncScroll = useCallback((from: 'header' | 'body') => {
    if (syncingScroll.current) return
    const header = headerScrollRef.current
    const body = bodyScrollRef.current
    if (!header || !body) return
    syncingScroll.current = true
    if (from === 'header') body.scrollLeft = header.scrollLeft
    else header.scrollLeft = body.scrollLeft
    syncingScroll.current = false
  }, [])

  const colgroup = (
    <colgroup>
      {shownColumns.map((column) => (
        <col key={column.id} style={{ width: column.width }} />
      ))}
    </colgroup>
  )

  const theadRow = (
    <thead data-dt-column-header>
      <tr>
        {shownColumns.map((column, index) => (
          <th
            key={column.id}
            scope="col"
            style={{
              ...(headerTopStyle != null ? { top: headerTopStyle } : null),
              ...(column.stickyEnd
                ? { right: 0 }
                : column.sticky
                  ? { left: stickyOffsets[index] ?? 0 }
                  : null),
            }}
            className={cn(
              'px-3 text-start align-middle',
              // Unified chrome: parent is sticky — th only need horizontal stickiness.
              unified ? 'relative z-10' : 'sticky z-10',
              (column.sticky || column.stickyEnd) && (unified ? 'sticky z-20' : 'z-20'),
              sizes.header,
              dt.header,
              dt.headerLine,
              dt.headerBg,
              dt.nowrap,
              !bare && index === 0 && 'rounded-s-lg',
              !bare && index === shownColumns.length - 1 && 'rounded-e-lg',
              column.align === 'end' && 'text-end',
              (column.sticky || column.stickyEnd) && dt.stickyHeaderCell,
              column.stickyEnd && 'end-0 px-0',
              pickable.length > 0 && index === shownColumns.length - 1 && 'pe-11',
            )}
          >
            {column.header}
          </th>
        ))}
      </tr>
    </thead>
  )

  const skeletonRowsEl = Array.from({ length: skeletonRows }, (_, index) => (
    <tr key={index} className={cn(sizes.row, dt.line)}>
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
            'px-3 align-middle',
            sizes.cell,
            (column.sticky || column.stickyEnd) && cn(dt.stickyCell, dt.surface),
            column.stickyEnd && 'end-0 px-0',
          )}
        >
          {renderSkeletonCell ? (
            renderSkeletonCell(column, index)
          ) : (
            <SkeletonBar
              width={skeletonBarWidth(index, colIndex)}
              className={cn(column.align === 'end' && 'ms-auto')}
            />
          )}
        </td>
      ))}
    </tr>
  ))

  const tbody = (
    <tbody
      data-dimmed={dimmed && !loading ? '' : undefined}
      className={cn(
        'relative z-0 transition-opacity duration-150 motion-reduce:transition-none',
        dimmed && !loading && 'pointer-events-none opacity-50',
        skeletonFading && 'content-reveal',
      )}
    >
      {loading
        ? skeletonRowsEl
        : isEmpty
          ? (
              <tr>
                <td colSpan={shownColumns.length} className="px-3 py-16 text-center text-body-md text-neutral-500">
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
  )

  const skeletonOverlay = (withHeader: boolean) =>
    skeletonFading ? (
      <table
        aria-hidden
        className="skeleton-crossfade-out absolute inset-x-0 top-0 w-full table-fixed border-separate border-spacing-0 text-label [&_thead]:invisible"
        style={{ ['--skeleton-delay' as string]: '0ms' }}
      >
        {colgroup}
        {withHeader ? theadRow : null}
        <tbody>{skeletonRowsEl}</tbody>
      </table>
    ) : null

  const columnPicker =
    pickable.length > 0 ? (
      <div className={cn('absolute end-1.5 z-40', unified ? 'top-1.5' : 'top-1.5')}>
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
    ) : null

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
        {unified ? (
          <>
            <div
              ref={stickyChromeRef}
              data-dt-sticky-chrome
              className={cn(
                'sticky z-20 bg-card transition-[box-shadow,border-color] duration-150',
                stickyChromeStuck &&
                  'shadow-[0_1px_0_rgba(0,0,0,0.06)] dark:shadow-[0_1px_0_rgba(0,0,0,0.35)]',
                stickyChromeClassName,
              )}
              style={{ top: stickyTop }}
            >
              {stickyAddon}
              <div className="relative">
                {columnPicker}
                {/*
                  Header scroller: overflow-y clip so this is not a Y scrollport.
                  scrollLeft synced with the body scroller below.
                */}
                <div
                  ref={headerScrollRef}
                  data-dt-header-scroll
                  className="overflow-x-auto overflow-y-clip [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
                  onScroll={() => syncScroll('header')}
                >
                  <table className="w-full table-fixed border-separate border-spacing-0 text-body-md font-normal">
                    {colgroup}
                    {theadRow}
                  </table>
                </div>
              </div>
            </div>
            <div
              ref={bodyScrollRef}
              data-dt-body-scroll
              className="relative overflow-x-auto overflow-y-clip"
              onScroll={() => syncScroll('body')}
            >
              <table
                className="w-full table-fixed border-separate border-spacing-0 text-label"
                aria-label={label}
                aria-busy={loading || dimmed}
              >
                {colgroup}
                {tbody}
              </table>
              {skeletonOverlay(false)}
            </div>
          </>
        ) : (
          <>
            {columnPicker}
            {/*
              Horizontal scroll only: overflow-y:clip so this wrapper is not a Y scrollport
              (overflow-x:auto + overflow-y:visible would compute to auto/auto and break sticky thead).
            */}
            <div className="relative overflow-x-auto overflow-y-clip">
              <table
                className="w-full table-fixed border-separate border-spacing-0 text-label"
                aria-label={label}
                aria-busy={loading || dimmed}
              >
                {colgroup}
                {theadRow}
                {tbody}
              </table>
              {skeletonOverlay(true)}
            </div>
          </>
        )}
        {footer ? <div className={cn('border-t border-transparent px-3 py-2.5', dt.headerBg)}>{footer}</div> : null}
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
        // React bubbles clicks from portaled menus / dialogs through the row: only real row clicks open it.
        if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return
        if (
          event.target instanceof Element &&
          event.target.closest('button, a, input, select, textarea, label, [data-cell-trigger], [role="menuitem"]')
        ) {
          return
        }
        onOpen?.()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target === event.currentTarget) onOpen?.()
      }}
      style={style}
      className={cn(
        'group relative cursor-pointer outline-none transition-colors duration-[150ms] ease-[var(--motion-ease-enter)] [&>td]:bg-card [&>td]:transition-colors [&>td]:duration-[150ms] hover:[&>td]:bg-surface-hover focus-visible:[&>td]:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-300 focus-visible:ring-inset dark:focus-visible:ring-neutral-600 [&>td:first-child]:group-hover:rounded-s-lg [&>td:last-child]:group-hover:rounded-e-lg [&>td:first-child]:group-focus-visible:rounded-s-lg [&>td:last-child]:group-focus-visible:rounded-e-lg',
        sizes.row,
        entering && !exiting && 'motion-row-enter motion-row-highlight',
        exiting && 'al-row-exit',
        selected && '[&>td]:bg-[var(--dt-selected)]',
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
        'overflow-hidden px-3 align-middle',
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
