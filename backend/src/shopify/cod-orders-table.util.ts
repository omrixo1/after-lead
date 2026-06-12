import { COD_DISQUALIFICATION_REASON_PRESETS } from '../app-settings/cod-disqualification-reason-presets'

/** Sous-ensemble des champs Shopify utilisés par la recherche / tri COD table. */
export type CodTableShopifyOrder = {
  id: number
  name: string
  email?: string | null
  financial_status: string | null
  fulfillment_status?: string | null
  total_price: string
  currency: string
  created_at: string
  customer?: {
    first_name?: string | null
    last_name?: string | null
    email?: string | null
  } | null
  shipping_address?: { phone?: string | null } | null
  billing_address?: { phone?: string | null } | null
  line_items: { title: string }[]
  /** Source saisie (commande manuelle ex. Instagram). */
  manual_source_label?: string | null
}

/** Aligné sur la colonne recherche du frontend (CodConfirmationsPage). */
const STATUS_LABELS: Record<string, string> = {
  pending: 'En attente',
  called: 'Appelé',
  callback_scheduled: 'Rappel planifié',
  unreachable: 'Injoignable',
  busy: 'Occupé',
  wrong_number: 'Mauvais numéro',
  other: 'Autre',
  disqualified: 'Annulée',
  duplicate: 'Doublon',
  confirmed: 'Confirmé',
  cancelled: 'Annulé',
  no_answer: 'Pas de réponse',
}

function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status
}

function deliveryTypeLabel(d: string | null | undefined): string {
  if (d === 'internal') return 'Interne'
  if (d === 'shipper') return 'Fulfillment'
  return '—'
}

function disqualReasonLabel(slug: string | null | undefined): string {
  if (!slug?.trim()) return '—'
  const p = COD_DISQUALIFICATION_REASON_PRESETS.find((x) => x.slug === slug)
  return p?.label ?? slug
}

function customerLabel(order: CodTableShopifyOrder): string {
  const c = order.customer
  if (c) {
    const n = [c.first_name, c.last_name].filter(Boolean).join(' ')
    if (n) return n
    if (c.email) return c.email
  }
  return order.email ?? '—'
}

function phoneFromOrder(order: CodTableShopifyOrder): string {
  return (
    order.shipping_address?.phone ||
    order.billing_address?.phone ||
    '—'
  )
}

/** ISO 4217 — évite RangeError si Shopify renvoie une devise corrompue. */
function safeCurrencyCode(raw: string | null | undefined): string {
  const c = (raw ?? '').trim().toUpperCase()
  return /^[A-Z]{3}$/.test(c) ? c : 'TND'
}

function formatOrderTotal(order: CodTableShopifyOrder): string {
  const n = Number.parseFloat(order.total_price)
  if (Number.isNaN(n)) return `${order.total_price} ${order.currency}`
  try {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: safeCurrencyCode(order.currency ?? undefined),
    }).format(n)
  } catch {
    return `${order.total_price} ${order.currency}`
  }
}

const dtf = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'short',
  timeStyle: 'short',
})

function safeFormatConfScheduledAt(conf: ConfLite | undefined): string {
  const d = conf?.scheduledCallAt
  if (!d || !(d instanceof Date) || Number.isNaN(d.getTime())) return ''
  try {
    return dtf.format(d)
  } catch {
    return ''
  }
}

export type ConfLite = {
  status: string
  deliveryType: string | null
  notes: string | null
  customerName: string | null
  customerPhone: string | null
  secondaryPhone: string | null
  addressLine2: string | null
  scheduledCallAt: Date | null
  disqualifiedReasonSlug: string | null
}

function isSameLocalCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export function orderMatchesCodSearch(
  order: CodTableShopifyOrder,
  query: string,
  conf: ConfLite | undefined,
): boolean {
  const raw = query.trim().toLowerCase()
  if (!raw) return true
  const tokens = raw.split(/\s+/).filter(Boolean)
  const status = conf?.status ?? 'pending'
  const chunks: string[] = [
    order.name,
    String(order.id),
    formatOrderTotal(order),
    order.total_price ?? '',
    customerLabel(order),
    (order.manual_source_label ?? '').trim(),
    order.email ?? '',
    phoneFromOrder(order),
    phoneFromOrder(order).replace(/\s+/g, ''),
    statusLabel(status),
    deliveryTypeLabel(conf?.deliveryType),
    conf?.notes ?? '',
    conf?.customerName ?? '',
    conf?.customerPhone ?? '',
    conf?.secondaryPhone ?? '',
    conf?.addressLine2 ?? '',
    safeFormatConfScheduledAt(conf),
    disqualReasonLabel(conf?.disqualifiedReasonSlug),
  ]
  for (const li of order.line_items ?? []) {
    if (li.title) chunks.push(li.title)
  }
  const hay = chunks.join('\n').toLowerCase()
  return tokens.every((t) => hay.includes(t))
}

export function orderInCreatedRange(
  order: CodTableShopifyOrder,
  createdAtMin?: string,
  createdAtMax?: string,
): boolean {
  const t = new Date(order.created_at).getTime()
  if (Number.isNaN(t)) return false
  if (createdAtMin?.trim()) {
    const minT = new Date(createdAtMin.trim()).getTime()
    if (!Number.isNaN(minT) && t < minT) return false
  }
  if (createdAtMax?.trim()) {
    const maxT = new Date(createdAtMax.trim()).getTime()
    if (!Number.isNaN(maxT) && t > maxT) return false
  }
  return true
}

export function matchesFinancialFilter(
  order: CodTableShopifyOrder,
  financial: 'all' | 'pending' | 'authorized',
): boolean {
  if (financial === 'all') return true
  return (order.financial_status || '').toLowerCase() === financial
}

export function codCandidate(order: CodTableShopifyOrder): boolean {
  const s = (order.financial_status || '').toLowerCase()
  return s === 'pending' || s === 'authorized'
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000

/** Strip spaces/dashes and leading +216 / 00216 for duplicate-phone comparison. */
export function normalizeCodPhone1ForDoublon(
  raw: string | null | undefined,
): string {
  if (!raw?.trim()) return ''
  let s = raw.replace(/[\s\-\u00A0]/g, '')
  if (s.startsWith('00216')) s = s.slice(5)
  else if (s.startsWith('+216')) s = s.slice(4)
  return s
}

/** Téléphone principal COD : `customerPhone` de la conf, sinon livraison puis facturation. */
export function codOrderPrimaryPhone1(
  order: CodTableShopifyOrder,
  conf: ConfLite | undefined,
): string {
  const fromConf = conf?.customerPhone?.trim()
  if (fromConf) return fromConf
  return (
    order.shipping_address?.phone?.trim() ||
    order.billing_address?.phone?.trim() ||
    ''
  )
}

/**
 * Autre commande à ignorer comme « partenaire » doublon (annulé, doublon déjà qualifié,
 * retour / remboursement côté Shopify).
 */
export function orderExcludedFromCodDoublonMatch(
  order: CodTableShopifyOrder,
  conf: ConfLite | undefined,
): boolean {
  const st = conf?.status ?? 'pending'
  if (st === 'cancelled' || st === 'duplicate') return true
  const fs = (order.financial_status || '').toLowerCase()
  if (
    fs === 'refunded' ||
    fs === 'voided' ||
    fs === 'partially_refunded'
  ) {
    return true
  }
  const ff = (order.fulfillment_status || '').toLowerCase()
  if (ff === 'restocked') return true
  return false
}

type DoublonScanItem = {
  id: number
  norm: string
  t: number
  excluded: boolean
}

/**
 * Pour chaque commande : existe-t-il une autre commande (≠ id) avec le même phone1
 * normalisé, non exclue, créée dans les 7 derniers jours (à partir de `nowMs`) ?
 */
export function computeCodOrderDoublonFlags(
  orders: CodTableShopifyOrder[],
  confByOrderId: Map<string, ConfLite>,
  nowMs: number = Date.now(),
): Map<number, boolean> {
  const out = new Map<number, boolean>()
  for (const o of orders) {
    out.set(o.id, false)
  }
  const windowStart = nowMs - SEVEN_DAYS_MS
  const items: DoublonScanItem[] = orders.map((o) => {
    const conf = confByOrderId.get(String(o.id))
    const rawPhone = codOrderPrimaryPhone1(o, conf)
    const norm = normalizeCodPhone1ForDoublon(rawPhone)
    const t = new Date(o.created_at).getTime()
    return {
      id: o.id,
      norm,
      t: Number.isNaN(t) ? 0 : t,
      excluded: orderExcludedFromCodDoublonMatch(o, conf),
    }
  })

  for (let i = 0; i < items.length; i++) {
    const a = items[i]
    if (!a.norm) continue
    for (let j = 0; j < items.length; j++) {
      if (i === j) continue
      const b = items[j]
      if (a.norm !== b.norm) continue
      if (b.excluded) continue
      if (b.t < windowStart || b.t > nowMs) continue
      out.set(a.id, true)
      break
    }
  }
  return out
}

function scheduledCallAtToTimeMs(
  raw: Date | string | number | null | undefined,
): number {
  if (raw == null) return 0
  if (raw instanceof Date) {
    const t = raw.getTime()
    return Number.isNaN(t) ? 0 : t
  }
  if (typeof raw === 'string' || typeof raw === 'number') {
    const t = new Date(raw).getTime()
    return Number.isNaN(t) ? 0 : t
  }
  return 0
}

export function isCodCallbackPlannedForToday(
  order: CodTableShopifyOrder,
  confByOrderId: Map<string, ConfLite>,
  now: Date = new Date(),
): boolean {
  const conf = confByOrderId.get(String(order.id))
  if (conf?.status !== 'callback_scheduled' || !conf.scheduledCallAt) return false
  const whenMs = scheduledCallAtToTimeMs(conf.scheduledCallAt)
  if (!whenMs) return false
  return isSameLocalCalendarDay(new Date(whenMs), now)
}

/**
 * Ordre total stable pour la table COD (aligné frontend) :
 * 1) rappels planifiés aujourd’hui (scheduledCallAt croissant),
 * 2) puis created_at décroissant,
 * 3) tiebreaker id (lexicographique sur String(id)).
 */
export function compareCodTableOrders(
  a: CodTableShopifyOrder,
  b: CodTableShopifyOrder,
  confByOrderId: Map<string, ConfLite>,
  now: Date = new Date(),
): number {
  const aToday = isCodCallbackPlannedForToday(a, confByOrderId, now)
  const bToday = isCodCallbackPlannedForToday(b, confByOrderId, now)
  if (aToday && !bToday) return -1
  if (!aToday && bToday) return 1
  if (aToday && bToday) {
    const ta = scheduledCallAtToTimeMs(
      confByOrderId.get(String(a.id))?.scheduledCallAt,
    )
    const tb = scheduledCallAtToTimeMs(
      confByOrderId.get(String(b.id))?.scheduledCallAt,
    )
    if (ta !== tb) return ta - tb
  } else {
    const ta = new Date(a.created_at).getTime()
    const tb = new Date(b.created_at).getTime()
    const aMs = Number.isNaN(ta) ? 0 : ta
    const bMs = Number.isNaN(tb) ? 0 : tb
    if (aMs !== bMs) return bMs - aMs
  }
  return String(a.id).localeCompare(String(b.id))
}

export function sortCodOrdersLikeFrontend(
  orders: CodTableShopifyOrder[],
  confByOrderId: Map<string, ConfLite>,
  now: Date = new Date(),
): CodTableShopifyOrder[] {
  return [...orders].sort((a, b) =>
    compareCodTableOrders(a, b, confByOrderId, now),
  )
}
