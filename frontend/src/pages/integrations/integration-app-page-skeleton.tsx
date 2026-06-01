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

/** En-tête carte Apps — aligné sur IntegrationAppCardHeader (titre + actions). */
export function IntegrationAppCardHeaderSkeleton({ withActions = false }: { withActions?: boolean }) {
  return (
    <header className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <Skeleton className="size-11 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1 space-y-2 pt-0.5">
            <Skeleton className="h-4 w-28 max-w-[40%]" />
            <Skeleton className="h-3 w-full max-w-lg" />
            <Skeleton className="hidden h-3 w-[70%] max-w-md opacity-90 sm:block" />
          </div>
        </div>
        {withActions ? (
          <div className="flex shrink-0 items-center gap-2 self-start">
            <Skeleton className="h-9 w-[7.25rem] rounded-lg sm:h-10" />
            <Skeleton className="size-9 rounded-lg sm:size-10" />
          </div>
        ) : (
          <IntegrationAppStatusSkeleton />
        )}
      </div>
    </header>
  )
}

function MetaInfoCardSkeleton() {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/60 px-4 py-3 dark:border-border dark:bg-muted/15">
      <Skeleton className="h-2.5 w-24" />
      <Skeleton className="mt-2.5 h-4 w-[55%]" />
    </div>
  )
}

/** Corps page Meta connectée — sélecteur compte + cartes + pied. */
export function MetaIntegrationsConnectedSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('space-y-5 px-5 py-5', className)} aria-busy="true" aria-label="Chargement Meta Ads">
      <div className="space-y-2.5 rounded-xl border border-[#0081FB]/20 bg-gradient-to-br from-[#0081FB]/[0.04] to-white p-4 dark:border-[#60A5FA]/25 dark:from-[#0081FB]/10 dark:to-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-52 max-w-full" />
            <Skeleton className="h-3 w-full max-w-xl" />
          </div>
          <Skeleton className="h-6 w-14 shrink-0 rounded-md" />
        </div>
        <div className="flex items-center gap-3 rounded-xl border-2 border-[#0081FB]/15 bg-white px-4 py-3 dark:border-[#60A5FA]/20 dark:bg-card">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-3 w-36" />
          </div>
          <Skeleton className="size-9 shrink-0 rounded-lg" />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <MetaInfoCardSkeleton />
        <MetaInfoCardSkeleton />
        <MetaInfoCardSkeleton />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E7EB] pt-4 dark:border-border">
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-3 w-full max-w-2xl" />
          <Skeleton className="h-3 w-4/5 max-w-xl opacity-80" />
        </div>
        <Skeleton className="h-10 w-28 shrink-0 rounded-lg" />
      </div>
    </div>
  )
}

/** Chargement initial page Meta Ads (remplace le logo plein écran). */
export function MetaIntegrationsPageLoadingSkeleton() {
  return (
    <>
      <IntegrationAppCardHeaderSkeleton withActions />
      <MetaIntegrationsConnectedSkeleton />
    </>
  )
}

/** Corps page Shopify — fonctionnalités, domaine, boutiques liées. */
export function ShopifyIntegrationsBodySkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('space-y-5 px-5 py-5', className)} aria-busy="true" aria-label="Chargement Shopify">
      <IntegrationAppPageSkeleton featureCount={3} showConnectForm showStoresSection storeRowCount={2} />
    </div>
  )
}

/** Chargement initial page Shopify (aligné Meta Apps). */
export function ShopifyIntegrationsPageLoadingSkeleton() {
  return (
    <>
      <IntegrationAppCardHeaderSkeleton />
      <ShopifyIntegrationsBodySkeleton />
    </>
  )
}
