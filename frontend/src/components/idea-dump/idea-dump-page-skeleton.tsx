import { IDEA_FOLDER_CARD_CLASS } from '@/components/idea-dump/idea-dump-folder-card'
import { IDEA_NOTE_CARD_CLASS } from '@/components/idea-dump/idea-dump-note-card'
import { Skeleton } from '@/components/ui/Skeleton'
import { cn } from '@/lib/utils'

function FolderCardSkeleton() {
  return (
    <div
      className={cn(
        IDEA_FOLDER_CARD_CLASS,
        'flex flex-col rounded-xl border border-[#ECEEF2]/90 bg-white p-3 dark:border-border/80 dark:bg-card',
      )}
      aria-hidden
    >
      <div className="flex items-start justify-between">
        <Skeleton className="size-7 rounded-lg" />
        <Skeleton className="size-6 rounded-md" />
      </div>
      <div className="mt-auto space-y-1.5">
        <Skeleton className="h-3.5 w-[85%]" />
        <Skeleton className="h-2.5 w-12" />
      </div>
    </div>
  )
}

function NoteCardSkeleton() {
  return (
    <div
      className={cn(
        IDEA_NOTE_CARD_CLASS,
        'flex flex-col rounded-xl border border-[#ECEEF2]/90 bg-white p-3 dark:border-border/80 dark:bg-card',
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

export function IdeaDumpPageSkeleton() {
  return (
    <div
      className="mx-auto w-full min-w-0 space-y-10 pb-10"
      aria-busy="true"
      aria-label="Chargement Notes & Docs"
    >
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-10 w-36 rounded-xl" />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Skeleton className="h-8 w-52 rounded-lg" />
          <Skeleton className="h-8 w-36 rounded-lg" />
        </div>
        <div className="mt-4">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8">
            {Array.from({ length: 8 }).map((_, i) => (
              <li key={i} className="min-w-0">
                <FolderCardSkeleton />
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-10 w-32 rounded-xl" />
        </div>
        <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 7 }).map((_, i) => (
            <li key={i}>
              <NoteCardSkeleton />
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
