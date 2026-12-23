/**
 * Declarative IndexTable for list UIs (analytics, settings, finance, WMS…).
 * Compositional row/cell tables for Orders/Products stay in `./data-table`.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'

import { cn } from '../cn'
import { Button } from '../components/button'
import { Checkbox } from '../components/checkbox'
import { SkeletonBar } from '../components/skeleton'
import { useUiStrings } from '../components/ui-strings'
import { useBelow1440, useBelow1600, useBelow900 } from '../hooks/use-media-query'
import { FIRST_PAINT_ROWS, useAfterFirstPaint } from '../motion/use-after-first-paint'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '../primitives/sheet'
import { surface } from '../theme/tokens'

/** IndexTable density — header 36 / row 44 / subtitle row 52. */
export const dataTableChrome = {
  header: 'h-9',
  row: 'h-11',
  rowSub: 'h-[52px]',
  headerText: 'text-th font-medium text-content-secondary',
  line: 'border-b border-surface-border-subtle',
  hover: 'hover:bg-surface-hover',
  headerBand: 'bg-surface-secondary',
} as const

function formatTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ''))
}

export type DataTableAlign = 'start' | 'end'

export type DataTableColumn<T> = {
  id: string
  header: string
  cell: (row: T) => ReactNode
  sortValue?: (row: T) => string | number | null | undefined
  align?: DataTableAlign
  className?: string
  /** Bold / primary metric column. */
  primary?: boolean
  /**
   * Below the table `collapseBelow` breakpoint this column leaves the table and
   * appears in the expandable row / drawer. Defaults to true for columns after
   * the first three when unset.
   */
  secondary?: boolean
  /** When true, row uses 52 px height if any cell in the row has a subtitle layout. */
  hasSubtitle?: boolean
}

export type DataTableSelection<T> = {
  selectedKeys: ReadonlySet<string>
  onChange: (next: Set<string>) => void
  bulkBar?: (ctx: { selected: T[]; clear: () => void }) => ReactNode
}

export type DataTableProps<T> = {
  rows: T[]
  columns: Array<DataTableColumn<T>>
  rowKey: (row: T) => string
  pageSize?: number
  onRowClick?: (row: T) => void
  /** Card title inside the card (14 px semibold). */
  title?: ReactNode
  /** Right action in the title band (e.g. Voir tout). */
  titleAction?: ReactNode
  /**
   * Top / rank lists: grey rank column + optional share bar under the primary value.
   * Hides pagination when rows ≤ 10.
   */
  variant?: 'default' | 'top'
  rankOf?: (row: T, index: number) => number | null
  /** 0–1 share of total for the thin bar under the primary cell. */
  shareOf?: (row: T) => number | null | undefined
  /** Extra fields for the narrow expandable drawer. */
  drawerFields?: Array<{ label: string; value: (row: T) => ReactNode }>
  drawerTitle?: (row: T) => string
  emptyTitle?: string
  emptyHint?: string
  /** Short filled table (e.g. 1 row) — discreet footer instead of empty space. */
  shortFillHint?: string
  loading?: boolean
  skeletonRows?: number
  selection?: DataTableSelection<T>
  className?: string
  'aria-label'?: string
  /** Controlled sort (optional). */
  sort?: { id: string; dir: 'asc' | 'desc' } | null
  onSortChange?: (next: { id: string; dir: 'asc' | 'desc' } | null) => void
  /** Per-row `<tr>` class (e.g. scan verification tones). */
  rowClassName?: (row: T) => string | undefined
  /**
   * Viewport width at which `secondary` columns move into the row drawer.
   * Default `900` (matches most IndexTables); use `1600` for wide payroll grids.
   */
  collapseBelow?: 900 | 1440 | 1600
}

type SortState = { id: string; dir: 'asc' | 'desc' } | null

function formatMoneyParts(
  amount: number | null | undefined,
  currency = 'TND',
): { body: string; currency: string } | null {
  if (amount == null || !Number.isFinite(amount)) return null
  const body = new Intl.NumberFormat('fr-TN', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(amount)
  return { body, currency }
}

/** Currency cell: number + small grey unit (« 748,500 » + « TND »). */
export function DataTableMoney({
  amount,
  currency = 'TND',
  className,
}: {
  amount: number | null | undefined
  currency?: string
  className?: string
}) {
  const parts = formatMoneyParts(amount, currency)
  if (!parts) return <span className={cn('tabular-nums text-content-secondary', className)}>—</span>
  return (
    <span
      className={cn(
        'inline-flex items-baseline justify-end gap-1 whitespace-nowrap tabular-nums',
        className,
      )}
    >
      <span className="text-content">{parts.body}</span>
      <span className="text-body-xs text-content-secondary">{parts.currency}</span>
    </span>
  )
}

/** First-column identity: optional 28 px thumb + name + grey subtitle. */
export function DataTableIdentity({
  name,
  subtitle,
  imageUrl,
  avatar,
  className,
}: {
  name: ReactNode
  subtitle?: ReactNode
  imageUrl?: string | null
  avatar?: ReactNode
  className?: string
}) {
  return (
    <span className={cn('flex min-w-0 items-center gap-2.5', className)}>
      {avatar ? (
        <span className="size-7 shrink-0 overflow-hidden rounded-md">{avatar}</span>
      ) : imageUrl ? (
        <img src={imageUrl} alt="" className="size-7 shrink-0 rounded-md object-cover" />
      ) : null}
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-content">{name}</span>
        {subtitle ? (
          <span className="truncate text-body-xs text-content-secondary">{subtitle}</span>
        ) : null}
      </span>
    </span>
  )
}

function ShareBar({ share }: { share: number }) {
  const pct = Math.max(0, Math.min(100, share * 100))
  return (
    <span className="mt-1 block h-0.5 w-full max-w-[7.5rem] overflow-hidden rounded-full bg-surface-secondary ms-auto">
      <span className="block h-full rounded-full bg-content/35" style={{ width: `${pct}%` }} />
    </span>
  )
}

function DataTableSkeleton({
  columns,
  rows,
  showRank,
  showCheck,
  title,
}: {
  columns: number
  rows: number
  showRank: boolean
  showCheck: boolean
  title?: boolean
}) {
  const cols = columns + (showRank ? 1 : 0) + (showCheck ? 1 : 0)
  return (
    <div className={cn(surface.card, 'w-full min-w-0 overflow-hidden p-0')}>
      {title ? (
        <div className="flex h-11 items-center border-b border-surface-border-subtle px-3.5">
          <SkeletonBar width={140} className="!h-3.5" />
        </div>
      ) : null}
      <div className={cn(dataTableChrome.headerBand, dataTableChrome.header, 'flex items-center gap-3 px-3')}>
        {Array.from({ length: cols }).map((_, i) => (
          <SkeletonBar key={i} width={i === 0 ? '28%' : '12%'} className="!h-2.5" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, r) => (
        <div
          key={r}
          className={cn(
            dataTableChrome.row,
            dataTableChrome.line,
            'flex items-center gap-3 px-3 last:border-0',
          )}
        >
          {Array.from({ length: cols }).map((_, c) => (
            <SkeletonBar key={c} width={c === 0 ? '36%' : '10%'} className="!h-2.5" />
          ))}
        </div>
      ))}
    </div>
  )
}

/**
 * Shopify IndexTable-style card table: flush card, 36 px header band, 44/52 px rows,
 * hover sort icons, optional Top rank + share bar, footer pagination (hidden when one page).
 * Sort arrows: visible on header hover and on the active sorted column only.
 */
export function IndexTable<T>({
  rows,
  columns,
  rowKey,
  pageSize = 20,
  onRowClick,
  title,
  titleAction,
  variant = 'default',
  rankOf,
  shareOf,
  drawerFields,
  drawerTitle,
  emptyTitle,
  emptyHint,
  shortFillHint,
  loading,
  skeletonRows = 8,
  selection,
  className,
  'aria-label': ariaLabel,
  sort: sortControlled,
  onSortChange,
  rowClassName,
  collapseBelow = 900,
}: DataTableProps<T>) {
  const strings = useUiStrings()
  const [sortLocal, setSortLocal] = useState<SortState>(null)
  const sort = sortControlled !== undefined ? sortControlled : sortLocal
  const setSort = (next: SortState) => {
    onSortChange?.(next)
    if (sortControlled === undefined) setSortLocal(next)
  }
  const [page, setPage] = useState(0)
  const [openRow, setOpenRow] = useState<T | null>(null)
  const [expandedKey, setExpandedKey] = useState<string | null>(null)
  const below900 = useBelow900()
  const below1440 = useBelow1440()
  const below1600 = useBelow1600()
  const narrow =
    collapseBelow === 1600 ? below1600 : collapseBelow === 1440 ? below1440 : below900
  const isTop = variant === 'top'
  const effectivePageSize = isTop && rows.length <= 10 ? Math.max(rows.length, 1) : pageSize

  const resolved = useMemo(
    () =>
      columns.map((col, i) => ({
        ...col,
        secondary: col.secondary ?? i >= 3,
      })),
    [columns],
  )
  const visibleCols = useMemo(
    () => (narrow ? resolved.filter((c) => !c.secondary) : resolved),
    [narrow, resolved],
  )
  const drawerCols = useMemo(
    () => (narrow ? resolved.filter((c) => c.secondary) : []),
    [narrow, resolved],
  )

  const sorted = useMemo(() => {
    if (!sort) return rows
    const col = columns.find((c) => c.id === sort.id)
    if (!col?.sortValue) return rows
    const copy = [...rows]
    copy.sort((a, b) => {
      const av = col.sortValue!(a)
      const bv = col.sortValue!(b)
      if (av == null && bv == null) return 0
      if (av == null) return 1
      if (bv == null) return -1
      if (typeof av === 'number' && typeof bv === 'number') {
        return sort.dir === 'asc' ? av - bv : bv - av
      }
      const as = String(av)
      const bs = String(bv)
      return sort.dir === 'asc' ? as.localeCompare(bs) : bs.localeCompare(as)
    })
    return copy
  }, [rows, columns, sort])

  useEffect(() => {
    setPage(0)
  }, [rows, sort, effectivePageSize])

  const pageCount = Math.max(1, Math.ceil(sorted.length / effectivePageSize))
  const safePage = Math.min(page, pageCount - 1)
  // A screenful with the page, the rows below the fold right after.
  const allRows = useAfterFirstPaint()
  const slice = sorted.slice(
    safePage * effectivePageSize,
    safePage * effectivePageSize + (allRows ? effectivePageSize : Math.min(effectivePageSize, FIRST_PAINT_ROWS)),
  )
  const from = sorted.length === 0 ? 0 : safePage * effectivePageSize + 1
  const to = Math.min(sorted.length, (safePage + 1) * effectivePageSize)
  const showPagination = sorted.length > effectivePageSize && !(isTop && rows.length <= 10)

  const toggleSort = (id: string) => {
    const prev = sort
    if (!prev || prev.id !== id) setSort({ id, dir: 'desc' })
    else if (prev.dir === 'desc') setSort({ id, dir: 'asc' })
    else setSort(null)
  }

  const canOpenDrawer = Boolean(drawerFields?.length || drawerCols.length)
  const showCheck = Boolean(selection)
  const showRank = isTop || Boolean(rankOf)

  const allKeysOnPage = slice.map(rowKey)
  const allSelectedOnPage =
    showCheck && allKeysOnPage.length > 0 && allKeysOnPage.every((k) => selection!.selectedKeys.has(k))
  const someSelectedOnPage =
    showCheck && allKeysOnPage.some((k) => selection!.selectedKeys.has(k)) && !allSelectedOnPage

  function toggleAllPage() {
    if (!selection) return
    const next = new Set(selection.selectedKeys)
    if (allSelectedOnPage) allKeysOnPage.forEach((k) => next.delete(k))
    else allKeysOnPage.forEach((k) => next.add(k))
    selection.onChange(next)
  }

  function toggleRow(key: string) {
    if (!selection) return
    const next = new Set(selection.selectedKeys)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    selection.onChange(next)
  }

  function handleRow(row: T, key: string) {
    onRowClick?.(row)
    if (narrow && canOpenDrawer) {
      setExpandedKey((prev) => (prev === key ? null : key))
      setOpenRow(row)
    } else if (canOpenDrawer && !narrow) {
      setOpenRow(row)
    }
  }

  if (loading) {
    return (
      <DataTableSkeleton
        columns={visibleCols.length || columns.length}
        rows={skeletonRows}
        showRank={showRank}
        showCheck={showCheck}
        title={Boolean(title)}
      />
    )
  }

  if (rows.length === 0) {
    return (
      <div
        className={cn(
          surface.card,
          'flex flex-col overflow-hidden p-0',
          className,
        )}
      >
        {title ? (
          <div className="flex h-11 items-center gap-2 border-b border-surface-border-subtle px-3.5">
            <h3 className="text-body-md font-semibold text-content">{title}</h3>
            {titleAction ? <div className="ms-auto">{titleAction}</div> : null}
          </div>
        ) : null}
        <div className="flex flex-col items-center justify-center gap-1 px-6 py-10 text-center">
          <p className="text-label text-content">{emptyTitle ?? strings.dataTableEmptyTitle}</p>
          <p className="text-body-md text-content-secondary">
            {emptyHint ?? strings.dataTableEmptyHint}
          </p>
        </div>
      </div>
    )
  }

  const selectedRows = selection
    ? sorted.filter((r) => selection.selectedKeys.has(rowKey(r)))
    : []

  const tallRows = columns.some((c) => c.hasSubtitle)

  return (
    <>
      <div className={cn(surface.card, 'flex h-full w-full min-w-0 flex-col overflow-hidden p-0', className)}>
        {title ? (
          <div className="flex h-11 shrink-0 items-center gap-2 border-b border-surface-border-subtle px-3.5">
            <h3 className="text-body-md font-semibold text-content">{title}</h3>
            {titleAction ? <div className="ms-auto shrink-0">{titleAction}</div> : null}
          </div>
        ) : null}

        {selection && selectedRows.length > 0 && selection.bulkBar ? (
          <div className="flex shrink-0 items-center gap-2 border-b border-surface-border-subtle bg-surface-secondary px-3.5 py-2">
            {selection.bulkBar({
              selected: selectedRows,
              clear: () => selection.onChange(new Set()),
            })}
          </div>
        ) : null}

        <div className="min-h-0 min-w-0 flex-1 overflow-x-auto overflow-y-auto">
          <table className="w-full min-w-full border-collapse text-body-md" aria-label={ariaLabel}>
            <thead className={cn('sticky top-0 z-10', dataTableChrome.headerBand)}>
              <tr className={dataTableChrome.header}>
                {showCheck ? (
                  <th scope="col" className="w-10 px-3">
                    <Checkbox
                      checked={allSelectedOnPage ? true : someSelectedOnPage ? 'indeterminate' : false}
                      onCheckedChange={() => toggleAllPage()}
                      aria-label={strings.dataTableSelectAll}
                    />
                  </th>
                ) : null}
                {showRank ? (
                  <th
                    scope="col"
                    className={cn('w-8 px-2 text-start', dataTableChrome.headerText)}
                  >
                    #
                  </th>
                ) : null}
                {visibleCols.map((col) => {
                  const sortable = Boolean(col.sortValue)
                  const active = sort?.id === col.id
                  const SortIcon = !active
                    ? ArrowUpDown
                    : sort!.dir === 'asc'
                      ? ArrowUp
                      : ArrowDown
                  return (
                    <th
                      key={col.id}
                      scope="col"
                      className={cn(
                        'group whitespace-nowrap px-3',
                        dataTableChrome.headerText,
                        col.align === 'end' ? 'text-end' : 'text-start',
                        sortable && 'cursor-pointer select-none',
                        col.className,
                      )}
                      onClick={sortable ? () => toggleSort(col.id) : undefined}
                      aria-sort={
                        active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined
                      }
                    >
                      <span
                        className={cn(
                          'inline-flex items-center gap-1',
                          col.align === 'end' && 'flex-row-reverse',
                        )}
                      >
                        {col.header}
                        {sortable ? (
                          <SortIcon
                            className={cn(
                              'size-3.5 shrink-0 transition-opacity',
                              active ? 'opacity-70' : 'opacity-0 group-hover:opacity-50',
                            )}
                            aria-hidden
                          />
                        ) : null}
                      </span>
                    </th>
                  )
                })}
                {narrow && canOpenDrawer ? <th className="w-8" aria-hidden /> : null}
              </tr>
            </thead>
            <tbody>
              {slice.map((row, i) => {
                const key = rowKey(row)
                const absoluteIndex = safePage * effectivePageSize + i
                const rank = rankOf ? rankOf(row, absoluteIndex) : isTop ? absoluteIndex + 1 : null
                const share = shareOf?.(row)
                const selected = selection?.selectedKeys.has(key) ?? false
                const clickable = Boolean(onRowClick || canOpenDrawer)
                const rowTall = tallRows
                return (
                  <tr
                    key={key}
                    tabIndex={clickable ? 0 : undefined}
                    data-state={selected ? 'selected' : undefined}
                    onClick={clickable ? () => handleRow(row, key) : undefined}
                    onKeyDown={
                      clickable
                        ? (e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              handleRow(row, key)
                            }
                          }
                        : undefined
                    }
                    className={cn(
                      rowTall ? dataTableChrome.rowSub : dataTableChrome.row,
                      dataTableChrome.line,
                      dataTableChrome.hover,
                      'last:border-0 last:[&>td:first-child]:rounded-bl-xl last:[&>td:last-child]:rounded-br-xl',
                      clickable && 'cursor-pointer focus-visible:bg-surface-hover focus-visible:outline-none',
                      selected && 'bg-[var(--dt-selected,#fff4ec)] dark:bg-[var(--dt-selected,#2b211b)]',
                      rowClassName?.(row),
                    )}
                  >
                    {showCheck ? (
                      <td className="px-3" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={selected}
                          onCheckedChange={() => toggleRow(key)}
                          aria-label={strings.dataTableSelectRow}
                        />
                      </td>
                    ) : null}
                    {showRank ? (
                      <td className="px-2 tabular-nums text-content-secondary">{rank ?? ''}</td>
                    ) : null}
                    {visibleCols.map((col) => {
                      const isPrimary = col.primary
                      const showShare = isPrimary && share != null && Number.isFinite(share)
                      return (
                        <td
                          key={col.id}
                          className={cn(
                            'px-3 tabular-nums whitespace-nowrap',
                            col.align === 'end' ? 'text-end' : 'text-start',
                            isPrimary && 'font-medium',
                            col.className,
                          )}
                        >
                          <span className="block min-w-0 max-w-full">{col.cell(row)}</span>
                          {showShare ? <ShareBar share={share!} /> : null}
                        </td>
                      )
                    })}
                    {narrow && canOpenDrawer ? (
                      <td className="px-2 text-content-secondary">
                        <ChevronDown
                          className={cn(
                            'size-4 transition-transform',
                            expandedKey === key && 'rotate-180',
                          )}
                          aria-hidden
                        />
                      </td>
                    ) : null}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {shortFillHint && sorted.length > 0 && sorted.length < 3 && !showPagination ? (
          <p className="shrink-0 border-t border-surface-border-subtle px-3.5 py-2 text-body-xs text-content-secondary">
            {shortFillHint}
          </p>
        ) : null}

        {showPagination ? (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-surface-border-subtle px-3 py-2">
            <span className="tabular-nums text-body-sm text-content-secondary">
              {formatTemplate(strings.dataTablePagination, {
                from,
                to,
                total: sorted.length,
              })}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={strings.dataTablePrev}
              disabled={safePage <= 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="shadow-none"
            >
              <ChevronLeft className="rtl:rotate-180" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={strings.dataTableNext}
              disabled={safePage >= pageCount - 1}
              onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
              className="shadow-none"
            >
              <ChevronRight className="rtl:rotate-180" />
            </Button>
          </div>
        ) : null}
      </div>

      {canOpenDrawer ? (
        <Sheet open={openRow != null} onOpenChange={(o) => !o && setOpenRow(null)}>
          <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
            <SheetHeader className="border-b border-surface-border px-4 py-3">
              <SheetTitle>
                {openRow ? drawerTitle?.(openRow) ?? strings.dataTableDrawerTitle : ''}
              </SheetTitle>
            </SheetHeader>
            {openRow ? (
              <dl className="flex flex-col gap-3 overflow-auto px-4 py-4">
                {drawerCols.map((col) => (
                  <div key={col.id} className="flex flex-col gap-0.5">
                    <dt className="text-label-sm text-content-secondary">{col.header}</dt>
                    <dd className="text-body-md tabular-nums text-content">{col.cell(openRow)}</dd>
                  </div>
                ))}
                {drawerFields?.map((f) => (
                  <div key={f.label} className="flex flex-col gap-0.5">
                    <dt className="text-label-sm text-content-secondary">{f.label}</dt>
                    <dd className="text-body-md tabular-nums text-content">{f.value(openRow)}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </SheetContent>
        </Sheet>
      ) : null}
    </>
  )
}
