import {
  packPickStatusesForView,
  type PackFulfillmentType,
  type PackPickOrder,
  type PackPickView,
  type PackStatus,
} from '@/lib/pack-pick-api'

/** Vue « Prêt à livrer » — choix livreur ou transporteur (interne + externe actifs). */
export function packPickRowEligibleForReadyDeliveryChoice(
  row: PackPickOrder,
  view: PackPickView,
): boolean {
  return view === 'ready' && row.status === 'PACKED'
}

/** Externe : sortie transporteur (vue En cours, statut prêt transporteur). */
export function packPickRowEligibleForCarrierDeparture(
  row: PackPickOrder,
  view: PackPickView,
): boolean {
  return (
    view === 'in-progress' &&
    row.status === 'READY_FOR_PICKUP' &&
    row.fulfillmentType === 'LIVRAISON_EXTERNE'
  )
}

/** Livraison interne, vue « Prêt à livrer » — éligible à l’assignation livreur. */
export function packPickRowEligibleForDriverAssign(
  row: PackPickOrder,
  view: PackPickView,
): boolean {
  return view === 'ready' && row.fulfillmentType === 'LIVRAISON_INTERNE'
}

/** Vue « En cours », statut assigné — éligible à « Sortie livreur ». */
export function packPickRowEligibleForOutForDelivery(
  row: PackPickOrder,
  view: PackPickView,
): boolean {
  return view === 'in-progress' && row.status === 'ASSIGNED'
}

export function packPickRowSelectable(
  row: PackPickOrder,
  view: PackPickView,
  multiDeliveryModes = false,
): boolean {
  if (view === 'to-pack') return true
  if (multiDeliveryModes && packPickRowEligibleForReadyDeliveryChoice(row, view)) {
    return true
  }
  if (packPickRowEligibleForDriverAssign(row, view)) return true
  if (packPickRowEligibleForCarrierDeparture(row, view)) return true
  return packPickRowEligibleForOutForDelivery(row, view)
}

export function packPickViewHasSelectionColumn(view: PackPickView): boolean {
  return view === 'to-pack' || view === 'ready' || view === 'in-progress'
}

export type PackPickFulfillmentFilter = 'all' | PackFulfillmentType

export type PackPickStatusFilter = 'all' | PackStatus

const STATUS_LABELS: Record<PackStatus, string> = {
  PENDING_PACK: 'À emballer',
  PACKED: 'Emballé',
  ASSIGNED: 'Assigné',
  OUT_FOR_DELIVERY: 'En livraison',
  DELIVERED: 'Livré',
  READY_FOR_PICKUP: 'Prêt transporteur',
  HANDED_TO_CARRIER: 'Remis transporteur',
  CANCELLED: 'Annulé',
}

const FULFILLMENT_LABELS: Record<PackFulfillmentType, string> = {
  LIVRAISON_INTERNE: 'Livraison interne',
  LIVRAISON_EXTERNE: 'Livraison externe',
  FULFILLMENT_CENTER: 'Fulfillment',
}

function lineItemsHaystack(raw: unknown): string {
  if (!Array.isArray(raw)) return ''
  return raw
    .map((item) => {
      const o = item as Record<string, unknown>
      return [o.title, o.name, o.sku].filter((v) => typeof v === 'string' && v.trim()).join(' ')
    })
    .join(' ')
}

function addressHaystack(raw: unknown): string {
  if (!raw || typeof raw !== 'object') return ''
  const o = raw as Record<string, unknown>
  return [o.address1, o.address2, o.city, o.province, o.zip, o.country, o.phone]
    .filter((v) => typeof v === 'string' && v.trim())
    .join(' ')
}

function orderDateYmd(iso: string | null | undefined): string {
  if (!iso?.trim()) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function packPickStatusFilterOptions(
  view: PackPickView,
): Array<{ value: PackPickStatusFilter; label: string }> {
  const statuses = packPickStatusesForView(view)
  if (statuses.length <= 1) return []
  return [
    { value: 'all', label: 'Tous' },
    ...statuses.map((s) => ({ value: s, label: STATUS_LABELS[s] })),
  ]
}

export function packPickStatusFilterTriggerLabel(
  view: PackPickView,
  filter: PackPickStatusFilter,
): string {
  if (filter === 'all') return 'Statut'
  const opts = packPickStatusFilterOptions(view)
  return opts.find((o) => o.value === filter)?.label ?? 'Statut'
}

export function packPickFulfillmentFilterTriggerLabel(filter: PackPickFulfillmentFilter): string {
  if (filter === 'all') return 'Livraison'
  return FULFILLMENT_LABELS[filter] ?? 'Livraison'
}

export { warehouseFilterTriggerLabel as packPickWarehouseFilterTriggerLabel } from '@/lib/warehouse-filter-label'

export function filterPackPickRows(
  rows: PackPickOrder[],
  opts: {
    searchQuery: string
    periodFrom: string
    periodTo: string
    fulfillmentFilter: PackPickFulfillmentFilter
    statusFilter: PackPickStatusFilter
  },
): PackPickOrder[] {
  const raw = opts.searchQuery.trim().toLowerCase()
  const tokens = raw ? raw.split(/\s+/).filter(Boolean) : []
  const from = opts.periodFrom.trim()
  const to = opts.periodTo.trim()

  return rows.filter((row) => {
    if (opts.fulfillmentFilter !== 'all' && row.fulfillmentType !== opts.fulfillmentFilter) {
      return false
    }
    if (opts.statusFilter !== 'all' && row.status !== opts.statusFilter) {
      return false
    }

    const ymd = orderDateYmd(row.order.firstSeenAt)
    if (from && ymd && ymd < from) return false
    if (to && ymd && ymd > to) return false

    if (tokens.length === 0) return true

    const hay = [
      row.order.sourceOrderNumber,
      row.order.sourceOrderId,
      row.order.customerName,
      row.order.customerPhone,
      row.codConfirmation?.customerName,
      row.codConfirmation?.customerPhone,
      row.codConfirmation?.secondaryPhone,
      row.trackingNumber,
      row.carrierName,
      row.assignedDriverName,
      row.warehouseName,
      row.order.shopDomain,
      lineItemsHaystack(row.order.lineItems),
      addressHaystack(row.order.shippingAddress),
      STATUS_LABELS[row.status],
      FULFILLMENT_LABELS[row.fulfillmentType],
    ]
      .filter(Boolean)
      .join('\n')
      .toLowerCase()

    return tokens.every((t) => hay.includes(t))
  })
}
