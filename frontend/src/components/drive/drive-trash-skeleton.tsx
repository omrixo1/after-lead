import { Skeleton } from '@/components/ui/Skeleton'
import {
  workspaceHubTrashListClass,
  workspaceHubTrashSkeletonClass,
  type WorkspaceHubViewMode,
} from '@/lib/workspace-hub-view'
import { cn } from '@/lib/utils'

function TrashRowSkeleton({ view }: { view: WorkspaceHubViewMode }) {
  if (view === 'grid') {
    return (
      <li className="min-w-0 list-none" aria-hidden>
        <Skeleton className={workspaceHubTrashSkeletonClass(view)} />
      </li>
    )
  }

  return (
    <li
      className={cn(
        'flex min-w-0 list-none items-center gap-3 rounded-xl border border-[#E8EAED]/90 bg-white px-3 py-2.5',
        'dark:border-border dark:bg-card',
        view === 'compact' && 'px-2.5 py-1.5',
      )}
      aria-hidden
    >
      <Skeleton className={cn('shrink-0 rounded-lg', view === 'compact' ? 'size-8' : 'size-10')} />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-3.5 w-[min(220px,55%)] max-w-full rounded-md" />
        <Skeleton className="h-3 w-36 max-w-[70%] rounded-md" />
      </div>
      <div className="flex shrink-0 gap-1">
        <Skeleton className="size-8 rounded-md" />
        <Skeleton className="size-8 rounded-md" />
      </div>
    </li>
  )
}

type DriveTrashSkeletonProps = {
  rows?: number
  className?: string
  view?: WorkspaceHubViewMode
}

export function DriveTrashSkeleton({
  rows = 5,
  className,
  view = 'list',
}: DriveTrashSkeletonProps) {
  return (
    <ul
      className={cn(workspaceHubTrashListClass(view), className ?? 'mt-6')}
      aria-busy="true"
      aria-label="Chargement de la corbeille"
    >
      {Array.from({ length: rows }).map((_, i) => (
        <TrashRowSkeleton key={i} view={view} />
      ))}
    </ul>
  )
}

/** Skeleton page corbeille (en-tête + bandeau + lignes). */
export function DriveTrashPageSkeleton({ view = 'list' }: { view?: WorkspaceHubViewMode }) {
  return (
    <div className="mt-6 space-y-4" aria-busy="true" aria-label="Chargement de la corbeille">
      <Skeleton className="h-12 w-full max-w-xl rounded-xl" />
      <DriveTrashSkeleton rows={4} view={view} className="mt-0" />
    </div>
  )
}
