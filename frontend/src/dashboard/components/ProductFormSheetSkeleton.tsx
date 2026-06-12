import { Skeleton } from '@/components/ui/Skeleton'
import { cn } from '@/lib/utils'

function InventoryPickerRowSkeleton() {
  return (
    <div className="flex items-start gap-2.5 rounded-md px-2.5 py-2" aria-hidden>
      <Skeleton className="mt-0.5 size-4 shrink-0 rounded-full" />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-4 w-full max-w-[14rem]" />
        <div className="flex flex-wrap items-center gap-1.5">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-5 w-24 rounded-full" />
        </div>
      </div>
    </div>
  )
}

export function InventoryPickerSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div
      className="max-h-44 space-y-1 overflow-hidden rounded-lg border bg-background p-1.5"
      aria-busy
      aria-label="Chargement inventaire"
    >
      {Array.from({ length: rows }).map((_, i) => (
        <InventoryPickerRowSkeleton key={i} />
      ))}
    </div>
  )
}

export function StockInitialSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('space-y-3', className)} aria-busy aria-label="Chargement stock initial">
      <div className="space-y-1.5">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-9 w-32" />
      </div>
      <div className="space-y-3 rounded-lg border border-dashed bg-background/60 p-3">
        <div className="flex items-center gap-2.5">
          <Skeleton className="size-4 shrink-0 rounded" />
          <Skeleton className="h-4 w-52" />
        </div>
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-9 w-full" />
        </div>
      </div>
    </div>
  )
}
