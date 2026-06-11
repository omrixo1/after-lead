import {
  academySuccessBgSoft,
  academySuccessBorderMid,
  academySuccessBorderStrong,
  academySuccessItemInteractive,
} from '@/lib/academy-ui'
import { codDeliveryTypeUiLabel } from '@/lib/cod-delivery-ui-labels'
import { COD_COLUMN_META, type CodColumnId } from '@/lib/cod-table-column-layout'
import type { FulfillmentAppSettings } from '@/lib/app-settings-api'
import type {
  CodConfirmationStatus,
  CodDeliveryType,
  CodInternalDeliveryStatus,
  CodOrderConfirmation,
  ShopifyOrder,
  ShopifyStore,
} from '@/lib/shopify-api'
import { phoneFromOrder } from '@/lib/shopify-api'
import { cn } from '@/lib/utils'
import { markOptions } from './cod-settings-ui'

export const dtf = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' })

export function padTimePart(n: number): string {
  return String(n).padStart(2, '0')
}

/** Valeur pour `<input type="datetime-local" />` interprétée en fuseau local. */
export function toDatetimeLocalValue(d: Date): string {
  return `${d.getFullYear()}-${padTimePart(d.getMonth() + 1)}-${padTimePart(d.getDate())}T${padTimePart(d.getHours())}:${padTimePart(d.getMinutes())}`
}

export function defaultScheduleDatetimeLocal(): string {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  d.setHours(10, 0, 0, 0)
  return toDatetimeLocalValue(d)
}

export function parseCodCallHistory(
  raw: CodOrderConfirmation['callHistory'],
): { at: string; byName: string }[] {
  const hist: { at: string; byName: string }[] = []
  if (!Array.isArray(raw)) return hist
  for (const e of raw) {
    if (e && typeof e === 'object' && typeof (e as { at?: unknown }).at === 'string') {
      const o = e as { at: string; byName?: unknown }
      hist.push({
        at: o.at,
        byName:
          typeof o.byName === 'string' && o.byName.trim() !== '' ? o.byName : '—',
      })
    }
  }
  return hist
}

export function parseCodStatusHistory(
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
        byName:
          typeof o.byName === 'string' && o.byName.trim() !== '' ? o.byName : '—',
        status: o.status,
      })
    }
  }
  return out
}

/** Statuts + tentatives d’appel (même statut, nouveau bump) — le plus récent d’abord. */
export type CodActivityPopoverRow =
  | { kind: 'status'; at: string; byName: string; status: string }
  | { kind: 'call'; at: string; byName: string }

export function mergeCodActivityNewestFirst(conf: CodOrderConfirmation | undefined): CodActivityPopoverRow[] {
  if (!conf) return []
  const rows: CodActivityPopoverRow[] = []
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
  /** Même requête : ligne « tentative » redondante si un statut existe déjà au même instant. */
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


/** Statut logistique interne (file Préparation). */
export function internalDeliveryPipelineLabel(
  s: CodInternalDeliveryStatus | null | undefined,
): string {
  const v = s ?? 'pending'
  if (v === 'pending') return 'À préparer'
  if (v === 'scheduled') return 'Livraison planifiée'
  if (v === 'out_for_delivery') return 'En route'
  if (v === 'delivered') return 'Livré'
  if (v === 'failed') return 'Échec'
  return v
}

/** Bouton Confirmer : masqué une fois la commande confirmée ou annulée côté COD. */
export function canShowCodConfirmButton(status: CodConfirmationStatus): boolean {
  return (
    status !== 'confirmed' &&
    status !== 'cancelled' &&
    status !== 'returned' &&
    status !== 'shipped'
  )
}

export function statusLabel(status: CodConfirmationStatus): string {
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
  if (status === 'returned') return 'Retour'
  if (status === 'shipped') return 'Expédié'
  return 'Pas de réponse'
}

export function statusLabelFromHistorySlug(raw: string): string {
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
    'returned',
    'shipped',
  ]
  if (known.includes(s as CodConfirmationStatus)) {
    return statusLabel(s as CodConfirmationStatus)
  }
  return s
}

/** File Préparation : badge pipeline interne seulement après confirmation COD. */
export function codShowsInternalDeliveryPipeline(
  codStatus: CodConfirmationStatus | null | undefined,
): boolean {
  return codStatus === 'confirmed' || codStatus === 'shipped' || codStatus === 'returned'
}

/** Livraison externe (transporteur) — pas FC. */
export function isExternalCarrierPipeline(
  orderFulfillmentConfigType?: string | null,
  orderExecutionFulfillmentType?: string | null,
): boolean {
  return (
    orderExecutionFulfillmentType === 'LIVRAISON_EXTERNE' ||
    orderFulfillmentConfigType === 'LIVRAISON_EXTERNE'
  )
}

/** Colis remis au transporteur depuis Pack & Pick (`handToCarrier` → ERP SHIPPED). */
export function externalHandedToCarrier(erpOrderStatus?: string | null): boolean {
  return erpOrderStatus === 'SHIPPED'
}

export function deliveryStatusBadgeClass(
  deliveryType: CodDeliveryType | null | undefined,
  internalStatus: CodInternalDeliveryStatus | null | undefined,
  codStatus?: CodConfirmationStatus | null,
  opts?: {
    erpOrderStatus?: string | null
    orderFulfillmentConfigType?: string | null
    orderExecutionFulfillmentType?: string | null
  },
): string {
  if (deliveryType === 'shipper') {
    if (
      isExternalCarrierPipeline(
        opts?.orderFulfillmentConfigType,
        opts?.orderExecutionFulfillmentType,
      ) &&
      !externalHandedToCarrier(opts?.erpOrderStatus) &&
      codShowsInternalDeliveryPipeline(codStatus)
    ) {
      return 'bg-amber-100 text-amber-950 dark:bg-amber-950/35 dark:text-amber-100'
    }
    return 'bg-sky-100 text-sky-900 dark:bg-sky-950/35 dark:text-sky-100'
  }
  if (deliveryType !== 'internal') {
    return 'bg-slate-100 text-slate-700 dark:bg-muted dark:text-muted-foreground'
  }
  if (!codShowsInternalDeliveryPipeline(codStatus)) {
    return 'bg-slate-100 text-slate-700 dark:bg-muted dark:text-muted-foreground'
  }
  const s = internalStatus ?? 'pending'
  if (s === 'delivered') return academySuccessBgSoft
  if (s === 'scheduled') return 'bg-violet-100 text-violet-900 dark:bg-violet-950/35 dark:text-violet-100'
  if (s === 'out_for_delivery') return 'bg-blue-100 text-blue-900 dark:bg-blue-950/35 dark:text-blue-100'
  if (s === 'returned') return 'bg-orange-100 text-orange-900 dark:bg-orange-950/35 dark:text-orange-100'
  if (s === 'cancelled' || s === 'failed') return 'bg-rose-100 text-rose-900 dark:bg-rose-950/35 dark:text-rose-100'
  return 'bg-amber-100 text-amber-950 dark:bg-amber-950/35 dark:text-amber-100'
}

export function deliveryStatusLabel(
  deliveryType: CodDeliveryType | null | undefined,
  internalStatus: CodInternalDeliveryStatus | null | undefined,
  fulfillmentSettings: FulfillmentAppSettings | null,
  orderFulfillmentConfigType?: string | null,
  codStatus?: CodConfirmationStatus | null,
  opts?: {
    erpOrderStatus?: string | null
    orderExecutionFulfillmentType?: string | null
  },
): string {
  if (deliveryType === 'internal') {
    if (!codShowsInternalDeliveryPipeline(codStatus)) return '—'
    return internalDeliveryPipelineLabel(internalStatus)
  }
  if (deliveryType === 'shipper') {
    if (
      isExternalCarrierPipeline(
        orderFulfillmentConfigType,
        opts?.orderExecutionFulfillmentType,
      )
    ) {
      if (externalHandedToCarrier(opts?.erpOrderStatus)) {
        return 'Chez transporteur'
      }
      if (codShowsInternalDeliveryPipeline(codStatus)) {
        return 'À préparer'
      }
      return '—'
    }
    if (codStatus === 'shipped') {
      return 'Expédié'
    }
    return codDeliveryTypeUiLabel(
      deliveryType,
      fulfillmentSettings,
      orderFulfillmentConfigType,
      opts?.orderExecutionFulfillmentType,
    )
  }
  return '—'
}

export function optionToneClass(status: string): string {
  if (status === 'shipped')
    return 'border-sky-300/90 bg-sky-100/95 text-sky-950 dark:border-sky-900/55 dark:bg-sky-950/45 dark:text-sky-50'
  if (status === 'confirmed') return academySuccessBorderStrong
  if (status === 'called') return academySuccessBorderMid
  if (status === 'callback_scheduled')
    return 'border-violet-200/90 bg-violet-200/85 text-violet-950 dark:border-violet-900/50 dark:bg-violet-950/45 dark:text-violet-100'
  if (status === 'unreachable' || status === 'busy')
    return 'border-amber-200/90 bg-amber-200/85 text-amber-950 dark:border-amber-900/55 dark:bg-amber-950/45 dark:text-amber-100'
  if (status === 'wrong_number' || status === 'disqualified')
    return 'border-rose-200/90 bg-rose-200/85 text-rose-950 dark:border-rose-900/55 dark:bg-rose-950/45 dark:text-rose-100'
  if (status === 'returned')
    return 'border-orange-200/90 bg-orange-100/95 text-orange-950 dark:border-orange-900/50 dark:bg-orange-950/45 dark:text-orange-50'
  if (status === 'cancelled')
    return 'border-rose-200/90 bg-rose-200/85 text-rose-950 dark:border-rose-900/50 dark:bg-rose-950/45 dark:text-rose-100'
  if (status === 'other')
    return 'border-sky-200/90 bg-sky-200/85 text-sky-950 dark:border-sky-900/55 dark:bg-sky-950/45 dark:text-sky-100'
  if (status === 'duplicate')
    return 'border-red-200/90 bg-red-200/85 text-red-950 dark:border-red-900/55 dark:bg-red-950/45 dark:text-red-100'
  return 'border-slate-200/90 bg-slate-200/85 text-slate-800 hover:bg-slate-200 dark:border-zinc-600 dark:bg-zinc-800/75 dark:text-zinc-100 dark:hover:bg-zinc-700/80'
}

export function deliveryMenuToneClass(
  d: CodDeliveryType | null,
  opts?: { fulfillmentCenter?: boolean },
): string {
  if (d == null) {
    return 'border-slate-200/80 bg-slate-100/90 text-slate-600 dark:border-border dark:bg-muted/50 dark:text-muted-foreground'
  }
  if (d === 'internal') {
    return 'border-violet-200/80 bg-violet-50/90 text-violet-950 hover:bg-violet-100 dark:border-violet-900/50 dark:bg-violet-950/40 dark:text-violet-100'
  }
  if (opts?.fulfillmentCenter) {
    return 'border-blue-200/80 bg-blue-50/90 text-blue-950 hover:bg-blue-100 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-100'
  }
  if (d === 'shipper') {
    return 'border-sky-200/80 bg-sky-50/90 text-sky-950 hover:bg-sky-100 dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-100'
  }
  return 'border-slate-200/80 bg-slate-50/90 text-slate-700 hover:bg-slate-100 dark:border-border dark:bg-muted/60 dark:text-foreground'
}

export function optionItemToneClass(status: string): string {
  if (status === 'called') return academySuccessItemInteractive
  if (status === 'callback_scheduled')
    return 'border-violet-200/80 bg-violet-200/70 text-violet-950 hover:bg-violet-200 dark:border-violet-900/45 dark:bg-violet-950/40 dark:text-violet-100 dark:hover:bg-violet-950/55'
  if (status === 'unreachable' || status === 'busy')
    return 'border-amber-200/80 bg-amber-200/70 text-amber-950 hover:bg-amber-200 dark:border-amber-900/45 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-950/55'
  if (status === 'wrong_number' || status === 'disqualified')
    return 'border-rose-200/80 bg-rose-200/70 text-rose-950 hover:bg-rose-200 dark:border-rose-900/45 dark:bg-rose-950/40 dark:text-rose-100 dark:hover:bg-rose-950/55'
  if (status === 'other')
    return 'border-sky-200/80 bg-sky-200/70 text-sky-950 hover:bg-sky-200 dark:border-sky-900/45 dark:bg-sky-950/40 dark:text-sky-100 dark:hover:bg-sky-950/55'
  if (status === 'duplicate')
    return 'border-red-200/80 bg-red-200/70 text-red-950 hover:bg-red-200 dark:border-red-900/45 dark:bg-red-950/40 dark:text-red-100 dark:hover:bg-red-950/55'
  return 'border-slate-200/80 bg-slate-200/70 text-slate-800 hover:bg-slate-200 dark:border-zinc-600 dark:bg-zinc-800/60 dark:text-zinc-100 dark:hover:bg-zinc-700/75'
}

export function orderedProductLabel(order: ShopifyOrder): string {
  if (!order.line_items || order.line_items.length === 0) return '—'
  const firstRaw = order.line_items[0]?.title?.trim() || 'Produit'
  const extra = order.line_items.length - 1
  return extra > 0 ? `${firstRaw} +${extra}` : firstRaw
}

export function orderSourceLabel(order: ShopifyOrder): string {
  const s = order.manual_source_label?.trim()
  if (s) return s
  // Shopify checkout orders don't carry manual_source_label; COD table mirrors Sales → Orders column.
  if (order.id > 0) return 'Shopify'
  return 'Manuel'
}

export function formatOrderTotal(order: ShopifyOrder): string {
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

/** Montant tableau COD : nombre uniquement (devise indiquée dans l’en-tête de colonne). */
export function formatOrderTotalAmountOnly(order: ShopifyOrder): string {
  const n = Number.parseFloat(order.total_price)
  if (Number.isNaN(n)) return order.total_price
  try {
    return new Intl.NumberFormat('fr-FR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 3,
    }).format(n)
  } catch {
    return order.total_price
  }
}

export function orderLineItemsTotalQty(order: ShopifyOrder): number {
  if (!order.line_items?.length) return 0
  return order.line_items.reduce((sum, li) => sum + (Number(li.quantity) || 0), 0)
}

export type CodStatusFilter = 'all' | CodConfirmationStatus

export const COD_STATUS_FILTER_VALUES: CodStatusFilter[] = [
  'all',
  'pending',
  ...markOptions.map((o) => o.value),
  'confirmed',
  'cancelled',
  'no_answer',
  'returned',
  'shipped',
]

/** Libellés filtres toolbar — « planifier » explicite pour le rappel planifié (statut `callback_scheduled`). */
export function codStatusFilterOptionLabel(value: CodStatusFilter): string {
  if (value === 'all') return 'Tous les statuts'
  if (value === 'callback_scheduled') return 'Rappel à planifier'
  return statusLabel(value)
}

export function codStatusFilterTriggerLabel(value: CodStatusFilter): string {
  if (value === 'all') return 'Statut'
  if (value === 'callback_scheduled') return 'À planifier'
  return statusLabel(value)
}

export type FinancialFilter = 'all' | 'pending' | 'authorized'
export type CodPaymentFilter = 'all' | 'cod' | 'prepaid'

export function financialFilterLabel(value: FinancialFilter): string {
  if (value === 'all') return 'Paiement'
  if (value === 'pending') return 'Paiement en attente'
  return 'Paiement autorisé'
}

export function codPaymentFilterLabel(value: CodPaymentFilter): string {
  if (value === 'cod') return 'COD'
  if (value === 'prepaid') return 'Prépayé'
  return 'Tous'
}

export function formatPhoneForTable(raw: string): { href: string; prefix: string | null; number: string } | null {
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '—') return null
  const digits = trimmed.replace(/\D/g, '')
  if (!digits) return null
  if (digits.startsWith('216') && digits.length >= 11) {
    const national = digits.slice(3, 11)
    return {
      href: `tel:+216${national}`,
      prefix: '+216',
      number: `${national.slice(0, 2)} ${national.slice(2, 5)} ${national.slice(5, 8)}`,
    }
  }
  return {
    href: `tel:${trimmed.replace(/\s/g, '')}`,
    prefix: null,
    number: trimmed,
  }
}

/** Même source que la colonne « Téléphone » du tableau COD. */
export function codRowEffectivePhoneRaw(order: ShopifyOrder, conf: CodOrderConfirmation | undefined): string {
  return conf?.customerPhone?.trim() || phoneFromOrder(order)
}

/** Numéro exploitable pour un lien `tel:` — sinon pas d’« Appelé » ni de « Confirmer » depuis le tableau. */
export function codRowHasDialablePhone(order: ShopifyOrder, conf: CodOrderConfirmation | undefined): boolean {
  return formatPhoneForTable(codRowEffectivePhoneRaw(order, conf)) !== null
}

export const COD_SKELETON_KIND: Record<
  CodColumnId,
  'short' | 'medium' | 'long' | 'badge' | 'icon' | 'money' | 'date'
> = {
  order: 'short',
  orderTotal: 'money',
  qty: 'short',
  client: 'long',
  source: 'medium',
  call: 'medium',
  confirm: 'short',
  attempts: 'short',
  phone: 'short',
  product: 'long',
  delivery: 'medium',
  created: 'date',
  status: 'badge',
  details: 'icon',
}

export function isCodColumnId(raw: string): raw is CodColumnId {
  return raw in COD_COLUMN_META
}

/** Match header label edge with cell text (tabular columns right-aligned). */
export function codColumnTextAlign(colId: CodColumnId): 'left' | 'right' | 'center' {
  switch (colId) {
    case 'confirm':
      return 'center'
    case 'orderTotal':
    case 'qty':
    case 'attempts':
    case 'phone':
    case 'created':
    case 'status':
      return 'right'
    case 'details':
      return 'center'
    default:
      return 'left'
  }
}

/** Single source of truth for confirmation toolbar controls (a11y + visual consistency). */
export const COD_TOOLBAR_LABEL = 'Confirmation — boutique, filtres et actions'

export const COD_TOOLBAR_MENU_CONTENT_CLASS =
  'max-h-[min(420px,calc(100vh-8rem))] overflow-y-auto rounded-xl border border-slate-200/80 bg-white/95 p-1.5 text-popover-foreground shadow-xl backdrop-blur-sm dark:border-border dark:bg-popover dark:shadow-2xl'

export function codToolbarFilterPillClass(active: boolean): string {
  return cn(
    'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-left text-sm font-medium leading-none shadow-xs outline-none transition-all duration-200',
    'border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#1F2937]/25 hover:shadow-sm',
    'focus-visible:border-[#1F2937]/35 focus-visible:ring-2 focus-visible:ring-[#1F2937]/20',
    'dark:border-border dark:bg-card dark:text-foreground dark:hover:border-primary/30',
    active && 'border-[#1F2937]/30 bg-[#1F2937]/[0.06]',
  )
}

export function codToolbarShopTriggerClass(disabled: boolean): string {
  return cn(
    'inline-flex h-9 min-w-[180px] max-w-[260px] items-center justify-between gap-1.5 rounded-lg border px-2.5 text-left text-sm font-medium leading-none shadow-xs outline-none transition-all duration-200',
    'border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#1F2937]/25 hover:shadow-sm',
    'focus-visible:border-[#1F2937]/35 focus-visible:ring-2 focus-visible:ring-[#1F2937]/20',
    'dark:border-border dark:bg-card dark:text-foreground dark:hover:border-primary/30',
    disabled && 'pointer-events-none opacity-50',
  )
}

export function visiblePageItems(
  totalPages: number,
  currentZeroBased: number,
  /** Au-delà de ce seuil, on affiche 1 … fenêtre … dernière (sinon toutes les pages). */
  compactThreshold = 6,
): Array<number | 'ellipsis'> {
  if (totalPages <= 0) return []
  if (totalPages <= compactThreshold) {
    return Array.from({ length: totalPages }, (_, i) => i + 1)
  }
  const current = currentZeroBased + 1
  const pages = new Set<number>([1, totalPages])
  for (let d = -2; d <= 2; d += 1) {
    const p = current + d
    if (p >= 1 && p <= totalPages) pages.add(p)
  }
  const sorted = [...pages].sort((a, b) => a - b)
  const out: Array<number | 'ellipsis'> = []
  for (let i = 0; i < sorted.length; i += 1) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) out.push('ellipsis')
    out.push(sorted[i])
  }
  return out
}

export function codShopDisplayLabel(domain: string | null, list: ShopifyStore[]): string {
  if (!domain) return 'Choisir…'
  const row = list.find((s) => s.shopDomain === domain)
  if (!row) return 'Choisir…'
  return row.storeName?.trim() || row.shopDomain.split('.')[0]
}
