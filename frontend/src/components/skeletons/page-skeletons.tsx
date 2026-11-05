import {
  Skeleton,
  SkeletonAvatar,
  SkeletonForm,
  SkeletonKpi,
  SkeletonTable,
  SkeletonTabs,
  SkeletonText,
  type SkeletonCellKind,
} from '@afterlead/ui'

/**
 * Skeletons de pages (marchand) : chaque skeleton miroite la mise en page
 * réelle de sa route (même grille, mêmes positions) pour un décalage nul
 * à l’arrivée des données.
 */

export function PageHeaderSkeleton({ actions = 2 }: { actions?: number }) {
  return (
    <div aria-hidden className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-2">
        <Skeleton className="h-6 w-44 rounded-md" />
        <Skeleton variant="line" className="w-72 max-w-full" />
      </div>
      <div className="flex gap-2">
        {Array.from({ length: actions }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-24 rounded-lg" />
        ))}
      </div>
    </div>
  )
}

/** Accueil : filtres + attention + KPI 5 + secondaire + funnel + 2 graphiques. */
export function HomePageSkeleton() {
  return (
    <div aria-busy="true" className="space-y-4">
      <div className="flex flex-nowrap items-center gap-2 overflow-hidden">
        <Skeleton className="h-8 w-72 shrink-0 rounded-lg" />
        <Skeleton className="h-8 w-28 shrink-0 rounded-lg" />
        <Skeleton className="h-8 w-24 shrink-0 rounded-lg" />
        <Skeleton className="size-8 shrink-0 rounded-lg" />
        <Skeleton className="ms-auto h-3 w-28 shrink-0" />
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <SkeletonKpi key={i} className="h-28" />
        ))}
      </div>
      <Skeleton className="h-10 w-full rounded-xl" />
      <Skeleton className="h-28 w-full rounded-xl" />
      <div className="grid gap-3 lg:grid-cols-2">
        <Skeleton className="h-65 rounded-xl" />
        <Skeleton className="h-65 rounded-xl" />
      </div>
    </div>
  )
}

/** Pages listes : en-tête, onglets, barre d’outils, tableau aux vraies colonnes. */
export function TablePageSkeleton({
  columnWidths,
  cellKinds,
  doubleLineColumns,
  rows = 8,
  tabs = 3,
}: {
  columnWidths?: string[]
  cellKinds?: SkeletonCellKind[]
  doubleLineColumns?: number[]
  rows?: number
  tabs?: number
}) {
  return (
    <div aria-busy="true">
      <PageHeaderSkeleton />
      <SkeletonTabs count={tabs} className="mb-4" />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Skeleton className="h-9 w-64 max-w-full rounded-lg" />
        <Skeleton className="h-9 w-36 rounded-lg" />
        <Skeleton className="ms-auto h-9 w-28 rounded-lg" />
      </div>
      <SkeletonTable
        rows={rows}
        columnWidths={columnWidths}
        cellKinds={cellKinds}
        doubleLineColumns={doubleLineColumns}
      />
    </div>
  )
}

/** Pages cartes (catalogue, intégrations) : en-tête + grille de cartes. */
export function CardsPageSkeleton({ cards = 6 }: { cards?: number }) {
  return (
    <div aria-busy="true">
      <PageHeaderSkeleton />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: cards }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-700 dark:bg-neutral-900"
          >
            <div className="flex items-center gap-3">
              <SkeletonAvatar size={36} />
              <Skeleton variant="line" className="w-28" />
            </div>
            <SkeletonText className="mt-3" lines={2} />
          </div>
        ))}
      </div>
    </div>
  )
}

/** Drawer / dialogue qui charge ses données : en-tête + formulaire. */
export function DrawerSkeleton() {
  return (
    <div aria-busy="true" className="space-y-5 p-5">
      <div className="flex items-center gap-3">
        <SkeletonAvatar size={44} />
        <div className="flex-1 space-y-2">
          <Skeleton variant="line" className="w-40" />
          <Skeleton variant="line" className="w-56 max-w-full" />
        </div>
      </div>
      <SkeletonForm fields={4} />
      <SkeletonText lines={3} />
    </div>
  )
}

/** Détail (commande, produit) : deux colonnes contenu + panneau latéral. */
export function DetailPageSkeleton() {
  return (
    <div aria-busy="true">
      <PageHeaderSkeleton />
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(300px,1fr)]">
        <div className="space-y-3">
          <Skeleton className="h-48 rounded-xl" />
          <SkeletonTable rows={4} columns={3} />
        </div>
        <div className="space-y-3">
          <Skeleton className="h-40 rounded-xl" />
          <Skeleton className="h-40 rounded-xl" />
        </div>
      </div>
    </div>
  )
}
