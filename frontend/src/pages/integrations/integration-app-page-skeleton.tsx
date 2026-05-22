import { Skeleton, SkeletonListRow } from '@/components/ui/Skeleton'
import { cn } from '@/lib/utils'

type IntegrationAppPageSkeletonProps = {
  featureCount?: number
  showConnectForm?: boolean
  showStoresSection?: boolean
  storeRowCount?: number
}

/** Squelette aligné sur les pages Apps (Shopify, Meta, …). */
export function IntegrationAppPageSkeleton({
  featureCount = 3,
  showConnectForm = true,
  showStoresSection = false,
  storeRowCount = 2,
}: IntegrationAppPageSkeletonProps) {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Chargement">
      <ul className="grid gap-3">
        {Array.from({ length: featureCount }).map((_, i) => (
          <li
            key={i}
            className="flex gap-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]/80 px-4 py-3 dark:border-border dark:bg-muted/15"
          >
            <Skeleton className="size-9 shrink-0 rounded-md" />
            <div className="min-w-0 flex-1 space-y-2 py-0.5">
              <Skeleton className="h-3.5 w-[42%] max-w-[11rem]" />
              <Skeleton className="h-3 w-full max-w-md" />
              <Skeleton className="h-3 w-[88%] max-w-sm opacity-80" />
            </div>
          </li>
        ))}
      </ul>

      {showConnectForm ? (
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-10 w-full rounded-lg" />
          </div>
          <Skeleton className="h-10 w-full shrink-0 rounded-lg sm:w-44" />
        </div>
      ) : null}

      {showStoresSection ? (
        <div className="space-y-2 border-t border-[#E5E7EB] pt-4 dark:border-border">
          <Skeleton className="h-3 w-32" />
          <div className="space-y-2">
            {Array.from({ length: storeRowCount }).map((_, i) => (
              <SkeletonListRow
                key={i}
                className={cn(
                  'border-[#95BF47]/25 bg-[#FAFAFA]/50 dark:border-[#95BF47]/20 dark:bg-muted/10',
                )}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function IntegrationAppStatusSkeleton() {
  return <Skeleton className="h-6 w-[4.5rem] shrink-0 rounded-md" />
}
