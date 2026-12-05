import { Skeleton } from '@/components/ui/Skeleton'
import { TableCell, TableRow } from '@/components/ui/table'
import { ShellFrame, readDeviceSidebarCollapsed } from '@/components/layout/shell-frame'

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

/** Fallback Suspense dans AppShell (sidebar déjà montée) — pas de 2ᵉ shell. */
export function OutletSkeleton() {
  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-4 md:p-5" aria-hidden>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-surface-border bg-surface-2 shadow-card px-4 py-3">
        <div className="space-y-2">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-4 w-36" />
        </div>
        <div className="ms-auto flex gap-2">
          <Skeleton className="h-9 w-24 rounded-lg" />
          <Skeleton className="h-9 w-24 rounded-lg" />
        </div>
      </div>
      <Skeleton className="h-10 w-full rounded-xl" />
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(300px,1fr)]">
        <Skeleton className="min-h-[280px] rounded-xl" />
        <Skeleton className="min-h-[280px] rounded-xl" />
      </div>
    </div>
  )
}

export function ShellSkeleton() {
  const collapsed = readDeviceSidebarCollapsed()
  return (
    <ShellFrame
      collapsed={collapsed}
      sidebar={
        collapsed ? (
          <div className="flex h-full flex-col items-center gap-[8px]" aria-hidden>
            <Skeleton className="mb-[8px] mt-[4px] size-6 rounded-[6px] bg-white/15" />
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="size-[40px] rounded-[10px] bg-white/10" />
            ))}
            <div className="mt-auto flex flex-col items-center gap-[8px]">
              <Skeleton className="size-[40px] rounded-[10px] bg-white/10" />
              <Skeleton className="size-[40px] rounded-[10px] bg-white/15" />
            </div>
          </div>
        ) : (
        <div className="flex h-full flex-col" aria-hidden>
          <div className="mb-[8px] flex h-[28px] items-center px-[4px]">
            <Skeleton className="h-[18px] w-28 rounded-[4px] bg-white/15" />
          </div>
          <div className="mb-[8px] h-[32px] rounded-[8px] bg-white/10" />
          <div className="flex flex-col gap-[2px]">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-[32px] w-full rounded-[8px] bg-white/10" />
            ))}
          </div>
          <div className="mt-auto flex flex-col gap-[2px]">
            <Skeleton className="h-[32px] w-full rounded-[8px] bg-white/10" />
            <div className="flex h-[32px] items-center gap-[8px] px-[8px]">
              <Skeleton className="size-5 rounded-[4px] bg-white/15" />
              <Skeleton className="h-[13px] w-24 bg-white/15" />
            </div>
          </div>
        </div>
        )
      }
    >
      <div className="flex h-12 items-center justify-between gap-3 border-b border-[#e3e3e3] ps-4 pe-8 dark:border-white/10" aria-hidden>
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-[32px] min-w-0 flex-1 max-w-[420px] rounded-[8px]" />
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-14 rounded-md" />
          <Skeleton className="size-8 rounded-md" />
        </div>
      </div>
      <OutletSkeleton />
    </ShellFrame>
  )
}
