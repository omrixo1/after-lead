import { useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { Pagination, surface } from '@afterlead/ui'

import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export type ReportColumn<T> = {
  id: string
  header: string
  /** Prefer ≤ 8 visible columns; extras go in the row drawer. */
  cell: (row: T) => ReactNode
  sortValue?: (row: T) => string | number | null | undefined
  align?: 'start' | 'end'
  className?: string
  /** Highlight column with an inline bar / % chip. */
  primary?: boolean
}

export type ReportTableProps<T> = {
  rows: T[]
  columns: Array<ReportColumn<T>>
  rowKey: (row: T) => string
  pageSize?: number
  onRowClick?: (row: T) => void
  /** Extra fields shown in a side drawer when a row is opened (keep table ≤ 8 cols). */
  drawerFields?: Array<{ label: string; value: (row: T) => ReactNode }>
  drawerTitle?: (row: T) => string
  emptyTitle?: string
  emptyHint?: string
  className?: string
  'aria-label'?: string
}

type SortState = { id: string; dir: 'asc' | 'desc' } | null

/**
 * Analytics report table: sticky header, sortable, right-aligned numbers,
 * Shopify « 1–20 sur 134 ‹ › » pagination. Keep ≤ ~8 columns; rest in a drawer.
 */
export function ReportTable<T>({
  rows,
  columns,
  rowKey,
  pageSize = 20,
  onRowClick,
  drawerFields,
  drawerTitle,
  emptyTitle,
  emptyHint,
  className,
  'aria-label': ariaLabel,
}: ReportTableProps<T>) {
  const { t } = useI18n()
  const [sort, setSort] = useState<SortState>(null)
  const [page, setPage] = useState(0)
  const [openRow, setOpenRow] = useState<T | null>(null)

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

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize))
  const safePage = Math.min(page, pageCount - 1)
  const slice = sorted.slice(safePage * pageSize, safePage * pageSize + pageSize)
  const from = sorted.length === 0 ? 0 : safePage * pageSize + 1
  const to = Math.min(sorted.length, (safePage + 1) * pageSize)

  const toggleSort = (id: string) => {
    setSort((prev) => {
      if (!prev || prev.id !== id) return { id, dir: 'desc' }
      if (prev.dir === 'desc') return { id, dir: 'asc' }
      return null
    })
    setPage(0)
  }

  function handleRow(row: T) {
    onRowClick?.(row)
    if (drawerFields?.length) setOpenRow(row)
  }

  if (rows.length === 0) {
    return (
      <div className={cn(surface.card, 'flex flex-col items-center justify-center gap-1 px-6 py-12 text-center', className)}>
        <p className="text-label text-content">{emptyTitle ?? t('analyticsUi.empty.title')}</p>
        <p className="text-body-md text-content-secondary">
          {emptyHint ?? t('analyticsUi.empty.hint')}
        </p>
      </div>
    )
  }

  return (
    <>
      <div className={cn(surface.card, 'overflow-hidden', className)}>
        <div className="max-h-[min(60vh,520px)] overflow-auto p-2">
          <table className="text-body-md w-full border-collapse" aria-label={ariaLabel}>
            <thead className="sticky top-0 z-10 bg-[#f7f7f7] dark:bg-surface-secondary">
              <tr className="h-[31px]">
                {columns.map((col) => {
                  const sortable = Boolean(col.sortValue)
                  const active = sort?.id === col.id
                  const Icon = !active ? ArrowUpDown : sort!.dir === 'asc' ? ArrowUp : ArrowDown
                  return (
                    <th
                      key={col.id}
                      scope="col"
                      className={cn(
                        'text-th px-3 py-1.5 text-content-secondary',
                        col.align === 'end' ? 'text-end' : 'text-start',
                        col.className,
                      )}
                    >
                      {sortable ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(col.id)}
                          className="inline-flex items-center gap-1 hover:text-content"
                        >
                          {col.header}
                          <Icon className="size-3 opacity-60" aria-hidden />
                        </button>
                      ) : (
                        col.header
                      )}
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {slice.map((row) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick || drawerFields?.length ? () => handleRow(row) : undefined}
                  className={cn(
                    'h-[33px] border-0 hover:bg-[#f7f7f7] dark:hover:bg-surface-secondary',
                    (onRowClick || drawerFields?.length) && 'cursor-pointer',
                  )}
                >
                  {columns.map((col) => (
                    <td
                      key={col.id}
                      className={cn(
                        'px-3 py-1.5 tabular-nums',
                        col.align === 'end' ? 'text-end' : 'text-start',
                        col.primary && 'font-medium',
                        col.className,
                      )}
                    >
                      {col.cell(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination
          label={t('analyticsUi.pagination', { from, to, total: sorted.length })}
          page={safePage}
          pageCount={pageCount}
          onPageChange={setPage}
          onPrev={() => setPage((p) => Math.max(0, p - 1))}
          onNext={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
          prevDisabled={safePage <= 0}
          nextDisabled={safePage >= pageCount - 1}
          prevLabel={t('analyticsUi.prev')}
          nextLabel={t('analyticsUi.next')}
        />
      </div>

      {drawerFields?.length ? (
        <Sheet open={openRow != null} onOpenChange={(o) => !o && setOpenRow(null)}>
          <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
            <SheetHeader className="border-b border-surface-border px-4 py-3">
              <SheetTitle>
                {openRow ? drawerTitle?.(openRow) ?? t('analyticsUi.drawer.title') : '—'}
              </SheetTitle>
            </SheetHeader>
            {openRow ? (
              <dl className="flex flex-col gap-3 overflow-auto px-4 py-4">
                {drawerFields.map((f) => (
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
