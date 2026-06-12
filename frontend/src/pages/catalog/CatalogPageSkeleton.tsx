import { Skeleton } from '@/components/ui/Skeleton'
import { SkeletonTable } from '@/components/ui/Skeleton'

export function CatalogToolbarSkeleton() {
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center" aria-hidden>
      <Skeleton className="h-9 w-36 shrink-0" />
      <Skeleton className="h-9 min-w-0 flex-1" />
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-9 w-32" />
      <Skeleton className="h-9 w-28" />
    </div>
  )
}

export function CatalogProductsTableSkeleton() {
  return (
    <SkeletonTable
      rows={8}
      columnWidths={['3rem', 'minmax(10rem,2fr)', '6rem', '6rem', '7rem', '5rem', '6rem', '2.5rem']}
      cellKinds={['icon', 'long', 'money', 'badge', 'medium', 'badge', 'date', 'icon']}
      doubleLineColumns={[1]}
      minWidth={900}
    />
  )
}

export function CatalogCategoriesSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-lg border bg-background p-4">
          <div className="flex items-start gap-3">
            <Skeleton className="size-4 shrink-0 rounded" />
            <Skeleton className="size-8 shrink-0 rounded-md" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-48" />
            </div>
            <Skeleton className="h-8 w-28" />
          </div>
        </div>
      ))}
    </div>
  )
}
