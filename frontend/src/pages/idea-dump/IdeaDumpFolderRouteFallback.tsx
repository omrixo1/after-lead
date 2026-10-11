import { useLocation, useParams } from 'react-router-dom'

import { Skeleton } from '@/components/ui/Skeleton'
import { cn } from '@/lib/utils'

import { readIdeaDumpFolderFromLocationState } from './idea-dump-navigation'

function RouteFallbackNoteCardSkeleton() {
  return (
    <div
      className={cn(
        'flex min-h-[9.5rem] flex-col rounded-xl border border-[#ECEEF2]/90 bg-white p-3',
        'dark:border-border/80 dark:bg-card',
      )}
      aria-hidden
    >
      <div className="flex items-start justify-between">
        <Skeleton className="h-2.5 w-16" />
        <Skeleton className="size-6 rounded-md" />
      </div>
      <Skeleton className="mt-2 h-3.5 w-[90%]" />
      <Skeleton className="mt-1 h-3.5 w-[70%]" />
      <div className="mt-2 flex-1 space-y-1">
        <Skeleton className="h-2 w-full" />
        <Skeleton className="h-2 w-full" />
        <Skeleton className="h-2 w-4/5" />
      </div>
      <Skeleton className="mt-auto h-2 w-20 pt-1.5" />
    </div>
  )
}

/** Fallback Suspense : affiche le nom du dossier si passé via `Link state`. */
export function IdeaDumpFolderRouteFallback() {
  const location = useLocation()
  const { folderId } = useParams<{ folderId: string }>()
  const folder = readIdeaDumpFolderFromLocationState(location.state, folderId)
  const folderName = folder?.name

  return (
    <section
      aria-busy="true"
      aria-label={folderName ? `Chargement du dossier ${folderName}` : 'Chargement du dossier'}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <Skeleton className="mt-0.5 size-8 shrink-0 rounded-md" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5">
              <Skeleton className="size-9 shrink-0 rounded-lg" />
              {folderName ? (
                <h2 className="truncate text-lg font-bold text-[#121212] dark:text-foreground">
                  {folderName}
                </h2>
              ) : (
                <Skeleton className="h-6 w-48 max-w-full rounded-md" />
              )}
            </div>
            <Skeleton className="mt-2 ml-[46px] h-4 w-24 rounded-md" />
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Skeleton className="h-10 w-32 rounded-xl" />
          <Skeleton className="h-8 w-28 rounded-lg" />
          <Skeleton className="size-8 shrink-0 rounded-md" />
        </div>
      </div>

      <div className="mt-4">
        <Skeleton className="h-8 w-52 rounded-lg" />
      </div>

      <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {Array.from({ length: 6 }).map((_, i) => (
          <li key={i}>
            <RouteFallbackNoteCardSkeleton />
          </li>
        ))}
      </ul>
    </section>
  )
}
