import { Skeleton, SkeletonForm, SkeletonTable } from '@afterlead/ui'

import { cn } from '@/lib/utils'

/**
 * Skeleton des pages Réglages, bâti sur les primitives @afterlead/ui :
 * section « libellé à gauche (280 px) + champs à droite », comme la vraie
 * mise en page `SettingsSection` — aucun décalage à l’arrivée des données.
 */
export function SettingsPageSkeleton({
  variant = 'inventory',
  withHeader = true,
  sections = 1,
}: {
  variant?: 'inventory' | 'form' | 'team'
  withHeader?: boolean
  sections?: number
}) {
  return (
    <div className="w-full pb-8" aria-busy="true" aria-label="Chargement des réglages">
      {withHeader ? (
        <div className="mb-6 space-y-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton variant="line" className="w-72 max-w-full" />
        </div>
      ) : null}

      <div className="space-y-5">
        {Array.from({ length: sections }).map((_, s) => (
          <section
            key={s}
            className={cn(
              'rounded-xl border border-neutral-200 bg-white p-5 sm:p-6',
              'dark:border-neutral-700 dark:bg-neutral-900',
            )}
          >
            <div className="flex flex-col gap-5 lg:flex-row lg:gap-8">
              <div className="w-full shrink-0 space-y-2 lg:w-[280px]">
                <Skeleton className="h-5 w-36" />
                <Skeleton variant="line" className="w-full max-w-[240px]" />
                <Skeleton variant="line" className="w-4/5 max-w-[200px]" />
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
                              <Skeleton variant="line" className="w-full" />
                              <Skeleton variant="line" className="w-5/6" />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    <Skeleton variant="line" className="w-64 max-w-full" />
                  </>
                ) : variant === 'team' ? (
                  <SkeletonTable rows={5} columns={2} columnWidths={['1fr', '120px']} />
                ) : (
                  <SkeletonForm fields={4} />
                )}
              </div>
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
