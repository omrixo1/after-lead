import { createContext, useContext, type CSSProperties, type ReactNode } from 'react'

import { cn } from '../cn'

import { dt, dtDensity, dtFont, type TableDensity } from './tokens'

export type DataColumn = {
  id: string
  header: ReactNode
  width: string
  align?: 'end'
  sticky?: boolean
}

const DensityCtx = createContext<TableDensity>('comfortable')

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
}) {
  const sizes = dtDensity[density]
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
          !bare && 'overflow-hidden rounded-xl border shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:shadow-none',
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
                          <div className="flex items-center gap-2.5">
                            <div className="size-8 shrink-0 animate-pulse rounded-full bg-neutral-100 motion-reduce:animate-none dark:bg-white/10" />
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="h-3 max-w-[70%] animate-pulse rounded-md bg-neutral-100 motion-reduce:animate-none dark:bg-white/10" />
                              <div className="h-2.5 max-w-[40%] animate-pulse rounded-md bg-neutral-100 motion-reduce:animate-none dark:bg-white/10" />
                            </div>
                          </div>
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
                  : children}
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
  className,
  style,
  children,
}: {
  selected?: boolean
  onOpen?: () => void
  onMouseEnter?: (event: React.MouseEvent<HTMLTableRowElement>) => void
  onMouseLeave?: () => void
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  const density = useContext(DensityCtx)
  const sizes = dtDensity[density]
  return (
    <tr
      tabIndex={0}
      data-state={selected ? 'selected' : undefined}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea, label')) return
        onOpen?.()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target === event.currentTarget) onOpen?.()
      }}
      style={style}
      className={cn(
        'group relative cursor-pointer bg-white outline-none transition-colors duration-[120ms] ease-out [&>td]:border-b [&>td]:border-neutral-100 focus-visible:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-neutral-300 focus-visible:ring-inset dark:bg-neutral-900 dark:[&>td]:border-white/[0.06] dark:focus-visible:bg-neutral-900/60 dark:focus-visible:ring-neutral-600',
        sizes.row,
        !selected && dt.hover,
        selected && dt.selected,
        selected && dt.selectedHover,
        selected &&
          'before:pointer-events-none before:absolute before:inset-y-0 before:start-0 before:z-[3] before:w-0.5 before:bg-blue-600 dark:before:bg-blue-400',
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
