import { Skeleton, SkeletonForm, SkeletonTable, skeletonRootClass } from '@afterlead/ui'
import { useI18n } from '@/lib/i18n'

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
  variant?: 'inventory' | 'form' | 'team' | 'stages'
  withHeader?: boolean
  sections?: number
}) {
  const { t } = useI18n()
  return (
    <div className={`${skeletonRootClass} w-full pb-8`} aria-busy="true" aria-label={t('common.loading')}>
      {withHeader ? (
        <div className="mb-6 space-y-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton variant="line" className="w-72 max-w-full" />
        </div>
      ) : null}

      {variant === 'stages' ? (
        // Order workflow: toolbar, flow banner, then stages grouped by phase (header row + stage rows).
        <div aria-hidden>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="h-9 w-full max-w-sm rounded-lg border border-input" />
            <div className="h-9 w-32 rounded-lg border border-input" />
          </div>
          <Skeleton className="mb-3 h-5 w-80 max-w-full" />
          <div className="overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card">
            {[3, 3, 2, 3, 3].map((rows, g) => (
              <div key={g}>
                <div className="border-b border-surface-border bg-[var(--dt-header-bg,#f7f7f7)] px-3 py-2">
                  <Skeleton className="h-3 w-24" />
                </div>
                {Array.from({ length: rows }).map((_, r) => (
                  <div key={r} className="flex items-center gap-3 border-b border-neutral-100 px-3 py-2.5 dark:border-neutral-800">
                    <Skeleton className="size-4 rounded" />
                    <Skeleton className="size-3.5 rounded" />
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="ms-auto h-4 w-24" />
                    <Skeleton className="h-5 w-9 rounded-full" />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {variant !== 'stages' ? (
      <div className="space-y-5">
        {Array.from({ length: sections }).map((_, s) => (
          <section
            key={s}
            className="rounded-xl border border-surface-border bg-surface-2 p-5 shadow-card sm:p-6"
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
      ) : null}
    </div>
  )
}
