import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table'
import { useMemo } from 'react'

import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { OrderRow } from '@/lib/placeholder-data'

const euro = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
})

function statusVariant(
  status: OrderRow['status'],
): 'default' | 'secondary' | 'destructive' | 'outline' {
  switch (status) {
    case 'Paid':
      return 'default'
    case 'Shipped':
      return 'secondary'
    case 'Pending':
      return 'outline'
    case 'Cancelled':
      return 'destructive'
    default:
      return 'outline'
  }
}

type RecentOrdersTableProps = {
  data: OrderRow[]
  /** Style capture Academy : 3 colonnes Card / Date / Spend */
  variant?: 'default' | 'minimal'
}

export function RecentOrdersTable({
  data,
  variant = 'default',
}: RecentOrdersTableProps) {
  const columns = useMemo<ColumnDef<OrderRow>[]>(() => {
    if (variant === 'minimal') {
      return [
        {
          accessorKey: 'id',
          header: 'Card',
          cell: ({ row }) => {
            const id = String(row.original.id)
            const tail = id.slice(-4)
            const hue =
              row.original.status === 'Cancelled'
                ? 'bg-red-500'
                : row.original.status === 'Paid'
                  ? 'bg-teal-500'
                  : 'bg-slate-700'
            return (
              <div className="flex items-center gap-2">
                <span
                  className={`size-2 shrink-0 rounded-full ${hue}`}
                  aria-hidden
                />
                <span className="font-medium tabular-nums text-slate-900 dark:text-foreground">
                  •••• {tail}
                </span>
              </div>
            )
          },
        },
        {
          accessorKey: 'placedAt',
          header: 'Date',
          cell: ({ getValue }) => (
            <span className="tabular-nums text-slate-500 dark:text-muted-foreground">
              {String(getValue())}
            </span>
          ),
        },
        {
          accessorKey: 'amount',
          header: () => <div className="text-right">Spend</div>,
          cell: ({ getValue }) => (
            <div className="text-right text-sm font-semibold tabular-nums text-slate-900 dark:text-foreground">
              {euro.format(Number(getValue()))}
            </div>
          ),
        },
      ]
    }

    return [
      {
        accessorKey: 'id',
        header: 'Order',
        cell: ({ getValue }) => (
          <span className="font-medium tabular-nums">{String(getValue())}</span>
        ),
      },
      {
        accessorKey: 'client',
        header: 'Client',
      },
      {
        accessorKey: 'amount',
        header: () => <div className="text-right">Amount</div>,
        cell: ({ getValue }) => (
          <div className="text-right tabular-nums">
            {euro.format(Number(getValue()))}
          </div>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ getValue }) => {
          const status = getValue() as OrderRow['status']
          return (
            <Badge variant={statusVariant(status)} className="capitalize">
              {status}
            </Badge>
          )
        },
      },
      {
        accessorKey: 'placedAt',
        header: 'Date',
        cell: ({ getValue }) => (
          <span className="text-muted-foreground tabular-nums">
            {String(getValue())}
          </span>
        ),
      },
    ]
  }, [variant])

  // TanStack Table — see https://github.com/TanStack/table/discussions
  // eslint-disable-next-line react-hooks/incompatible-library -- stable table instance for static demo data
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
  })

  const minimal = variant === 'minimal'

  return (
    <div className={minimal ? '' : 'rounded-md border'}>
      <Table>
        <TableHeader className={minimal ? '[&_tr]:border-slate-200/90 dark:[&_tr]:border-border' : undefined}>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow
              key={headerGroup.id}
              className={
                minimal
                  ? 'border-slate-200/90 hover:bg-transparent dark:border-border'
                  : undefined
              }
            >
              {headerGroup.headers.map((header) => (
                <TableHead
                  key={header.id}
                  className={
                    minimal
                      ? 'h-10 bg-transparent pb-2 pt-0 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-muted-foreground'
                      : undefined
                  }
                >
                  {header.isPlaceholder
                    ? null
                    : flexRender(
                        header.column.columnDef.header,
                        header.getContext(),
                      )}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.length ? (
            table.getRowModel().rows.map((row) => (
              <TableRow
                key={row.id}
                className={
                  minimal
                    ? 'border-0 border-b border-slate-100 last:border-b-0 hover:bg-slate-50/80 dark:border-border dark:hover:bg-muted/40'
                    : undefined
                }
              >
                {row.getVisibleCells().map((cell) => (
                  <TableCell
                    key={cell.id}
                    className={minimal ? 'py-1.5 text-sm' : undefined}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow className={minimal ? 'border-0' : undefined}>
              <TableCell colSpan={columns.length} className="h-24 text-center">
                No orders.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  )
}
