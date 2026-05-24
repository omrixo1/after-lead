import { Package, Truck, Warehouse } from 'lucide-react'
import type { ComponentType } from 'react'

import type {
  AnalyticsFulfillmentBreakdownRow,
  AnalyticsFulfillmentConfigWarning,
} from '@/lib/analytics-api'
import { formatMoney, type DisplayCurrency } from '@/lib/format-money'
import { cn } from '@/lib/utils'

import { KPI_ROW_THEMES, KPI_CARD_HOVER_SHELL } from '@/components/analytics/analytics-dashboard-shared'

const FULFILLMENT_TYPE_LABEL: Record<AnalyticsFulfillmentBreakdownRow['type'], string> = {
  LIVRAISON_INTERNE: 'Livraison interne',
  LIVRAISON_EXTERNE: 'Livraison externe',
  FULFILLMENT_CENTER: 'Fulfillment center',
}

const TYPE_LABEL = FULFILLMENT_TYPE_LABEL

const TYPE_ICON: Record<
  AnalyticsFulfillmentBreakdownRow['type'],
  ComponentType<{ className?: string }>
> = {
  LIVRAISON_INTERNE: Truck,
  LIVRAISON_EXTERNE: Package,
  FULFILLMENT_CENTER: Warehouse,
}

function formatPct(rate: number): string {
  return `${(rate * 100).toFixed(1)} %`
}

function formatRoas(v: number): string {
  if (!v) return '—'
  return `×${v.toFixed(2)}`
}

function MetricRow({
  label,
  value,
  muted,
  strong,
}: {
  label: string
  value: string
  muted?: boolean
  strong?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className={cn('text-xs', muted ? 'text-muted-foreground' : 'text-[#6B7280]')}>{label}</dt>
      <dd
        className={cn(
          'tabular-nums text-sm',
          strong ? 'font-semibold text-[var(--brand-black)] dark:text-[var(--brand-white)]' : '',
        )}
      >
        {value}
      </dd>
    </div>
  )
}

function FulfillmentTypeColumn({
  row,
  currency,
  themeIndex,
}: {
  row: AnalyticsFulfillmentBreakdownRow
  currency: DisplayCurrency
  themeIndex: number
}) {
  const theme = KPI_ROW_THEMES[themeIndex % KPI_ROW_THEMES.length]!
  const Icon = TYPE_ICON[row.type]
  const money = (v: number) => formatMoney(v, currency)

  return (
    <div className={KPI_CARD_HOVER_SHELL}>
      <article className={cn('flex h-full flex-col rounded-2xl border p-4', theme.card)}>
      <div className="flex items-start justify-between gap-2">
        <ColumnHeader row={row} theme={theme} Icon={Icon} />
      </div>
      <dl className="mt-4 space-y-2.5">
        <MetricRow label="Revenu livré" value={money(row.deliveredRevenue)} />
        <MetricRow label="COGS produit" value={money(row.productCogs)} muted />
        <MetricRow label="Coût fulfillment" value={money(row.fulfillmentCost)} muted />
        <MetricRow label="Coût total" value={money(row.totalCost)} strong />
        <MetricRow
          label="Marge brute"
          value={`${money(row.grossMargin)} (${formatPct(row.grossMarginPct)})`}
          strong
        />
        <MetricRow label="BE ROAS" value={formatRoas(row.beRoas)} />
        {row.returnCount > 0 ? (
          <>
            <MetricRow label="Retours" value={String(row.returnCount)} muted />
            <MetricRow label="Coût retours" value={money(row.returnCost)} muted />
          </>
        ) : null}
      </dl>
      </article>
    </div>
  )
}

function ColumnHeader({
  row,
  theme,
  Icon,
}: {
  row: AnalyticsFulfillmentBreakdownRow
  theme: (typeof KPI_ROW_THEMES)[number]
  Icon: ComponentType<{ className?: string }>
}) {
  return (
    <>
      <div>
        <p className={cn('text-[10px] font-semibold uppercase tracking-[0.1em]', theme.label)}>
          {TYPE_LABEL[row.type]}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{row.orderCount} livrées</p>
      </div>
      <span
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-lg',
          theme.iconWrap,
        )}
      >
        <Icon className={cn('size-4', theme.iconColor)} aria-hidden />
      </span>
    </>
  )
}

export default function FulfillmentBreakdownSection({
  rows,
  currency,
  ordersWithoutFulfillmentType = 0,
  fulfillmentConfigWarnings = [],
}: {
  rows: AnalyticsFulfillmentBreakdownRow[]
  currency: DisplayCurrency
  ordersWithoutFulfillmentType?: number
  fulfillmentConfigWarnings?: AnalyticsFulfillmentConfigWarning[]
}) {
  const hasBreakdown = rows.length > 0
  const hasWarnings =
    ordersWithoutFulfillmentType > 0 ||
    fulfillmentConfigWarnings.some((w) => w.hasOrders && !w.costsConfigured)

  if (!hasBreakdown && !hasWarnings) return null

  const gridClass =
    rows.length === 1
      ? 'grid-cols-1'
      : rows.length === 2
        ? 'grid-cols-1 md:grid-cols-2'
        : 'grid-cols-1 md:grid-cols-3'

  return (
    <section className="space-y-3">
      {hasBreakdown ? (
        <>
          <div>
            <h2 className="text-sm font-semibold text-[#1F2937] dark:text-foreground">
              Performance par mode fulfillment
            </h2>
            <p className="text-xs text-muted-foreground">
              Métriques par type d&apos;exécution (snapshot à la confirmation ou config liée)
            </p>
          </div>
          <div className={cn('grid gap-3', gridClass)}>
            {rows.map((row, i) => (
              <FulfillmentTypeColumn key={row.type} row={row} currency={currency} themeIndex={i} />
            ))}
          </div>
        </>
      ) : null}

      {ordersWithoutFulfillmentType > 0 ? (
        <div
          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-900/50 dark:bg-amber-950/30"
          role="alert"
        >
          <p className="text-xs text-amber-900 dark:text-amber-200">
            {ordersWithoutFulfillmentType} commande{ordersWithoutFulfillmentType > 1 ? 's' : ''} sans
            type fulfillment — exclue{ordersWithoutFulfillmentType > 1 ? 's' : ''} du breakdown.
            Vérifiez la configuration des commandes concernées.
          </p>
        </div>
      ) : null}

      {fulfillmentConfigWarnings
        .filter((w) => w.hasOrders && !w.costsConfigured)
        .map((w) => (
          <div
            key={w.type}
            className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-900/50 dark:bg-amber-950/30"
            role="alert"
          >
            <p className="text-xs text-amber-900 dark:text-amber-200">
              Les coûts fulfillment pour {FULFILLMENT_TYPE_LABEL[w.type]} ne sont pas configurés — COGS
              et marge peuvent être sous-estimés. Configurez-les dans Paramètres &gt; Fulfillment.
            </p>
          </div>
        ))}
    </section>
  )
}
