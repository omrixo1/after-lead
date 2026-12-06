import { Skeleton } from '@/components/ui/Skeleton'
import { TableCell, TableRow } from '@/components/ui/table'

function SessionRowSkeleton({ withBadge, withAction }: { withBadge?: boolean; withAction?: boolean }) {
  return (
    <li className="flex items-center gap-4 px-4 py-3">
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex items-center gap-2">
          <Skeleton className="h-4 w-28" />
          {withBadge ? <Skeleton className="h-5 w-24 rounded-full" /> : null}
        </div>
        <Skeleton className="h-3 w-44 max-w-full" />
      </div>
      {withAction ? <Skeleton className="ms-auto h-7 w-[4.5rem] rounded-lg" /> : null}
    </li>
  )
}

export function SessionListSkeleton() {
  return (
    <ul className="mt-6 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-sm" aria-hidden>
      <SessionRowSkeleton withBadge />
      <SessionRowSkeleton withAction />
      <SessionRowSkeleton withAction />
      <SessionRowSkeleton withAction />
      <SessionRowSkeleton withAction />
    </ul>
  )
}

export function AdminTableSkeleton({ withActions }: { withActions: boolean }) {
  return (
    <>
      {Array.from({ length: 6 }).map((_, row) => (
        <TableRow key={row}>
          <TableCell>
            <Skeleton className="h-4 w-28" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-40 max-w-full" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-5 w-16 rounded-full" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-5 w-14 rounded-full" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-36 max-w-full" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-28" />
          </TableCell>
          {withActions ? (
            <TableCell>
              <div className="flex gap-2">
                <Skeleton className="h-7 w-16 rounded-lg" />
                <Skeleton className="h-7 w-20 rounded-lg" />
              </div>
            </TableCell>
          ) : null}
        </TableRow>
      ))}
    </>
  )
}

export function InvitationTableSkeleton({ withActions }: { withActions: boolean }) {
  return (
    <>
      {Array.from({ length: 4 }).map((_, row) => (
        <TableRow key={row}>
          <TableCell>
            <Skeleton className="h-4 w-28" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-40 max-w-full" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-32" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-5 w-16 rounded-full" />
          </TableCell>
          {withActions ? (
            <TableCell>
              <Skeleton className="ms-auto h-7 w-20 rounded-lg" />
            </TableCell>
          ) : null}
        </TableRow>
      ))}
    </>
  )
}

export function AuditTableSkeleton() {
  return (
    <>
      {Array.from({ length: 8 }).map((_, row) => (
        <TableRow key={row}>
          <TableCell>
            <Skeleton className="h-4 w-32" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-36 max-w-full" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-28" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-40 max-w-full" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-24" />
          </TableCell>
        </TableRow>
      ))}
    </>
  )
}
