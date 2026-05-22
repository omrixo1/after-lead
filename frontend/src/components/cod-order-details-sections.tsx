import { History } from 'lucide-react'
import { useMemo } from 'react'

import { Badge } from '@/components/ui/badge'
import type { FulfillmentAppSettings } from '@/lib/app-settings-api'
import { codDeliveryTypeUiLabel } from '@/lib/cod-delivery-ui-labels'
import {
  formatShippingShort,
  shopifyAddressLines,
  type CodConfirmationStatus,
  type CodOrderConfirmation,
  type ShopifyOrder,
} from '@/lib/shopify-api'
import { academySuccessBgSoft } from '@/lib/academy-ui'
import { formatOrderPreparationWarehouse } from '@/lib/order-preparation-warehouse-label'
import { cn } from '@/lib/utils'

export { formatOrderPreparationWarehouse } from '@/lib/order-preparation-warehouse-label'

const dtf = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' })

function parseCodCallHistory(
  raw: CodOrderConfirmation['callHistory'],
): { at: string; byName: string }[] {
  const hist: { at: string; byName: string }[] = []
  if (!Array.isArray(raw)) return hist
  for (const e of raw) {
    if (e && typeof e === 'object' && typeof (e as { at?: unknown }).at === 'string') {
      const o = e as { at: string; byName?: unknown }
      hist.push({
        at: o.at,
        byName: typeof o.byName === 'string' && o.byName.trim() !== '' ? o.byName : '—',
      })
    }
  }
  return hist
}

function parseCodStatusHistory(
  raw: CodOrderConfirmation['statusHistory'],
): { at: string; byName: string; status: string }[] {
  const out: { at: string; byName: string; status: string }[] = []
  if (!Array.isArray(raw)) return out
  for (const e of raw) {
    if (e && typeof e === 'object' && typeof (e as { at?: unknown }).at === 'string') {
      const o = e as { at: string; byName?: unknown; status?: unknown }
      if (typeof o.status !== 'string') continue
      out.push({
        at: o.at,
        byName: typeof o.byName === 'string' && o.byName.trim() !== '' ? o.byName : '—',
        status: o.status,
      })
    }
  }
  return out
}

type CodActivityRow =
  | { kind: 'status'; at: string; byName: string; status: string }
  | { kind: 'call'; at: string; byName: string }

function mergeCodActivityNewestFirst(conf: CodOrderConfirmation | undefined): CodActivityRow[] {
  if (!conf) return []
  const rows: CodActivityRow[] = []
  for (const s of parseCodStatusHistory(conf.statusHistory)) {
    rows.push({ kind: 'status', at: s.at, byName: s.byName, status: s.status })
  }
  for (const c of parseCodCallHistory(conf.callHistory)) {
    rows.push({ kind: 'call', at: c.at, byName: c.byName })
  }
  const atMs = (iso: string) => {
    const t = new Date(iso).getTime()
    return Number.isNaN(t) ? 0 : t
  }
  const withoutDupCalls = rows.filter((row, i) => {
    if (row.kind !== 'call') return true
    return !rows.some(
      (other, j) =>
        j !== i &&
        other.kind === 'status' &&
        other.at === row.at &&
        other.byName === row.byName,
    )
  })
  withoutDupCalls.sort((a, b) => {
    const d = atMs(b.at) - atMs(a.at)
    if (d !== 0) return d
    return a.kind === 'status' ? -1 : 1
  })
  return withoutDupCalls
}

function mergeCodActivityOldestFirst(conf: CodOrderConfirmation | undefined): CodActivityRow[] {
  const newest = mergeCodActivityNewestFirst(conf)
  return [...newest].reverse()
}

/** Aligné sur `cod-disqualification-reason-presets` (backend). */
const codDisqualificationReasonOptions: Array<{ slug: string; label: string }> = [
  {
    slug: 'contre_indication',
    label:
      'Contre-indication : maladie cardiovasculaire, asthme, sous anti-dépresseurs, femme enceinte et allaitante, maladie gastrique',
  },
  { slug: 'commande_test', label: 'Commande test' },
  { slug: 'client_annule_commande', label: 'Le client a annulé la commande' },
  { slug: 'produit_hors_stock', label: 'Produit hors stock' },
  { slug: 'client_non_serieux', label: "Client n'est pas sérieux" },
  { slug: 'client_change_davis', label: "Client a changé d'avis" },
  { slug: 'produit_non_conforme', label: 'Produit non conforme à ses besoins' },
  { slug: 'tentatives_appel_max', label: "Tentatives d'appel maximum atteintes" },
]

function labelForDisqualReasonSlug(slug: string | null | undefined): string {
  if (!slug?.trim()) return '—'
  return codDisqualificationReasonOptions.find((o) => o.slug === slug)?.label ?? slug
}

function statusLabel(status: CodConfirmationStatus): string {
  if (status === 'pending') return 'En attente'
  if (status === 'called') return 'Appelé'
  if (status === 'callback_scheduled') return 'Rappel planifié'
  if (status === 'unreachable') return 'Injoignable'
  if (status === 'busy') return 'Occupé'
  if (status === 'wrong_number') return 'Mauvais numéro'
  if (status === 'other') return 'Autre'
  if (status === 'disqualified') return 'Annulée'
  if (status === 'duplicate') return 'Doublon'
  if (status === 'confirmed') return 'Confirmé'
  if (status === 'cancelled') return 'Annulé'
  return 'Pas de réponse'
}

function statusLabelFromHistorySlug(raw: string): string {
  const s = raw.trim()
  if (!s) return '—'
  const known: CodConfirmationStatus[] = [
    'pending',
    'called',
    'callback_scheduled',
    'unreachable',
    'busy',
    'wrong_number',
    'other',
    'disqualified',
    'duplicate',
    'confirmed',
    'cancelled',
    'no_answer',
  ]
  if (known.includes(s as CodConfirmationStatus)) {
    return statusLabel(s as CodConfirmationStatus)
  }
  return s
}

function statusBadgeClass(status: CodConfirmationStatus): string {
  if (status === 'confirmed') return academySuccessBgSoft
  if (status === 'called') return 'bg-sky-100 text-sky-900 dark:bg-sky-950/35 dark:text-sky-100'
  if (status === 'callback_scheduled')
    return 'bg-violet-100 text-violet-900 dark:bg-violet-950/35 dark:text-violet-100'
  if (status === 'unreachable' || status === 'busy') return 'bg-amber-100 text-amber-950 dark:bg-amber-950/35 dark:text-amber-100'
  if (status === 'wrong_number' || status === 'disqualified' || status === 'cancelled')
    return 'bg-rose-100 text-rose-900 dark:bg-rose-950/35 dark:text-rose-100'
  if (status === 'other' || status === 'duplicate')
    return 'bg-cyan-100 text-cyan-900 dark:bg-cyan-950/35 dark:text-cyan-100'
  if (status === 'no_answer') return 'bg-amber-100 text-amber-950 dark:bg-amber-950/35 dark:text-amber-100'
  return 'bg-slate-100 text-slate-700 dark:bg-muted dark:text-muted-foreground'
}

function shopifyFinancialLabel(raw: string | null | undefined): string {
  if (!raw) return '—'
  const s = raw.toLowerCase()
  const map: Record<string, string> = {
    pending: 'En attente',
    authorized: 'Autorisé',
    paid: 'Payé',
    partially_paid: 'Partiellement payé',
    refunded: 'Remboursé',
    voided: 'Annulé',
    unpaid: 'Non payé',
    partially_refunded: 'Partiellement remboursé',
  }
  return map[s] ?? raw
}

function shopifyFulfillmentLabel(raw: string | null | undefined): string {
  if (!raw) return '—'
  const s = raw.toLowerCase()
  const map: Record<string, string> = {
    fulfilled: 'Expédiée',
    partial: 'Partielle',
    restocked: 'Restockée',
    unfulfilled: 'Non expédiée',
    on_hold: 'En attente',
    scheduled: 'Planifiée',
    open: 'Ouverte',
  }
  return map[s] ?? raw
}

function formatOrderTotal(order: ShopifyOrder): string {
  const n = Number.parseFloat(order.total_price)
  if (Number.isNaN(n)) return `${order.total_price} ${order.currency}`
  try {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: order.currency || 'TND',
    }).format(n)
  } catch {
    return `${order.total_price} ${order.currency}`
  }
}

export function CodOrderDetailsSections({
  order,
  conf,
  fulfillmentSettings = null,
}: {
  order: ShopifyOrder
  conf: CodOrderConfirmation | undefined
  /** Permet d’afficher « Externe » vs « Fulfillment » selon les modes logistiques. */
  fulfillmentSettings?: FulfillmentAppSettings | null
}) {
  const codStatus: CodConfirmationStatus = conf?.status ?? 'pending'
  const shipLines = shopifyAddressLines(order.shipping_address)
  const billLines = shopifyAddressLines(order.billing_address ?? null)
  const addressesDiffer =
    billLines.length > 0 && billLines.join('\n') !== shipLines.join('\n')
  const email = order.email?.trim() || order.customer?.email?.trim() || null
  const utmSource = order.utmSource?.trim() || null
  const utmMedium = order.utmMedium?.trim() || null
  const utmCampaign = order.utmCampaign?.trim() || null
  const hasMarketingSource = !!(utmSource || utmMedium || utmCampaign)

  const activityTimeline = useMemo(() => mergeCodActivityOldestFirst(conf), [conf])

  return (
    <div className="space-y-5 text-sm">
      <section className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Commande Shopify
        </h3>
        <dl className="grid grid-cols-[minmax(6.25rem,auto)_1fr] gap-x-3 gap-y-1.5 text-xs">
          <dt className="text-muted-foreground">Nº</dt>
          <dd className="font-mono tabular-nums">{order.id}</dd>
          <dt className="text-muted-foreground">Créée</dt>
          <dd className="tabular-nums">{dtf.format(new Date(order.created_at))}</dd>
          <dt className="text-muted-foreground">Paiement</dt>
          <dd>{shopifyFinancialLabel(order.financial_status)}</dd>
          <dt className="text-muted-foreground">Préparation</dt>
          <dd>{shopifyFulfillmentLabel(order.fulfillment_status)}</dd>
          <dt className="text-muted-foreground">Entrepôt</dt>
          <dd className="font-medium">{formatOrderPreparationWarehouse(order)}</dd>
          <dt className="text-muted-foreground">Total</dt>
          <dd className="font-medium tabular-nums">{formatOrderTotal(order)}</dd>
          <dt className="text-muted-foreground">E-mail</dt>
          <dd className="min-w-0 break-all">{email ?? '—'}</dd>
        </dl>
      </section>

      {hasMarketingSource ? (
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Source marketing
          </h3>
          <dl className="grid grid-cols-[minmax(6.25rem,auto)_1fr] gap-x-3 gap-y-1.5 text-xs">
            {utmSource ? (
              <>
                <dt className="text-muted-foreground">Source</dt>
                <dd>{utmSource}</dd>
              </>
            ) : null}
            {utmMedium ? (
              <>
                <dt className="text-muted-foreground">Medium</dt>
                <dd>{utmMedium}</dd>
              </>
            ) : null}
            {utmCampaign ? (
              <>
                <dt className="text-muted-foreground">Campaign</dt>
                <dd className="break-all">{utmCampaign}</dd>
              </>
            ) : null}
          </dl>
        </section>
      ) : null}

      <section className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Adresse de livraison
        </h3>
        {shipLines.length > 0 ? (
          <address className="not-italic text-xs leading-relaxed text-foreground">
            {shipLines.map((line, i) => (
              <span key={i} className="block">
                {line}
              </span>
            ))}
          </address>
        ) : (
          <p className="text-xs text-muted-foreground">{formatShippingShort(order)}</p>
        )}
      </section>

      {addressesDiffer ? (
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Facturation
          </h3>
          <address className="not-italic text-xs leading-relaxed text-foreground">
            {billLines.map((line, i) => (
              <span key={i} className="block">
                {line}
              </span>
            ))}
          </address>
        </section>
      ) : null}

      <section className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Articles</h3>
        {order.line_items && order.line_items.length > 0 ? (
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <th className="px-2 py-1.5">Qté</th>
                  <th className="px-2 py-1.5">Produit</th>
                </tr>
              </thead>
              <tbody>
                {order.line_items.map((li) => (
                  <tr key={li.id} className="border-b border-border/60 last:border-0">
                    <td className="px-2 py-1.5 tabular-nums text-muted-foreground">{li.quantity}×</td>
                    <td className="px-2 py-1.5">{li.title}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Aucune ligne.</p>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Fiche COD</h3>
        <div className="space-y-2 rounded-lg border border-border/80 bg-muted/15 p-3 text-xs dark:bg-muted/10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">Statut</span>
            <Badge
              variant="secondary"
              className={cn(
                'border-0 px-1.5 py-0 text-[10px] font-normal leading-none',
                statusBadgeClass(codStatus),
              )}
            >
              {statusLabel(codStatus)}
            </Badge>
          </div>
          {codStatus === 'disqualified' || codStatus === 'cancelled' ? (
            <p>
              <span className="text-muted-foreground">Motif d’annulation : </span>
              {labelForDisqualReasonSlug(conf?.disqualifiedReasonSlug)}
            </p>
          ) : null}
          {conf?.deliveryType != null ? (
            <p>
              <span className="text-muted-foreground">Livraison (ERP) </span>
              {codDeliveryTypeUiLabel(conf.deliveryType, fulfillmentSettings, order.fulfillmentConfigType ?? conf?.fulfillmentConfigType)}
            </p>
          ) : null}
          {order.warehouseId?.trim() || order.warehouseName?.trim() ? (
            <p>
              <span className="text-muted-foreground">Entrepôt de préparation </span>
              {formatOrderPreparationWarehouse(order)}
            </p>
          ) : null}
          {conf?.scheduledCallAt ? (
            <p className="tabular-nums">
              <span className="text-muted-foreground">Rappel prévu </span>
              {dtf.format(new Date(conf.scheduledCallAt))}
            </p>
          ) : null}
          {conf?.customerName?.trim() ? (
            <p>
              <span className="text-muted-foreground">Nom (fiche) </span>
              {conf.customerName.trim()}
            </p>
          ) : null}
          {conf?.customerPhone?.trim() ? (
            <p>
              <span className="text-muted-foreground">Tél. (fiche) </span>
              {conf.customerPhone.trim()}
            </p>
          ) : null}
          {conf?.secondaryPhone?.trim() ? (
            <p>
              <span className="text-muted-foreground">Tél. secondaire </span>
              {conf.secondaryPhone.trim()}
            </p>
          ) : null}
          {conf?.addressLine2?.trim() ? (
            <p>
              <span className="text-muted-foreground">Compl. adresse </span>
              {conf.addressLine2.trim()}
            </p>
          ) : null}
          {conf?.notes?.trim() ? (
            <p className="whitespace-pre-wrap">
              <span className="text-muted-foreground">Notes </span>
              {conf.notes.trim()}
            </p>
          ) : null}
          {conf?.purchaseReason?.trim() ? (
            <p>
              <span className="text-muted-foreground">Motif d’achat </span>
              {conf.purchaseReason.trim()}
            </p>
          ) : null}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          <History className="size-3.5 shrink-0" aria-hidden />
          Historique (ERP)
        </h3>
        {!conf ? (
          <p className="text-xs text-muted-foreground">
            Aucune fiche COD pour cette commande — pas d’activité enregistrée dans l’ERP.
          </p>
        ) : (
          <div className="space-y-3 rounded-lg border border-border/80 bg-muted/10 p-3 text-xs dark:bg-muted/10">
            {activityTimeline.length > 0 ? (
              <ol className="relative m-0 list-none space-y-0 border-l border-border/90 pl-4">
                {activityTimeline.map((row, i) => (
                  <li
                    key={`${row.kind}-${row.at}-${i}`}
                    className="relative pb-3.5 pl-0 last:pb-0"
                  >
                    <span
                      className="absolute -left-[19px] top-1.5 size-2.5 rounded-full border-2 border-background bg-[#1F2937]/70 dark:border-card dark:bg-primary/80"
                      aria-hidden
                    />
                    {row.kind === 'status' ? (
                      <div>
                        <p className="font-medium text-foreground">
                          Statut : {statusLabelFromHistorySlug(row.status)}
                        </p>
                        <p className="mt-0.5 text-muted-foreground">
                          Par {row.byName} · {dtf.format(new Date(row.at))}
                        </p>
                      </div>
                    ) : (
                      <div>
                        <p className="font-medium text-foreground">Tentative d’appel (compteur)</p>
                        <p className="mt-0.5 text-muted-foreground">
                          Par {row.byName} · {dtf.format(new Date(row.at))}
                        </p>
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-muted-foreground">Aucun changement de statut ni appel enregistré pour l’instant.</p>
            )}
            <div className="space-y-1.5 border-t border-border/60 pt-2.5 text-[11px] text-muted-foreground">
              <p>
                Fiche créée :{' '}
                <span className="tabular-nums text-foreground/90">{dtf.format(new Date(conf.createdAt))}</span>
              </p>
              <p>
                Dernière mise à jour :{' '}
                <span className="tabular-nums text-foreground/90">{dtf.format(new Date(conf.updatedAt))}</span>
                {conf.updatedByName?.trim() ? (
                  <span className="text-foreground/90"> — {conf.updatedByName.trim()}</span>
                ) : null}
              </p>
              {typeof conf.callAttempts === 'number' && conf.callAttempts > 0 ? (
                <p>Tentatives d’appel (compteur ERP) : {conf.callAttempts}</p>
              ) : null}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
