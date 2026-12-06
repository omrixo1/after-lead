import type { ReactNode } from 'react'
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

export function withPagePad(node: ReactNode) {
  return <div className="p-4 md:p-5">{node}</div>
}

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

/** Accueil : filtre chips + cartes attention + 2 graphiques (même grille que HomePage). */
export function HomePageSkeleton() {
  return (
    <div aria-busy="true" className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-7 w-[76px] rounded-lg" />
        <Skeleton className="h-7 w-14 rounded-lg" />
        <Skeleton className="h-7 w-16 rounded-lg" />
        <Skeleton className="h-7 w-[70px] rounded-lg" />
        <Skeleton className="h-7 w-[90px] rounded-lg" />
      </div>
      <Skeleton className="h-3 w-[90px]" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="space-y-2.5 rounded-xl border border-surface-border bg-surface-2 p-3.5 shadow-card"
          >
            <Skeleton className="h-2.5 w-[70px]" />
            <Skeleton className="h-6 w-10 rounded-md" />
            <Skeleton className="h-2 w-[100px]" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <div
            key={i}
            className="space-y-3 rounded-xl border border-surface-border bg-surface-2 p-3.5 shadow-card"
          >
            <Skeleton className="h-3 w-36" />
            <div className="flex h-40 items-end gap-2">
              {[20, 35, 28, 55, 42, 70, 60, 85].map((h, j) => (
                <Skeleton key={j} className="min-w-0 flex-1 rounded-t" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Pages listes : en-tête, onglets optionnels, barre d’outils, tableau. */
export function TablePageSkeleton({
  columnWidths,
  cellKinds,
  doubleLineColumns,
  rows = 8,
  tabs = false,
  kpis,
  toolbar = true,
  actions = 2,
}: {
  columnWidths?: string[]
  cellKinds?: SkeletonCellKind[]
  doubleLineColumns?: number[]
  rows?: number
  tabs?: number | false
  kpis?: number
  toolbar?: boolean
  actions?: number
}) {
  return (
    <div aria-busy="true">
      <PageHeaderSkeleton actions={actions} />
      {typeof tabs === 'number' && tabs > 0 ? (
        <SkeletonTabs count={tabs} className="mb-4" />
      ) : null}
      {kpis && kpis > 0 ? (
        <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {Array.from({ length: kpis }).map((_, i) => (
            <SkeletonKpi key={i} />
          ))}
        </div>
      ) : null}
      {toolbar ? (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Skeleton className="h-9 w-64 max-w-full rounded-lg" />
          <Skeleton className="h-9 w-36 rounded-lg" />
          <Skeleton className="ms-auto h-9 w-28 rounded-lg" />
        </div>
      ) : null}
      <SkeletonTable
        rows={rows}
        columnWidths={columnWidths}
        cellKinds={cellKinds}
        doubleLineColumns={doubleLineColumns}
      />
    </div>
  )
}

/**
 * Commandes (Polaris mockup): KPI strip + one card with 44px toolbar and 40px single-line rows.
 */
export function OrdersPageSkeleton() {
  const grid =
    'grid grid-cols-[2.25rem_5.5rem_7.5rem_minmax(0,14fr)_6.5rem_6rem_minmax(0,10fr)_6.5rem_8.5rem_minmax(0,12fr)_2.25rem] items-center'
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <div className="flex items-stretch gap-2 overflow-hidden rounded-xl bg-card p-2 shadow-card">
        <Skeleton className="h-14 w-28 shrink-0 rounded-lg" />
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex min-w-36 flex-1 items-end justify-between gap-3 px-4 py-2">
            <div className="space-y-2">
              <Skeleton variant="line" className="h-3 w-16" />
              <Skeleton variant="line" className="h-3.5 w-12" />
            </div>
            <Skeleton className="mb-0.5 h-6 w-18 shrink-0 rounded-sm" />
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl bg-card shadow-card">
        <div className="flex h-11 items-center gap-1 overflow-hidden border-b border-surface-border-subtle px-2">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="flex h-7 shrink-0 items-center gap-1.5 px-2.5">
              <Skeleton variant="line" className="w-14" />
              <Skeleton className="h-3 w-5 rounded-sm" />
            </div>
          ))}
          <Skeleton className="ms-auto h-7 w-[16.25rem] max-w-[40%] shrink-0 rounded-lg" />
          <Skeleton className="h-7 w-20 shrink-0 rounded-lg" />
          <Skeleton className="size-7 shrink-0 rounded-lg" />
          <Skeleton className="size-7 shrink-0 rounded-lg" />
        </div>
        <div className="overflow-hidden">
          <div className={`${grid} h-8 bg-[var(--dt-header-bg,#f7f7f7)]`}>
            {Array.from({ length: 11 }).map((_, i) => (
              <div key={i} className="px-3">
                {i > 0 && i < 10 ? <Skeleton variant="line" className="h-2.5 w-10" /> : null}
              </div>
            ))}
          </div>
          {Array.from({ length: 10 }).map((_, row) => (
            <div key={row} className={`${grid} h-10 border-b border-surface-border-subtle`}>
              <div className="flex justify-center">
                <Skeleton className="size-3.5 rounded-sm" />
              </div>
              <div className="px-3">
                <Skeleton variant="line" className="h-3" style={{ width: `${55 + (row % 3) * 10}%` }} />
              </div>
              <div className="px-3">
                <Skeleton variant="line" className="h-3 w-4/5" />
              </div>
              <div className="px-3">
                <Skeleton variant="line" className="h-3" style={{ width: `${40 + (row % 4) * 10}%` }} />
              </div>
              <div className="px-3">
                <Skeleton variant="line" className="h-3 w-4/5" />
              </div>
              <div className="px-3">
                <Skeleton variant="line" className="h-3 w-3/5" />
              </div>
              <div className="px-3">
                <Skeleton variant="line" className="h-3 w-2/3" />
              </div>
              <div className="flex justify-end px-3">
                <Skeleton variant="line" className="h-3 w-14" />
              </div>
              <div className="px-3">
                <Skeleton className="h-5 w-20 rounded-lg" />
              </div>
              <div className="flex gap-1 px-3">
                <Skeleton className="h-5 w-16 rounded-lg" />
                {row % 2 === 0 ? <Skeleton className="h-5 w-14 rounded-lg" /> : null}
              </div>
              <div className="flex justify-end px-2">
                <Skeleton className="size-5 rounded-md" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Supervision / mes-points / lots : KPIs + tableau optionnel. */
/** « Équipe entrepôt » — header, filters row, tabs, 10 KPI cards, worker table. */
export function WmsTeamSkeleton() {
  return (
    <div aria-busy="true" className="space-y-3 p-3 sm:p-4">
      <PageHeaderSkeleton actions={2} />
      <div className="flex flex-wrap items-center gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-36 rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-8 w-52 rounded-lg" />
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 13 }).map((_, i) => (
          <SkeletonKpi key={i} />
        ))}
      </div>
      <SkeletonTable
        rows={6}
        columns={8}
        columnWidths={['1.6fr', '72px', '72px', '1fr', '1fr', '1fr', '1fr', '1fr']}
        cellKinds={['medium', 'short', 'short', 'short', 'short', 'short', 'short', 'short']}
      />
    </div>
  )
}

/** Emballage / Remises: date bar + one list (matches WmsHandoutsPage). */
export function WmsHandoutsSkeleton({ embedded = false }: { embedded?: boolean } = {}) {
  return (
    <div
      aria-busy="true"
      className={embedded ? 'space-y-3' : 'space-y-3 p-3 sm:p-4'}
    >
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-8 w-36 rounded-lg" />
        </div>
      ) : (
        <PageHeaderSkeleton actions={1} />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-9 w-40 rounded-lg" />
        <Skeleton className="h-9 w-36 rounded-lg" />
      </div>
      <SkeletonTable
        rows={6}
        columns={5}
        columnWidths={['1.6fr', '96px', '1fr', '88px', '72px']}
        cellKinds={['medium', 'short', 'short', 'short', 'short']}
      />
    </div>
  )
}

/** Tabbed WMS / catalog / stock shells: tab strip + station / table / hub / handouts body. */
export function TabbedWorkspaceSkeleton({
  tabs = 3,
  body = 'station',
}: {
  tabs?: number
  body?: 'station' | 'table' | 'hub' | 'handouts'
}) {
  return (
    <div aria-busy="true" className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-4">
      <SkeletonTabs count={tabs} />
      {body === 'hub' ? (
        <AnalyticsHubSkeleton />
      ) : body === 'table' ? (
        <TablePageSkeleton tabs={false} rows={8} />
      ) : body === 'handouts' ? (
        <WmsHandoutsSkeleton embedded />
      ) : (
        <WmsStationSkeleton withHeader />
      )}
    </div>
  )
}

export function KpiBoardSkeleton({
  kpis = 4,
  columns = 5,
  columnWidths,
  cellKinds,
  className,
  maxWidthClass,
}: {
  kpis?: number
  columns?: number
  columnWidths?: string[]
  cellKinds?: SkeletonCellKind[]
  className?: string
  maxWidthClass?: string
}) {
  return (
    <div
      aria-busy="true"
      className={['space-y-4', maxWidthClass, className].filter(Boolean).join(' ')}
    >
      <PageHeaderSkeleton actions={1} />
      <div
        className={
          kpis >= 8
            ? 'grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-4'
            : 'grid grid-cols-2 gap-3 xl:grid-cols-3'
        }
      >
        {Array.from({ length: kpis }).map((_, i) => (
          <SkeletonKpi key={i} />
        ))}
      </div>
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <Skeleton className="h-9 w-56 max-w-full rounded-lg" />
        <Skeleton className="h-9 w-28 rounded-lg" />
      </div>
      <SkeletonTable
        rows={8}
        columns={columns}
        columnWidths={columnWidths}
        cellKinds={cellKinds}
      />
    </div>
  )
}

/** File de confirmation : chips d’en-tête + liste | détail. */
export function ConfirmationQueueSkeleton() {
  return (
    <div aria-busy="true" className="flex h-full min-h-[70vh] flex-col gap-3">
      {/* Session bar: agent · counters · points · sound/help · Pause · Terminer. */}
      <div className="flex h-[52px] flex-wrap items-center gap-2 border-b border-surface-border bg-surface-2 px-4">
        <Skeleton className="h-5 w-16" />
        <Skeleton className="h-7 w-28 rounded-full" />
        <Skeleton className="h-7 w-24 rounded-full" />
        <Skeleton className="h-7 w-36 rounded-full" />
        <Skeleton className="ms-auto h-7 w-44 rounded-lg" />
        <Skeleton className="size-8 rounded-lg" />
        <Skeleton className="h-8 w-20 rounded-lg" />
        <Skeleton className="h-8 w-24 rounded-lg" />
      </div>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_360px] min-[1280px]:lg:grid-cols-[minmax(0,1fr)_420px]">
        {/* Order column: customer · address · products · delivery cards. */}
        <div className="flex flex-col gap-3">
        <div className="rounded-[20px] border-0 bg-surface-2 p-4 shadow-card">
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-5 w-20 rounded-full" />
            <Skeleton className="ms-auto h-4 w-40" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-5 w-24 rounded-full" />
          </div>
          <div className="space-y-2 rounded-lg border border-surface-border p-3">
            <div className="flex items-center justify-between">
              <Skeleton className="h-3.5 w-36" />
              <Skeleton className="h-6 w-20 rounded-md" />
            </div>
            <Skeleton variant="line" className="w-2/3" />
            <Skeleton variant="line" className="w-1/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-3.5 w-20" />
          <div className="flex h-[48px] items-center gap-2.5">
            <Skeleton className="size-[48px] rounded-[10px]" />
            <Skeleton className="h-4 min-w-0 flex-1" />
            <Skeleton className="h-7 w-28 rounded-full" />
            <Skeleton className="h-5 w-24" />
          </div>
          <Skeleton className="h-8 w-24 rounded-lg" />
          <div className="space-y-2 border-t border-surface-border pt-3">
            <div className="flex justify-between"><Skeleton className="h-4 w-20" /><Skeleton className="h-4 w-24" /></div>
            <div className="flex justify-between"><Skeleton className="h-4 w-16" /><Skeleton className="h-4 w-28" /></div>
            <div className="flex justify-between"><Skeleton className="h-5 w-32" /><Skeleton className="h-6 w-32" /></div>
          </div>
          <Skeleton className="h-28 w-full rounded-[20px]" />
        </div>
        </div>
        {/* Call, result and Historique cards (420px, 360px under 1280). */}
        <div className="flex flex-col gap-3">
          <div className="space-y-3 rounded-[20px] border-0 bg-surface-2 p-4 shadow-card">
            <div className="flex items-center justify-between">
              <Skeleton className="h-5 w-16" />
              <Skeleton className="h-4 w-20" />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-9 w-52" />
              <Skeleton className="size-8 rounded-full" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Skeleton className="h-12 rounded-full" />
              <Skeleton className="h-12 rounded-full" />
            </div>
          </div>
          <div className="space-y-3 rounded-[20px] border-0 bg-surface-2 p-4 shadow-card">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-14 w-full rounded-full" />
            <div className="grid grid-cols-2 gap-2.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-[52px] rounded-full" />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2.5 border-t border-surface-border pt-3">
              <Skeleton className="h-11 rounded-full" />
              <Skeleton className="h-11 rounded-full" />
            </div>
          </div>
          {/* Historique: fills the rest of the column. */}
          <div className="flex-1 space-y-2.5 rounded-[20px] border-0 bg-surface-2 p-4 shadow-card">
            <div className="flex items-center justify-between">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-4 w-20" />
            </div>
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center gap-2.5">
                <Skeleton className="h-5 w-24 rounded-lg" />
                <Skeleton className="h-4 min-w-0 flex-1" />
                <Skeleton className="h-4 w-14" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Stations WMS (pick / pack / putaway / move) : scan + cartes. */
export function WmsStationSkeleton({ withHeader = true }: { withHeader?: boolean }) {
  return (
    <div aria-busy="true" className="w-full space-y-4">
      {withHeader ? <PageHeaderSkeleton actions={0} /> : null}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-surface-border bg-surface-2 p-4 shadow-card">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-8 w-40" />
          <SkeletonText lines={2} />
          <Skeleton className="h-11 w-full rounded-md" />
        </div>
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full rounded-md" />
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * Page « Expédition » : bandeau, pipeline, puis poste de scan 340px (sticky) et onglets à droite.
 */
export function ExpeditionPageSkeleton() {
  return (
    <div aria-busy="true" className="mx-auto flex w-full max-w-[1600px] flex-col gap-3">
      <Skeleton className="h-7 w-40 rounded-md" />
      <Skeleton className="h-10 w-full rounded-[10px]" />
      <Skeleton className="h-[108px] w-full rounded-xl" />
      <div className="grid items-start gap-4 grid-cols-[340px_minmax(0,1fr)]">
        <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
          <Skeleton className="h-5 w-32 rounded-md" />
          <Skeleton className="h-14 w-full rounded-lg" />
          <Skeleton className="h-24 w-full rounded-lg" />
          <Skeleton className="h-16 w-full rounded-lg" />
        </div>
        <div className="flex flex-col gap-0 overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
          <Skeleton className="h-11 w-full rounded-none" />
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-none border-t border-neutral-100 dark:border-neutral-800" />
          ))}
        </div>
      </div>
    </div>
  )
}

/** Expédition lot parcels: back + search + sticky header + virtualized rows. */
export function ExpeditionLotParcelsSkeleton() {
  return (
    <div aria-busy="true" className="mx-auto flex w-full max-w-[1400px] flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-7 w-56 rounded-md" />
        <Skeleton className="h-9 w-28 rounded-md" />
      </div>
      <Skeleton className="h-10 w-full max-w-md rounded-lg" />
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-7 w-20 rounded-full" />
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
        <Skeleton className="h-9 w-full rounded-none" />
        {Array.from({ length: 12 }).map((_, i) => (
          <Skeleton key={i} className="h-11 w-full rounded-none border-t border-neutral-100 dark:border-neutral-800" />
        ))}
      </div>
    </div>
  )
}

/** Colisage : champ étiquette + bouton, puis la file des commandes à emballer. */
export function WmsPackStationSkeleton({
  withHeader = true,
  withScan = true,
}: {
  withHeader?: boolean
  withScan?: boolean
}) {
  return (
    <div aria-busy="true" className="w-full space-y-4">
      {withHeader ? <PageHeaderSkeleton actions={0} /> : null}
      {withScan ? (
        <div className="flex w-full max-w-2xl gap-2">
          <Skeleton className="h-11 flex-1 rounded-md" />
          <Skeleton className="h-11 w-24 rounded-md" />
        </div>
      ) : null}
      <div className="space-y-2 rounded-xl border border-surface-border bg-surface-2 p-3 shadow-card">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4">
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-3 w-36" />
            </div>
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3.5 w-16" />
            <Skeleton className="h-7 w-20 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  )
}

/** Préparation & vagues : sections titrées (mes tâches, toutes les tâches), lignes de tableau. */
export function WmsPickBoardSkeleton({ withHeader = true }: { withHeader?: boolean }) {
  return (
    <div aria-busy="true" className="w-full space-y-5">
      {withHeader ? <PageHeaderSkeleton actions={0} /> : null}
      {[2, 5].map((rows, s) => (
        <div key={s} className="space-y-2">
          <Skeleton className="h-3 w-32" />
          <div className="space-y-2 rounded-xl border border-surface-border bg-surface-2 p-3 shadow-card">
            {Array.from({ length: rows }).map((_, i) => (
              <div key={i} className="flex items-center gap-4">
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-20" />
                  <Skeleton className="h-3 w-32" />
                </div>
                <Skeleton className="h-3.5 w-16" />
                <Skeleton className="h-7 w-36 rounded-lg" />
                <Skeleton className="h-3.5 w-10" />
                <Skeleton className="h-7 w-16 rounded-md" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Mon entrepôt : en-tête (1 action + menu) + 3 chiffres + cartes d’allée (lettre + dessin d’étagères). */
export function WmsStructureSkeleton() {
  return (
    <div aria-busy="true" className="space-y-5">
      <PageHeaderSkeleton actions={2} />
      <div className="grid gap-3 md:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <div
            key={i}
            className="flex flex-col gap-4 rounded-2xl border border-surface-border bg-surface-2 shadow-card p-5"
          >
            <div className="flex items-start gap-3">
              <Skeleton className="size-10 shrink-0 rounded-xl" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-56 max-w-full" />
              </div>
            </div>
            <Skeleton className="h-9 w-28" />
            <div className="flex gap-2">
              <Skeleton className="h-8 w-28 rounded-lg" />
              <Skeleton className="h-8 w-24 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-22 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-3 w-48" />
      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-4 rounded-2xl border border-surface-border bg-surface-2 shadow-card p-4"
          >
            <Skeleton className="size-16 shrink-0 rounded-2xl" />
            <div className="flex min-w-0 flex-1 flex-col gap-2.5">
              <div className="flex items-end gap-1.5">
                {Array.from({ length: 4 }).map((__, j) => (
                  <Skeleton key={j} className="h-10 flex-1 rounded-sm" />
                ))}
              </div>
              <Skeleton className="h-3 w-52 max-w-full" />
              <Skeleton className="h-1.5 w-full rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Emplacements WMS (structure) : tableau code / zone / type / capacité / qté / produits / état. */
export const WMS_LOCATIONS_SKELETON = {
  columnWidths: ['44px', '1.3fr', '1fr', '1fr', '96px', '96px', '1.2fr', '120px'],
  cellKinds: ['icon', 'medium', 'medium', 'medium', 'short', 'short', 'long', 'badge'] as SkeletonCellKind[],
}

export function WmsLocationsSkeleton() {
  return <TablePageSkeleton actions={2} {...WMS_LOCATIONS_SKELETON} />
}

/** Plan d’entrepôt CAD : rail d’outils + canvas + inspecteur. */
export function WarehouseLayoutSkeleton() {
  return (
    <div
      aria-busy="true"
      className="relative h-[calc(100vh-7rem)] min-h-[480px] overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-950"
    >
      <div className="absolute inset-x-4 top-4 z-10 flex items-center gap-2">
        <Skeleton className="h-9 w-40 rounded-lg" />
        <Skeleton className="h-9 w-24 rounded-lg" />
        <Skeleton className="ms-auto h-9 w-28 rounded-lg" />
        <Skeleton className="h-9 w-28 rounded-lg" />
      </div>
      <div className="absolute start-4 top-20 z-10 flex w-14 flex-col gap-2">
        {Array.from({ length: 7 }).map((_, i) => (
          <Skeleton key={i} className="size-10 rounded-lg" />
        ))}
      </div>
      <Skeleton className="absolute inset-0 m-0 h-full w-full rounded-none opacity-40" />
      <div className="absolute end-4 top-20 z-10 w-[280px] space-y-3 rounded-xl border border-surface-border bg-surface-2/90 p-4 shadow-card">
        <Skeleton className="h-5 w-32" />
        <SkeletonForm fields={4} />
      </div>
    </div>
  )
}

/** Étiquettes / formulaires 2 colonnes. */
export function TwoPanelFormSkeleton() {
  return (
    <div aria-busy="true">
      <PageHeaderSkeleton actions={1} />
      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <div
            key={i}
            className="space-y-3 rounded-xl border border-surface-border bg-surface-2 shadow-card p-4"
          >
            <Skeleton className="h-5 w-40" />
            <SkeletonForm fields={4} />
            <Skeleton className="h-9 w-32 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  )
}

/** Body of an app / provider settings page under its own header: settings card + help aside. */
export function AppSettingsPanelsSkeleton({ fields = 6 }: { fields?: number }) {
  return (
    <div aria-busy="true" className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
      <div className="space-y-4 rounded-2xl border border-surface-border bg-surface-2 p-5 shadow-card">
        <Skeleton className="h-5 w-32" />
        <SkeletonForm fields={fields} />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-32 rounded-lg" />
          <Skeleton className="h-9 w-28 rounded-lg" />
        </div>
      </div>
      <div className="space-y-3 rounded-2xl border border-surface-border bg-surface-2 p-5 shadow-card">
        <Skeleton className="h-5 w-36" />
        <SkeletonText lines={4} />
      </div>
    </div>
  )
}

/** Shipper (livraison seule) : tableau des produits liés — filtres, recherche, lignes produit / SKU / lien / statut. */
export function ShipperProductLinksSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div aria-busy="true" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-8 w-24 rounded-full" />
        <Skeleton className="h-8 w-24 rounded-full" />
        <Skeleton className="h-8 w-28 rounded-full" />
        <Skeleton className="ms-auto h-9 w-56 max-w-full rounded-lg" />
      </div>
      <SkeletonTable
        rows={rows}
        columnWidths={['1.4fr', '110px', '1.4fr', '140px']}
        cellKinds={['long', 'short', 'long', 'badge']}
        doubleLineColumns={[0]}
        minWidth={640}
      />
    </div>
  )
}

/** Approvisionnement : en-tête + section formulaire + tableau. */
export function ProcurementPageSkeleton() {
  return (
    <div aria-busy="true" className="space-y-4">
      <PageHeaderSkeleton />
      <div className="rounded-xl border border-surface-border bg-surface-2 shadow-card p-4">
        <SkeletonForm fields={3} />
      </div>
      <SkeletonTable
        rows={6}
        columnWidths={['1.2fr', '1fr', '100px', '120px', '100px']}
        cellKinds={['long', 'medium', 'badge', 'money', 'badge']}
      />
    </div>
  )
}

/** Analytics : barre de filtres + KPIs + graphiques. */
export function AnalyticsPageSkeleton() {
  return (
    <div aria-busy="true" className="space-y-4">
      <PageHeaderSkeleton actions={0} />
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-9 w-40 rounded-lg" />
        <Skeleton className="h-9 w-28 rounded-lg" />
        <Skeleton className="h-9 w-28 rounded-lg" />
        <Skeleton className="h-9 w-24 rounded-lg" />
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonKpi key={i} />
        ))}
      </div>
      <Skeleton className="h-64 w-full rounded-xl" />
      <Skeleton className="h-48 w-full rounded-xl" />
    </div>
  )
}

/** Analytique hub: flat 3-column report card grid (matches AnalyticsHubPage). */
export function AnalyticsHubSkeleton() {
  return (
    <div aria-busy="true" className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-surface-border bg-surface-2 p-4 shadow-card">
            <div className="flex items-center gap-3">
              <Skeleton className="size-9 rounded-xl" />
              <Skeleton variant="line" className="w-36" />
            </div>
            <Skeleton variant="line" className="mt-3 w-56 max-w-full" />
            <Skeleton className="mt-4 h-7 w-24 rounded-md" />
            <Skeleton variant="line" className="mt-1.5 w-28" />
          </div>
        ))}
      </div>
    </div>
  )
}

/** Shell Réglages : nav latérale + formulaire. */
export function SettingsShellSkeleton() {
  return (
    <div aria-busy="true" className="flex min-h-[60vh] gap-6">
      <div className="hidden w-52 shrink-0 space-y-2 md:block">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-8 w-full rounded-lg" />
        ))}
      </div>
      <div className="min-w-0 flex-1 space-y-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton variant="line" className="w-72 max-w-full" />
        </div>
        <div className="rounded-xl border border-surface-border bg-surface-2 shadow-card p-5">
          <SkeletonForm fields={5} />
        </div>
      </div>
    </div>
  )
}

/** POS vente : grille produits + panier. */
export function PosSellSkeleton() {
  return (
    <div aria-busy="true" className="grid h-full min-h-[70vh] gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,360px)]">
      <div className="space-y-3">
        <Skeleton className="h-11 w-full rounded-xl" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      </div>
      <div className="space-y-3 rounded-xl border border-surface-border bg-surface-2 shadow-card p-4">
        <Skeleton className="h-5 w-28" />
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center gap-2">
            <Skeleton className="h-10 w-10 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-1">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-3 w-16" />
            </div>
            <Skeleton className="h-4 w-12" />
          </div>
        ))}
        <Skeleton className="mt-4 h-11 w-full rounded-lg" />
      </div>
    </div>
  )
}

/** Assistant IA plein écran : fil de messages + composer. */
export function AiChatSkeleton() {
  return (
    <div aria-busy="true" className="mx-auto flex h-[calc(100vh-4rem)] w-full max-w-3xl flex-col gap-4 p-4">
      <div className="flex-1 space-y-4 overflow-hidden">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className={`flex ${i % 2 === 0 ? 'justify-start' : 'justify-end'}`}>
            <Skeleton className={`h-16 rounded-2xl ${i % 2 === 0 ? 'w-2/3' : 'w-1/2'}`} />
          </div>
        ))}
      </div>
      <Skeleton className="h-12 w-full rounded-xl" />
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
            className="rounded-xl border border-surface-border bg-surface-2 shadow-card p-4"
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

/** Catalogue › Conflits SKU: summary line + conflict cards (SKU header, variant rows with photo, action buttons). */
export function SkuConflictsSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div aria-busy="true" className="min-h-0 flex-1 space-y-3 overflow-hidden">
      <div aria-hidden className="space-y-2">
        <Skeleton className="h-5 w-40 rounded-md" />
        <Skeleton variant="line" className="w-80 max-w-full" />
      </div>
      {Array.from({ length: cards }).map((_, i) => (
        <div key={i} className="rounded-xl border border-surface-border bg-surface-2 shadow-card">
          <div className="flex items-center justify-between gap-3 border-b border-surface-border px-4 py-3">
            <div className="flex items-center gap-2">
              <Skeleton className="h-6 w-28 rounded-md" />
              <Skeleton variant="line" className="w-32" />
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-8 w-28 rounded-lg" />
              <Skeleton className="h-8 w-36 rounded-lg" />
            </div>
          </div>
          {Array.from({ length: 2 }).map((__, j) => (
            <div key={j} className="flex items-center gap-3 px-4 py-3">
              <Skeleton className="size-11 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton variant="line" className="w-48 max-w-full" />
                <Skeleton variant="line" className="w-32" />
              </div>
              <Skeleton variant="line" className="w-16" />
              <Skeleton variant="line" className="w-20" />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

/** Drawer commande : onglets, téléphone, adresse, lignes. */
export function DrawerSkeleton() {
  return (
    <div aria-busy="true" className="space-y-4 px-4 py-3">
      <div className="flex gap-1 border-b border-neutral-100 pb-2 dark:border-white/[0.06]">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-8 w-20 rounded-t-lg" />
        ))}
      </div>
      <div className="rounded-xl border border-neutral-200 p-3 dark:border-white/10">
        <Skeleton variant="line" className="mb-2 w-32" />
        <Skeleton variant="line" className="w-48" />
      </div>
      <div className="rounded-xl border border-neutral-200 p-3 dark:border-white/10">
        <Skeleton variant="line" className="mb-2 w-24" />
        <SkeletonText lines={2} />
      </div>
      <div className="space-y-2">
        <Skeleton variant="line" className="w-28" />
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-14 w-full rounded-lg" />
        ))}
      </div>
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
