import '@fontsource-variable/inter'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

import { dt, dtFont } from './tokens'

export type DataColumn = {
  id: string
  header: ReactNode
  width: string
  align?: 'end'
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
}) {
  return (
    <div className={cn(!bare && 'overflow-hidden rounded-xl border', !bare && dt.headerLine, dt.surface)} style={dtFont}>
      <table className="w-full table-fixed border-separate border-spacing-0 text-[13px] leading-5 font-normal" aria-label={label} aria-busy={loading}>
        <colgroup>
          {columns.map((column) => (
            <col key={column.id} style={{ width: column.width }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.id}
                scope="col"
                className={cn(
                  'sticky top-0 z-10 h-[40px] border-b px-[12px] text-start align-middle',
                  dt.header,
                  dt.headerLine,
                  dt.surface,
                  column.align === 'end' && 'text-end',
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
                <tr key={index} className={cn('h-14 border-b', dt.line)}>
                  {columns.map((column) => (
                    <td key={column.id} className="h-[56px] px-[12px] align-middle">
                      <div className="h-3 animate-pulse rounded bg-neutral-100 motion-reduce:animate-none dark:bg-neutral-800" />
                    </td>
                  ))}
                </tr>
              ))
            : isEmpty
              ? (
                  <tr>
                    <td colSpan={columns.length} className="px-3 py-16 text-center text-[13px] leading-5 text-neutral-500">
                      {empty}
                    </td>
                  </tr>
                )
              : children}
        </tbody>
      </table>
      {footer ? <div className={cn('border-t px-3 py-2', dt.headerLine)}>{footer}</div> : null}
    </div>
  )
}

export function DataTableRow({
  selected = false,
  onOpen,
  children,
}: {
  selected?: boolean
  onOpen?: () => void
  children: ReactNode
}) {
  return (
    <tr
      tabIndex={0}
      data-state={selected ? 'selected' : undefined}
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea, label')) return
        onOpen?.()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.target === event.currentTarget) onOpen?.()
      }}
      className={cn(
        'group h-[56px] cursor-pointer outline-none [&>td]:border-b [&>td]:border-neutral-100 focus-visible:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-neutral-300 focus-visible:ring-inset dark:[&>td]:border-neutral-800 dark:focus-visible:bg-neutral-900 dark:focus-visible:ring-neutral-700',
        dt.hover,
        selected && dt.selected,
      )}
    >
      {children}
    </tr>
  )
}

export function DataTableCell({
  align,
  className,
  children,
}: {
  align?: 'end'
  className?: string
  children: ReactNode
}) {
  return (
    <td className={cn('h-[56px] overflow-hidden px-[12px] align-middle', align === 'end' && 'text-end', className)}>
      {children}
    </td>
  )
}
