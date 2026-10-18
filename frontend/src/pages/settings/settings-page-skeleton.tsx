import { Skeleton } from '@/components/ui/Skeleton'
import { cn } from '@/lib/utils'

/** Skeleton léger pour le Suspense routeur (évite d’importer tout settings-ui). */
export function SettingsPageSkeleton({
  variant = 'inventory',
  withHeader = true,
}: {
  variant?: 'inventory' | 'form' | 'team'
  withHeader?: boolean
}) {
  return (
    <div
      className="w-full max-w-[880px] pb-8"
      aria-busy="true"
      aria-label="Chargement des réglages"
    >
      {withHeader ? (
        <div className="mb-6 space-y-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
      ) : null}

      <div className="space-y-5">
        <section
          className={cn(
            'rounded-xl border border-neutral-200 bg-white p-5 sm:p-6',
            'dark:border-neutral-700 dark:bg-neutral-900',
          )}
        >
          <div className="flex flex-col gap-5 lg:flex-row lg:gap-8">
            <div className="w-full shrink-0 space-y-2 lg:w-[280px]">
              <Skeleton className="h-5 w-36" />
              <Skeleton className="h-3.5 w-full max-w-[240px]" />
              <Skeleton className="h-3.5 w-4/5 max-w-[200px]" />
            </div>
            <div className="min-w-0 flex-1 space-y-3">
              {variant === 'inventory' ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[0, 1].map((i) => (
                      <div
                        key={i}
                        className="flex min-h-[140px] flex-col rounded-xl border border-neutral-200 p-3.5 dark:border-neutral-700"
                      >
                        <div className="flex items-start gap-2.5">
                          <Skeleton className="size-9 rounded-lg" />
                          <div className="min-w-0 flex-1 space-y-2 pe-6">
                            <Skeleton className="h-4 w-28" />
                            <Skeleton className="h-3 w-full" />
                            <Skeleton className="h-3 w-5/6" />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <Skeleton className="h-4 w-64 max-w-full" />
                </>
              ) : variant === 'team' ? (
                <div className="overflow-hidden rounded-lg border border-neutral-200 dark:border-neutral-700">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-3 border-b border-neutral-200 px-3 py-3 last:border-0 dark:border-neutral-700"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <Skeleton className="h-3.5 w-36" />
                        <Skeleton className="h-3 w-48" />
                      </div>
                      <Skeleton className="h-8 w-24 rounded-md" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-4">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="space-y-2">
                      <Skeleton className="h-3.5 w-28" />
                      <Skeleton className="h-9 w-full rounded-lg" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
