import type { ReactNode } from 'react'
import {
  SkeletonAvatar,
  SkeletonBar,
  SkeletonChartCard,
  SkeletonChartPlot,
  SkeletonForm,
  SkeletonKpi,
  SkeletonTable,
  SkeletonTabs,
  SkeletonText,
  skeletonBarWidth,
  skeletonCardClass,
  skeletonRootClass,
  type SkeletonCellKind,
} from '@afterlead/ui'

import { PAGE_SCROLL_PAD } from '@/lib/page-layout'
import { cn } from '@/lib/utils'

/**
 * Skeletons de pages (marchand) — docs/design/loading-spec-shopify.md.
 * Affichés seulement sans données en cache : dès la première image au démarrage
 * à froid, après 250 ms dans l’app. Chaque skeleton reprend la grille réelle de
 * sa page ; les cartes gardent leur vrai habillage et seul le texte devient des
 * barres fines. Seul bloc gris : la zone de tracé d’un graphique.
 */

export function withPagePad(node: ReactNode) {
  return <div className="p-4 md:p-5">{node}</div>
}

function Root({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div aria-busy="true" className={cn(skeletonRootClass, className)}>
      {children}
    </div>
  )
}

function Card({ className, children }: { className?: string; children?: ReactNode }) {
  return <div className={cn(skeletonCardClass, className)}>{children}</div>
}

/** Vrai champ / bouton vide (contour) — l’habillage reste, sans texte. */
function Field({ className }: { className?: string }) {
  return <div className={cn('h-9 rounded-lg border border-input', className)} />
}

function PageHeader({ actions = 0 }: { actions?: number }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-3 pt-1">
        <SkeletonBar value width={176} />
        <SkeletonBar width={288} className="max-w-full" />
      </div>
      {actions > 0 ? (
        <div className="flex gap-2">
          {Array.from({ length: actions }).map((_, i) => (
            <Field key={i} className="w-24" />
          ))}
        </div>
      ) : null}
    </div>
  )
}

/** Lignes d’une liste dans une carte : deux barres à gauche, valeurs à droite. */
function ListRows({ rows, cols = 2 }: { rows: number; cols?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex h-12 items-center gap-4 border-b border-surface-border-subtle px-4 last:border-b-0">
          <div className="min-w-0 flex-1 space-y-2">
            <SkeletonBar width={skeletonBarWidth(i)} className="max-w-[220px]" />
            <SkeletonBar width={skeletonBarWidth(i, 3)} className="max-w-[160px]" />
          </div>
          {Array.from({ length: cols }).map((__, c) => (
            <SkeletonBar key={c} width={48 + ((i + c) % 3) * 16} />
          ))}
        </div>
      ))}
    </>
  )
}

function HomeAttentionCard() {
  return (
    <Card className="p-4">
      <SkeletonBar width={120} className="mb-4" />
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="space-y-3 rounded-xl bg-surface-secondary p-3">
            <SkeletonBar width={skeletonBarWidth(i)} />
            <SkeletonBar value width={40} />
            <span className="block h-2" />
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {[64, 88, 72, 96, 80].map((w, i) => (
          <SkeletonBar key={i} width={w} />
        ))}
      </div>
    </Card>
  )
}

/** Accueil · carte « à traiter » seule (tuiles + filtres) : elle arrive indépendamment des graphiques. */
export function HomeAttentionSkeleton() {
  return (
    <Root>
      <HomeAttentionCard />
    </Root>
  )
}

/** Accueil : carte « à traiter » (tuiles + filtres) puis trois cartes graphiques (même grille que HomePage). */
export function HomePageSkeleton() {
  return (
    <Root className="flex flex-col gap-4">
      <HomeAttentionCard />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <SkeletonChartCard height={240} />
        <SkeletonChartCard height={240} />
        <SkeletonChartCard height={240} className="xl:col-span-2" />
      </div>
    </Root>
  )
}

/** Pages listes : en-tête, onglets optionnels, KPI, barre d’outils, tableau (8 lignes). */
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
    <Root>
      <PageHeader actions={actions} />
      {typeof tabs === 'number' && tabs > 0 ? <SkeletonTabs count={tabs} className="mb-4" /> : null}
      {kpis && kpis > 0 ? (
        <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {Array.from({ length: kpis }).map((_, i) => (
            <SkeletonKpi key={i} index={i} />
          ))}
        </div>
      ) : null}
      {toolbar ? (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Field className="w-64 max-w-full" />
          <Field className="w-36" />
        </div>
      ) : null}
      <SkeletonTable rows={rows} columnWidths={columnWidths} cellKinds={cellKinds} doubleLineColumns={doubleLineColumns} />
    </Root>
  )
}

/** « Équipe entrepôt » — en-tête, filtres, onglets, cartes KPI, tableau des préparateurs. */
export function WmsTeamSkeleton() {
  return (
    <Root className="space-y-3 p-3 sm:p-4">
      <PageHeader actions={2} />
      <div className="flex flex-wrap items-center gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Field key={i} className="w-36" />
        ))}
      </div>
      <SkeletonTabs count={3} />
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 10 }).map((_, i) => (
          <SkeletonKpi key={i} index={i} />
        ))}
      </div>
      <SkeletonTable
        columnWidths={['1.6fr', '72px', '72px', '1fr', '1fr', '1fr', '1fr', '1fr']}
        cellKinds={['medium', 'short', 'short', 'short', 'short', 'short', 'short', 'short']}
      />
    </Root>
  )
}

/** Emballage / Remises : barre de dates + une liste (comme WmsHandoutsPage). */
export function WmsHandoutsSkeleton({ embedded = false }: { embedded?: boolean } = {}) {
  return (
    <Root className={embedded ? 'space-y-3' : 'space-y-3 p-3 sm:p-4'}>
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SkeletonBar width={128} />
          <div className="flex gap-2">
            <Field className="h-9 w-36" />
            <Field className="h-8 w-36" />
          </div>
        </div>
      ) : (
        <PageHeader actions={1} />
      )}
      {embedded ? (
        <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-surface-border bg-surface-2 sm:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className={cn('space-y-2 px-3 py-2.5', i > 0 && 'border-t border-surface-border sm:border-t-0 sm:border-s')}>
              <SkeletonBar width="48%" />
              <SkeletonBar width="32%" className="h-5" />
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Field className="w-40" />
          <Field className="w-36" />
        </div>
      )}
      {embedded ? (
        <div className="rounded-xl border border-surface-border bg-surface-2 shadow-card">
          <div className="border-b border-surface-border px-3 py-2">
            <SkeletonBar width={96} />
          </div>
          {/* Match empty « À emballer » height (one body line) to avoid a late shift. */}
          <div className="px-3 py-3">
            <SkeletonBar width="72%" className="max-w-sm" />
          </div>
        </div>
      ) : null}
      <SkeletonTable
        columnWidths={['1.6fr', '1.4fr', '64px', '1.2fr', '72px', '72px', '72px', '120px']}
        cellKinds={['medium', 'short', 'short', 'short', 'short', 'short', 'short', 'short']}
      />
    </Root>
  )
}

/** Espaces à onglets (WMS / catalogue / stock) : onglets + corps station / tableau / hub / remises. */
export function TabbedWorkspaceSkeleton({
  tabs = 3,
  body = 'station',
}: {
  tabs?: number
  body?: 'station' | 'table' | 'hub' | 'handouts'
}) {
  return (
    <Root className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-4">
      <SkeletonTabs count={tabs} />
      {body === 'hub' ? (
        <AnalyticsHubSkeleton />
      ) : body === 'table' ? (
        <TablePageSkeleton tabs={false} />
      ) : body === 'handouts' ? (
        <WmsHandoutsSkeleton embedded />
      ) : (
        <WmsStationSkeleton withHeader />
      )}
    </Root>
  )
}

/** Supervision / mes points : KPI + tableau. */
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
    <Root className={cn('space-y-4', maxWidthClass, className)}>
      <PageHeader actions={1} />
      <div className={kpis >= 8 ? 'grid grid-cols-2 gap-3 md:grid-cols-4' : 'grid grid-cols-2 gap-3 xl:grid-cols-3'}>
        {Array.from({ length: kpis }).map((_, i) => (
          <SkeletonKpi key={i} index={i} />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Field className="w-56 max-w-full" />
        <Field className="w-28" />
      </div>
      <SkeletonTable columns={columns} columnWidths={columnWidths} cellKinds={cellKinds} />
    </Root>
  )
}

/** File de confirmation : barre de session, colonne commande | colonne appel / résultat / historique. */
export function ConfirmationQueueSkeleton() {
  return (
    <Root className="flex h-full min-h-[70vh] flex-col gap-3">
      <div className="flex h-[52px] flex-wrap items-center gap-4 border-b border-surface-border bg-surface-2 px-4">
        <SkeletonBar width={64} />
        <SkeletonBar width={112} />
        <SkeletonBar width={88} />
        <SkeletonBar width={72} className="ms-auto" />
        <Field className="h-8 w-20" />
        <Field className="h-8 w-28" />
      </div>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_360px] min-[1280px]:lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex flex-col gap-3">
          <Card className="space-y-3 p-4">
            <SkeletonBar value width={160} />
            <SkeletonBar width={240} />
          </Card>
          {/* Address: « Le client a écrit », the 44px place search, « Rue / bâtiment » (40px). */}
          <Card className="space-y-2.5 p-4">
            <div className="mb-3 flex items-center justify-between">
              <SkeletonBar width={144} />
              <SkeletonBar width={96} />
            </div>
            <div className="rounded-xl bg-surface-2 px-3 py-2.5">
              <SkeletonBar width={260} className="max-w-full" />
            </div>
            <Field className="h-11 rounded-xl" />
            <SkeletonBar width={88} />
            <Field className="h-10" />
          </Card>
          <Card className="space-y-4 p-4">
            <SkeletonBar width={96} />
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <SkeletonBar width={skeletonBarWidth(i)} className="max-w-[260px]" />
                <SkeletonBar width={80} className="ms-auto" />
              </div>
            ))}
            <div className="flex justify-between border-t border-surface-border pt-4">
              <SkeletonBar width={112} />
              <SkeletonBar value width={112} />
            </div>
          </Card>
        </div>
        <div className="flex flex-col gap-3">
          <Card className="space-y-4 p-4">
            <SkeletonBar width={64} />
            <SkeletonBar value width={176} />
            <div className="grid grid-cols-2 gap-2">
              <div className="h-12 rounded-full border border-input" />
              <div className="h-12 rounded-full border border-input" />
            </div>
          </Card>
          <Card className="space-y-4 p-4">
            <SkeletonBar width={128} />
            <div className="h-14 rounded-full border border-input" />
            <div className="grid grid-cols-2 gap-2.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-[52px] rounded-full border border-input" />
              ))}
            </div>
          </Card>
          <Card className="flex-1 space-y-4 p-4">
            <SkeletonBar width={96} />
            <SkeletonText lines={3} />
          </Card>
        </div>
      </div>
    </Root>
  )
}

/** Stations WMS (pick / pack / putaway / move) : carte de scan + liste. */
export function WmsStationSkeleton({ withHeader = true }: { withHeader?: boolean }) {
  return (
    <Root className="w-full space-y-4">
      {withHeader ? <PageHeader /> : null}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="space-y-4 p-4">
          <SkeletonBar width={96} />
          <SkeletonBar value width={160} />
          <SkeletonText lines={2} />
          <Field className="h-11 w-full" />
        </Card>
        <Card>
          <ListRows rows={5} cols={1} />
        </Card>
      </div>
    </Root>
  )
}

/** Page header row under the topbar — mirrors `PageHeaderRow` (h-12, gap-2, px-5 / max-md:px-3). */
function HeaderRow({ start, actions }: { start: number[]; actions: number[] }) {
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 bg-surface-1 px-5 max-md:px-3">
      {start.map((w, i) => (
        <SkeletonBar key={i} width={w} />
      ))}
      <div className="ms-auto flex min-w-0 shrink-0 items-center gap-1.5">
        {actions.map((w, i) => (
          <div key={i} className="h-7 rounded-full border border-input" style={{ width: w }} />
        ))}
      </div>
    </div>
  )
}

/** Shared KPI strip frame: label + value bars per cell, sparkline slot kept. */
function KpiStripFrame({ cells }: { cells: number }) {
  return (
    <div className="flex items-stretch overflow-hidden rounded-xl bg-card p-2 shadow-card">
      {Array.from({ length: cells }).map((_, i) => (
        <div
          key={i}
          className={cn(
            'flex min-w-36 flex-1 items-end justify-between gap-3 px-4 py-2',
            i > 0 && 'border-s border-surface-border-subtle',
          )}
        >
          <div className="min-w-0 flex-1 space-y-3 py-1">
            <SkeletonBar width={skeletonBarWidth(i)} className="max-w-28" />
            <SkeletonBar value width={40} />
          </div>
          <span className="mb-0.5 inline-block h-6 w-18 shrink-0" aria-hidden />
        </div>
      ))}
    </div>
  )
}

/** Expédition: sticky header + PAGE_SCROLL_PAD body (same as StickyTableShell). */
export function ExpeditionPageSkeleton() {
  return (
    <Root className="flex h-full min-h-0 w-full flex-col overflow-hidden">
      <div className="shrink-0 border-b border-surface-border-subtle bg-surface-1">
        <HeaderRow start={[120]} actions={[160, 28, 144]} />
      </div>
      <div className={cn('flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto', PAGE_SCROLL_PAD)}>
        <KpiStripFrame cells={5} />
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
          <Card className="overflow-hidden p-0">
            <div className="flex h-11 items-center border-b border-surface-border-subtle px-4">
              <SkeletonBar width={96} />
              <SkeletonBar width={72} className="ms-auto" />
            </div>
            <div className="space-y-3 p-4">
              <Field className="h-12 w-full" />
              <SkeletonBar width={200} />
              <SkeletonText lines={3} />
            </div>
          </Card>
          <Card className="overflow-hidden p-0">
            <div className="flex h-11 items-center gap-6 border-b border-surface-border-subtle px-4">
              {[104, 72, 72, 56].map((w, i) => (
                <SkeletonBar key={i} width={w} />
              ))}
            </div>
            <div className="flex h-[31px] items-center gap-6 bg-surface-secondary px-4">
              {[64, 88, 40, 40, 48].map((w, i) => (
                <SkeletonBar key={i} width={w} className={i === 2 ? 'ms-auto' : undefined} />
              ))}
            </div>
            <ListRows rows={4} cols={3} />
          </Card>
        </div>
      </div>
    </Root>
  )
}

const RETURNS_COLUMNS = ['20%', '18%', '14%', '14%', '14%', '20%']
const RETURNS_CELLS: SkeletonCellKind[] = ['medium', 'medium', 'short', 'badge', 'money', 'short']

/** Retours: sticky header + PAGE_SCROLL_PAD body matching StickyTableShell / ReturnsPage. */
export function ReturnsPageSkeleton() {
  return (
    <Root className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-surface-1">
      <div className="shrink-0 border-b border-surface-border-subtle bg-surface-1">
        <HeaderRow start={[]} actions={[104]} />
      </div>
      <div className={cn('flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto', PAGE_SCROLL_PAD)}>
        <KpiStripFrame cells={4} />
        <Card className="overflow-hidden p-0">
          <div className="flex min-h-11 items-center gap-1 border-b border-surface-border-subtle bg-card px-2">
            <div className="flex min-w-0 flex-1 items-center gap-6 px-2">
              {[40, 80, 72, 72, 56].map((w, i) => (
                <SkeletonBar key={i} width={w} />
              ))}
            </div>
            <div className="ms-auto h-7 w-56 rounded-lg border border-input" />
            <div className="h-7 w-20 rounded-full border border-input" />
          </div>
          <SkeletonTable
            rows={8}
            columnWidths={RETURNS_COLUMNS}
            cellKinds={RETURNS_CELLS}
            rowHeight={33}
            className="rounded-none shadow-none"
          />
        </Card>
      </div>
    </Root>
  )
}

/** Colis d’un lot : retour + recherche + filtres + tableau. */
export function ExpeditionLotParcelsSkeleton() {
  return (
    <Root className="flex h-full min-h-0 flex-col overflow-hidden bg-surface-1">
      <div className="shrink-0 border-b border-surface-border-subtle bg-surface-1">
        <HeaderRow start={[96, 120, 88]} actions={[112, 128]} />
      </div>
      <div className={cn('flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto', PAGE_SCROLL_PAD)}>
        <KpiStripFrame cells={4} />
        <Card className="overflow-hidden p-0">
          <div className="flex h-11 items-center gap-6 border-b border-surface-border-subtle px-4">
            {[40, 72, 64, 64, 72, 88].map((w, i) => (
              <SkeletonBar key={i} width={w} />
            ))}
            <div className="ms-auto h-7 w-56 rounded-lg border border-input" />
          </div>
          <SkeletonTable rows={8} columns={8} rowHeight={48} className="rounded-none shadow-none" />
        </Card>
      </div>
    </Root>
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
    <Root className="w-full space-y-4">
      {withHeader ? <PageHeader /> : null}
      {withScan ? (
        <div className="flex w-full max-w-2xl gap-2">
          <Field className="h-11 flex-1" />
          <Field className="h-11 w-24" />
        </div>
      ) : null}
      <Card>
        <ListRows rows={6} cols={3} />
      </Card>
    </Root>
  )
}

/** Préparation & vagues : sections titrées (mes tâches, toutes les tâches). */
export function WmsPickBoardSkeleton({ withHeader = true }: { withHeader?: boolean }) {
  return (
    <Root className="w-full space-y-5">
      {withHeader ? <PageHeader /> : null}
      {[2, 5].map((rows, s) => (
        <div key={s} className="space-y-3">
          <SkeletonBar width={128} />
          <Card>
            <ListRows rows={rows} cols={3} />
          </Card>
        </div>
      ))}
    </Root>
  )
}

/** Mon entrepôt : en-tête + deux cartes + trois chiffres + cartes d’allée. */
export function WmsStructureSkeleton() {
  return (
    <Root className="space-y-5">
      <PageHeader actions={2} />
      <div className="grid gap-3 md:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <Card key={i} className="space-y-4 p-5">
            <SkeletonBar width={144} />
            <SkeletonBar width={224} className="max-w-full" />
            <SkeletonBar value width={80} />
          </Card>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <SkeletonKpi key={i} index={i} />
        ))}
      </div>
      <SkeletonBar width={192} />
      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="space-y-3 p-4">
            <SkeletonBar value width={48} />
            <SkeletonBar width={208} className="max-w-full" />
          </Card>
        ))}
      </div>
    </Root>
  )
}

/** Emplacements WMS (structure) : code / zone / type / capacité / qté / produits / état. */
export const WMS_LOCATIONS_SKELETON = {
  columnWidths: ['44px', '1.3fr', '1fr', '1fr', '96px', '96px', '1.2fr', '120px'],
  cellKinds: ['icon', 'medium', 'medium', 'medium', 'short', 'short', 'long', 'badge'] as SkeletonCellKind[],
}

export function WmsLocationsSkeleton() {
  return <TablePageSkeleton actions={2} {...WMS_LOCATIONS_SKELETON} />
}

/** Plan d’entrepôt CAD : barre d’outils + canvas vide + inspecteur. */
export function WarehouseLayoutSkeleton() {
  return (
    <Root className="relative h-[calc(100vh-7rem)] min-h-[480px] overflow-hidden rounded-xl border border-surface-border bg-surface-2">
      <div className="absolute inset-x-4 top-4 flex items-center gap-2">
        <Field className="w-40" />
        <Field className="w-24" />
        <Field className="ms-auto w-28" />
      </div>
      <Card className="absolute end-4 top-20 w-[280px] space-y-4 p-4">
        <SkeletonBar width={128} />
        <SkeletonForm fields={4} />
      </Card>
    </Root>
  )
}

/** Réglages d’une app / d’un transporteur sous son en-tête : carte réglages + aide. */
export function AppSettingsPanelsSkeleton({ fields = 6 }: { fields?: number }) {
  return (
    <Root className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
      <Card className="space-y-5 p-5">
        <SkeletonBar width={128} />
        <SkeletonForm fields={fields} />
      </Card>
      <Card className="space-y-4 p-5">
        <SkeletonBar width={144} />
        <SkeletonText lines={4} />
      </Card>
    </Root>
  )
}

/** Shipper (livraison seule) : produits liés — filtres, recherche, tableau. */
export function ShipperProductLinksSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <Root className="space-y-3">
      <div className="flex flex-wrap items-center gap-4">
        {[72, 72, 88].map((w, i) => (
          <SkeletonBar key={i} width={w} />
        ))}
        <Field className="ms-auto w-56 max-w-full" />
      </div>
      <SkeletonTable
        rows={rows}
        columnWidths={['1.4fr', '110px', '1.4fr', '140px']}
        cellKinds={['long', 'short', 'long', 'badge']}
        doubleLineColumns={[0]}
        minWidth={640}
      />
    </Root>
  )
}

/** Analytique Vue d’ensemble : 3-col MetricCards + chart + 2 tables (matches AnalyticsHubPage). */
export function AnalyticsHubSkeleton() {
  return (
    <Root className="flex flex-col gap-4">
      <div className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 9 }).map((_, i) => (
          <Card key={i} className="flex h-[150px] flex-col overflow-hidden rounded-[20px] shadow-card">
            <div className="flex flex-col gap-1 px-4 pb-1 pt-3">
              <span className="flex h-5 items-center justify-between gap-2">
                <SkeletonBar width={skeletonBarWidth(i)} className="max-w-[140px]" />
                <SkeletonBar width={20} className="size-7 rounded-full" />
              </span>
              <span className="flex h-7 items-center">
                <SkeletonBar value width={72} />
              </span>
              <SkeletonBar width={56} className="h-4 rounded-full" />
            </div>
            <SkeletonChartPlot className="mt-auto h-12 w-full rounded-none" />
          </Card>
        ))}
      </div>
      <Card className="rounded-[20px] p-4 shadow-card">
        <div className="mb-3 flex items-center justify-between gap-2">
          <SkeletonBar width={160} />
          <SkeletonBar width={128} className="h-7 rounded-full" />
        </div>
        <SkeletonChartPlot className="h-[280px] w-full" />
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <Card key={i} className="overflow-hidden rounded-[20px] p-0 shadow-card">
            <div className="space-y-0">
              <div className="flex h-[31px] items-center gap-3 bg-[#f7f7f7] px-3 dark:bg-surface-secondary">
                <SkeletonBar width={80} />
                <SkeletonBar width={48} />
                <SkeletonBar width={64} />
              </div>
              {Array.from({ length: 6 }).map((__, j) => (
                <div key={j} className="flex h-[33px] items-center gap-3 px-3">
                  <SkeletonBar width={skeletonBarWidth(j)} className="max-w-[160px]" />
                  <SkeletonBar width={40} className="ms-auto" />
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </Root>
  )
}

/** Produits › Stock — onglets + en-tête + 4 KPI + filtres + tableau 9 colonnes. */
/** Stock body under workspace tabs (title + KPI + table + pagination footer). */
export function StockInventoryBodySkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-0 overflow-hidden">
      <div className="mb-3 flex shrink-0 flex-wrap items-start justify-between gap-3">
        <div className="space-y-2 pt-1">
          <SkeletonBar value width={160} />
          <SkeletonBar width={280} className="max-w-full" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Field className="h-9 w-40" />
          <Field className="h-9 w-28" />
          <Field className="h-9 w-24" />
        </div>
      </div>
      <div className="mb-3 grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="px-3 py-2.5">
            <SkeletonBar width={skeletonBarWidth(i)} className="max-w-[120px]" />
            <SkeletonBar value width={48} className="mt-2" />
          </Card>
        ))}
      </div>
      <Card className="min-h-0 flex-1 overflow-hidden p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-surface-border-subtle px-3 py-2.5">
          <Field className="h-9 min-w-[200px] flex-1" />
          <Field className="h-8 w-32" />
          <Field className="h-8 w-28" />
        </div>
        <div className="p-3">
          <SkeletonTable
            rows={8}
            columnWidths={['40px', '2fr', '1fr', '90px', '90px', '90px', '90px', '80px', '40px', '40px']}
            cellKinds={['icon', 'long', 'medium', 'money', 'money', 'money', 'money', 'short', 'icon', 'icon']}
            doubleLineColumns={[1]}
            className="rounded-none shadow-none"
          />
        </div>
      </Card>
      <div className="mt-2 flex h-8 shrink-0 items-center justify-between gap-2">
        <SkeletonBar width={120} />
        <div className="flex items-center gap-2">
          <Field className="h-8 w-24" />
          <SkeletonBar width={56} />
          <Field className="h-8 w-24" />
        </div>
      </div>
    </div>
  )
}

export function StockInventorySkeleton() {
  return (
    <Root className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      <SkeletonTabs count={4} />
      <StockInventoryBodySkeleton />
    </Root>
  )
}

/** Stock › Mouvements — day-grouped history (header + chips + rows). */
export function StockMovementsSkeleton() {
  return (
    <Root className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      <div className="flex shrink-0 items-center justify-between gap-3">
        <SkeletonBar value width={180} />
        <Field className="h-8 w-28" />
      </div>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Field key={i} className="h-7 w-28" />
        ))}
      </div>
      <SkeletonBar width={220} />
      <Card className="min-h-0 flex-1 overflow-hidden p-0">
        <div className="border-b border-surface-border-subtle px-3 py-2">
          <SkeletonBar width={100} />
        </div>
        {Array.from({ length: 8 }).map((_, i) => (
          <div
            key={i}
            className="flex items-center gap-3 border-b border-surface-border-subtle px-3 py-2.5 last:border-b-0"
          >
            <SkeletonBar width={40} />
            <span className="skeleton-bar size-7 shrink-0 rounded-md" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <SkeletonBar width={skeletonBarWidth(i)} className="max-w-[40%]" />
              <SkeletonBar width={skeletonBarWidth(i, 2)} className="max-w-[55%]" />
            </div>
            <SkeletonBar width={72} />
            <SkeletonBar width={48} />
          </div>
        ))}
      </Card>
    </Root>
  )
}

/** Catalogue body under workspace tabs (4 KPI + filter + table). */
export function CatalogBodySkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      <Card className="shrink-0 overflow-hidden p-0">
        <div className="grid grid-cols-2 divide-x divide-surface-border-subtle lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="space-y-2 px-4 py-3">
              <SkeletonBar width={skeletonBarWidth(i)} className="max-w-[120px]" />
              <SkeletonBar value width={40} />
            </div>
          ))}
        </div>
      </Card>
      <Card className="min-h-0 flex-1 overflow-hidden p-0">
        <div className="flex h-11 items-center gap-2 border-b border-surface-border-subtle px-3">
          <Field className="h-8 min-w-[12rem] flex-1" />
          <Field className="h-8 w-32" />
          <Field className="h-8 w-28" />
        </div>
        <SkeletonTable
          rows={8}
          columnWidths={['48px', '28%', '100px', '18%', '120px', '12%', '16%', '72px', '48px']}
          cellKinds={['icon', 'long', 'short', 'medium', 'money', 'short', 'short', 'icon', 'icon']}
          doubleLineColumns={[1]}
          className="rounded-none shadow-none"
        />
      </Card>
    </div>
  )
}

/** Produits › Catalogue — titre + onglets + 4 KPI + tableau produits. */
export function CatalogWorkspaceSkeleton() {
  return (
    <Root className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      <div className="flex h-9 shrink-0 items-center justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-2">
          <SkeletonBar value width={120} />
          <SkeletonBar width={72} className="h-4" />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Field className="h-8 w-24" />
          <Field className="h-8 w-28" />
        </div>
      </div>
      <SkeletonTabs count={6} />
      <CatalogBodySkeleton />
    </Root>
  )
}

/** Produits › Achats — onglets + actions + 4 KPI + tableau fournisseurs. */
export function PurchasingWorkspaceSkeleton() {
  return (
    <Root className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      <SkeletonTabs count={2} />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Field className="h-8 w-36" />
        <Field className="h-8 w-28" />
      </div>
      <Card className="overflow-hidden p-0">
        <div className="grid grid-cols-2 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className={cn('space-y-2 px-3.5 py-3', i > 0 && 'border-s border-surface-border-subtle')}
            >
              <SkeletonBar width={skeletonBarWidth(i)} className="max-w-[140px]" />
              <SkeletonBar value width={56} />
            </div>
          ))}
        </div>
      </Card>
      <Card className="min-h-0 flex-1 overflow-hidden p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-surface-border-subtle p-4">
          <Field className="h-9 min-w-[12rem] flex-1" />
          <Field className="h-8 w-32" />
          <Field className="h-8 w-28" />
        </div>
        <SkeletonTable
          rows={8}
          columnWidths={['1.6fr', '1fr', '1fr', '1fr', '96px', '96px', '1fr', '40px']}
          cellKinds={['medium', 'short', 'short', 'short', 'money', 'money', 'short', 'icon']}
          doubleLineColumns={[0]}
          className="rounded-none shadow-none"
        />
      </Card>
    </Root>
  )
}

/** Entrepôt › Préparation — onglets + corps Emballage (KPI 5 + À emballer + tableau). */
export function WmsPreparationSkeleton({
  banner = false,
  tabs = 2,
}: {
  banner?: boolean
  tabs?: number
} = {}) {
  return (
    <Root className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
      {banner ? (
        <div className="min-h-10 shrink-0 rounded-xl border border-surface-border bg-surface-2 px-3 py-2">
          <SkeletonBar width="72%" className="max-w-md" />
        </div>
      ) : null}
      <SkeletonTabs count={tabs} />
      <WmsHandoutsSkeleton embedded />
    </Root>
  )
}

/** POS vente : grille produits + panier (zone contenu uniquement, pas la sidebar POS). */
export function PosSellSkeleton() {
  return (
    <Root className="flex min-h-0 flex-1 flex-col [--skeleton-delay:0ms]">
      <div className="mb-3 h-11 shrink-0 border-b border-neutral-200/90 bg-surface-2 dark:border-neutral-800" />
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,360px)]">
        <div className="space-y-3">
          <Field className="h-11 w-full" />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <Card key={i} className="flex h-28 flex-col justify-end gap-2.5 p-3">
                <SkeletonBar width={skeletonBarWidth(i)} />
                <SkeletonBar width={56} />
              </Card>
            ))}
          </div>
        </div>
        <Card className="space-y-4 p-4">
          <SkeletonBar width={112} />
          <SkeletonText lines={4} />
        </Card>
      </div>
    </Root>
  )
}

/** Catalogue › Conflits SKU : résumé + cartes de conflit (en-tête SKU, variantes). */
export function SkuConflictsSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <Root className="min-h-0 flex-1 space-y-3 overflow-hidden">
      <div className="space-y-3 py-1">
        <SkeletonBar value width={160} />
        <SkeletonBar width={320} className="max-w-full" />
      </div>
      {Array.from({ length: cards }).map((_, i) => (
        <Card key={i} className="overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-surface-border px-4 py-3">
            <SkeletonBar width={176} />
            <Field className="h-8 w-28" />
          </div>
          {Array.from({ length: 2 }).map((__, j) => (
            <div key={j} className="flex items-center gap-3 px-4 py-3">
              <SkeletonAvatar size={32} />
              <div className="min-w-0 flex-1 space-y-2">
                <SkeletonBar width={skeletonBarWidth(j)} className="max-w-[200px]" />
                <SkeletonBar width={skeletonBarWidth(j, 3)} className="max-w-[140px]" />
              </div>
              <SkeletonBar width={64} />
            </div>
          ))}
        </Card>
      ))}
    </Root>
  )
}

/** Tiroir (commande, emplacement, préparateur, remise) : onglets + sections. */
export function DrawerSkeleton() {
  return (
    <Root className="space-y-4 px-4 py-3">
      <SkeletonTabs count={3} />
      <div className="space-y-3 rounded-xl border border-surface-border p-3">
        <SkeletonBar width={128} />
        <SkeletonBar width={192} />
      </div>
      <div className="space-y-3 rounded-xl border border-surface-border p-3">
        <SkeletonBar width={96} />
        <SkeletonText lines={2} />
      </div>
      <div className="space-y-3 pt-1">
        <SkeletonBar width={112} />
        <SkeletonText lines={3} />
      </div>
    </Root>
  )
}
