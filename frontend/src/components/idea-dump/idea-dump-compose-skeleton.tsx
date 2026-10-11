import {
  IDEA_DUMP_COMPOSE_EDITOR_SCROLL_CLASS,
  IDEA_DUMP_COMPOSE_ROOT_CLASS,
  IDEA_DUMP_COMPOSE_TOOLBAR_CLASS,
} from '@/components/idea-dump/idea-dump-compose-layout'
import { Skeleton } from '@/components/ui/Skeleton'
import { cn } from '@/lib/utils'

type IdeaDumpComposeSkeletonProps = {
  className?: string
}

/** Structure alignée sur IdeaDumpComposeView (topbar + toolbar + zone éditeur). */
export function IdeaDumpComposeSkeleton({ className }: IdeaDumpComposeSkeletonProps) {
  return (
    <div
      className={cn(IDEA_DUMP_COMPOSE_ROOT_CLASS, className)}
      aria-busy="true"
      aria-label="Chargement de l’éditeur"
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-[#E8EAED] bg-white px-4 py-3 dark:border-border dark:bg-card sm:px-6">
        <Skeleton className="size-8 shrink-0 rounded-md" />
        <Skeleton className="h-8 min-w-0 flex-1 max-w-md rounded-md" />
        <div className="flex shrink-0 items-center gap-3 sm:gap-4">
          <Skeleton className="hidden h-9 w-[140px] rounded-md sm:block" />
          <Skeleton className="h-9 w-24 rounded-md" />
          <div className="flex items-center gap-2 sm:border-l sm:pl-4 border-[#E8EAED] dark:border-border">
            <Skeleton className="size-8 rounded-md" />
            <Skeleton className="size-8 rounded-md" />
          </div>
        </div>
      </header>

      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className={cn(IDEA_DUMP_COMPOSE_TOOLBAR_CLASS)}>
          <div className="z-10 flex shrink-0 flex-wrap items-center gap-2 px-3 py-2.5 sm:px-6">
            {['w-24', 'w-16', 'w-20', 'w-14', 'w-12', 'w-16', 'w-14'].map((w, i) => (
              <Skeleton key={i} className={cn('h-8 rounded-lg', w)} />
            ))}
          </div>
        </div>

        <div
          className={cn(
            IDEA_DUMP_COMPOSE_EDITOR_SCROLL_CLASS,
            'idea-dump-compose-skeleton-scroll relative px-4 py-6 sm:px-8',
          )}
        >
          <Skeleton className="absolute inset-x-0 top-0 h-0.5 opacity-70" />
          <div className="mx-auto w-full max-w-3xl space-y-4 pt-2">
            <Skeleton className="h-7 w-[72%] rounded-md" />
            <Skeleton className="h-4 w-full rounded-md" />
            <Skeleton className="h-4 w-[94%] rounded-md" />
            <Skeleton className="h-4 w-[88%] rounded-md" />
            <Skeleton className="mt-6 h-4 w-[65%] rounded-md" />
            <Skeleton className="h-4 w-full rounded-md" />
            <Skeleton className="h-4 w-[80%] rounded-md" />
          </div>
        </div>
      </div>
    </div>
  )
}
