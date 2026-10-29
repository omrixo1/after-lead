import type { MembershipRole } from '@/auth/types'
import type { OrderStatusApi } from '@/lib/orders-api'

/** Statuts UI alignés OrdersRichPage. */
export type OrderUiStatus =
  | 'pending'
  | 'confirmed'
  | 'fulfillment'
  | 'stock'
  | 'packing'
  | 'ready'
  | 'rescheduled'
  | 'shipped'
  | 'delivering'
  | 'deliveryFailed'
  | 'delivered'
  | 'paid'
  | 'cancelled'
  | 'returnPending'
  | 'returnReceived'
  | 'unreachable'
  | 'storePickup'
  | 'returnRequested'
  | 'exchangeRequested'
  | 'returnQc'
  | 'onHold'
  | 'partiallyDelivered'
  | 'lost'

export type OrderActionId =
  | 'view'
  | 'open_call_queue'
  | 'confirm'
  | 'postpone'
  | 'cancel'
  | 'mark_unreachable'
  | 'call'
  | 'whatsapp'
  | 'send_packing'
  | 'send_shipper'
  | 'cancel_shipper'
  | 'change_warehouse'
  | 'reprint'
  | 'cancel_shipment'
  | 'add_manifest'
  | 'identify'
  | 'open_delivery_retry'
  | 'receive_return'
  | 'reactivate'
  | 'delete'
  | 'mark_store_pickup'
  | 'mark_delivered'
  | 'request_return'
  | 'request_exchange'
  | 'accept_exchange'
  | 'withdraw_request'
  | 'start_return'

export type OrderActionDialog =
  | 'confirm'
  | 'reason'
  | 'postpone'
  | 'warehouse'
  | 'delete'
  | 'cancel_shipment'

export type OrderActionIcon =
  | 'eye'
  | 'phone'
  | 'message'
  | 'check'
  | 'clock'
  | 'x'
  | 'package'
  | 'warehouse'
  | 'printer'
  | 'truck'
  | 'scan'
  | 'rotate'
  | 'trash'
  | 'map'

export type OrderAction = {
  id: OrderActionId
  label: string
  icon: OrderActionIcon
  primary?: boolean
  destructive?: boolean
  needsDialog?: OrderActionDialog
  /** Transition manuelle API — jamais PACKING / READY_TO_SHIP / SHIPPED / AWAITING_STOCK. */
  toStatus?: OrderStatusApi
}

export type OrderActionContext = {
  status: OrderUiStatus
  source?: string | null
  phone?: string | null
  /** Présent si déjà sync transporteur / expédiée. */
  shipmentSyncedAt?: string | null
  printCount?: number
  fulfillmentProvider?: string | null
}

const CONFIRMATION_PHONE_STAGES: OrderUiStatus[] = [
  'pending',
  'rescheduled',
  'unreachable',
  'deliveryFailed',
]

const LOGISTICS_FROM: OrderUiStatus[] = [
  'fulfillment',
  'packing',
  'ready',
  'shipped',
  'delivering',
  'deliveryFailed',
  'delivered',
  'paid',
  'returnPending',
  'returnReceived',
]

const PRE_SHIP: OrderUiStatus[] = [
  'pending',
  'confirmed',
  'stock',
  'packing',
  'ready',
  'rescheduled',
  'unreachable',
]

const POST_SHIP: OrderUiStatus[] = [
  'shipped',
  'delivering',
  'deliveryFailed',
  'delivered',
  'paid',
  'returnPending',
  'returnReceived',
]

/** Actions « de stage » affichables dans le dropdown pastille (hors view/call/wa/identify). */
const PILL_ACTION_IDS = new Set<OrderActionId>([
  'open_call_queue',
  'confirm',
  'postpone',
  'cancel',
  'mark_unreachable',
  'send_packing',
  'send_shipper',
  'cancel_shipper',
  'change_warehouse',
  'reprint',
  'cancel_shipment',
  'add_manifest',
  'open_delivery_retry',
  'receive_return',
  'reactivate',
  'mark_store_pickup',
  'mark_delivered',
  'request_return',
  'request_exchange',
  'accept_exchange',
  'withdraw_request',
  'start_return',
])

function isManager(role: MembershipRole | null | undefined): boolean {
  return role === 'OWNER' || role === 'TENANT_ADMIN'
}

function isManualSource(source?: string | null): boolean {
  const s = (source ?? '').toLowerCase().trim()
  return s === 'manual' || s === 'test' || s === 'manual_cod'
}

function canDelete(order: OrderActionContext, role: MembershipRole | null | undefined): boolean {
  if (!isManager(role)) return false
  if (!isManualSource(order.source)) return false
  if (POST_SHIP.includes(order.status)) return false
  if (order.shipmentSyncedAt) return false
  return true
}

function pushDelete(
  actions: OrderAction[],
  order: OrderActionContext,
  role: MembershipRole | null | undefined,
) {
  if (canDelete(order, role)) {
    actions.push({
      id: 'delete',
      label: 'Supprimer la commande',
      icon: 'trash',
      destructive: true,
      needsDialog: 'delete',
    })
  }
}

function sortActions(actions: OrderAction[]): OrderAction[] {
  const primary = actions.filter((a) => a.primary && !a.destructive)
  const normal = actions.filter((a) => !a.primary && !a.destructive)
  const destructive = actions.filter((a) => a.destructive)
  return [...primary, ...normal, ...destructive]
}

/**
 * Source unique des verbes UI (menu ⋯, pastille, footer, bulk, scan).
 * Jamais de cibles fulfillment / AWAITING_STOCK en menu manuel.
 */
export function getOrderActions(
  order: OrderActionContext,
  role: MembershipRole | null | undefined,
): OrderAction[] {
  const manage = isManager(role)
  const actions: OrderAction[] = []
  const phone = (order.phone ?? '').replace(/\D/g, '')

  switch (order.status) {
    case 'pending':
    case 'rescheduled':
      actions.push({
        id: 'confirm',
        label: 'Confirmer',
        icon: 'check',
        primary: true,
        toStatus: 'CONFIRMED',
      })
      actions.push({
        id: 'postpone',
        label: 'Reporter',
        icon: 'clock',
        needsDialog: 'postpone',
        toStatus: 'POSTPONED',
      })
      actions.push({
        id: 'open_call_queue',
        label: 'Ouvrir dans la file d’appels',
        icon: 'phone',
      })
      actions.push({
        id: 'mark_unreachable',
        label: 'Marquer injoignable',
        icon: 'phone',
        toStatus: 'UNREACHABLE',
      })
      actions.push({
        id: 'cancel',
        label: 'Annuler la commande',
        icon: 'x',
        destructive: true,
        needsDialog: 'reason',
        toStatus: 'CANCELLED',
      })
      if (phone) {
        actions.push({ id: 'call', label: 'Appeler', icon: 'phone' })
        actions.push({ id: 'whatsapp', label: 'WhatsApp', icon: 'message' })
      }
      actions.push({ id: 'view', label: 'Voir', icon: 'eye' })
      pushDelete(actions, order, role)
      break

    case 'stock':
      if (order.fulfillmentProvider === 'shipper') {
        actions.push({
          id: 'send_shipper',
          label: 'Envoyer à Shipper',
          icon: 'package',
          primary: true,
        })
      } else {
        actions.push({
          id: 'send_packing',
          label: 'Envoyer en préparation',
          icon: 'package',
          primary: true,
        })
      }
      if (manage) {
        actions.push({
          id: 'change_warehouse',
          label: 'Changer d’entrepôt',
          icon: 'warehouse',
          needsDialog: 'warehouse',
        })
      }
      actions.push({
        id: 'cancel',
        label: 'Annuler la commande',
        icon: 'x',
        destructive: true,
        needsDialog: 'reason',
        toStatus: 'CANCELLED',
      })
      actions.push({ id: 'view', label: 'Voir', icon: 'eye' })
      pushDelete(actions, order, role)
      break

    case 'confirmed':
      actions.push({
        id: 'mark_store_pickup',
        label: 'Retrait sur place',
        icon: 'package',
        toStatus: 'STORE_PICKUP',
      })
      if (order.fulfillmentProvider === 'shipper') {
        actions.push({
          id: 'send_shipper',
          label: 'Envoyer à Shipper',
          icon: 'package',
          primary: true,
        })
      } else {
        actions.push({
          id: 'send_packing',
          label: 'Envoyer en préparation',
          icon: 'package',
          primary: true,
        })
      }
      if (manage) {
        actions.push({
          id: 'change_warehouse',
          label: 'Changer d’entrepôt',
          icon: 'warehouse',
          needsDialog: 'warehouse',
        })
      }
      actions.push({
        id: 'cancel',
        label: 'Annuler la commande',
        icon: 'x',
        destructive: true,
        needsDialog: 'reason',
        toStatus: 'CANCELLED',
      })
      actions.push({ id: 'view', label: 'Voir', icon: 'eye' })
      pushDelete(actions, order, role)
      break

    case 'fulfillment':
      actions.push({
        id: 'cancel_shipper',
        label: 'Annuler chez Shipper',
        icon: 'x',
        destructive: true,
      })
      actions.push({ id: 'view', label: 'Voir', icon: 'eye' })
      pushDelete(actions, order, role)
      break

    case 'packing':
      actions.push({
        id: 'reprint',
        label: 'Réimprimer le bordereau',
        icon: 'printer',
      })
      if (manage) {
        actions.push({
          id: 'cancel_shipment',
          label: 'Annuler l’envoi',
          icon: 'x',
          destructive: true,
          needsDialog: 'cancel_shipment',
        })
      }
      actions.push({ id: 'view', label: 'Voir', icon: 'eye' })
      pushDelete(actions, order, role)
      break

    case 'ready':
      actions.push({
        id: 'mark_store_pickup',
        label: 'Retrait sur place',
        icon: 'package',
        toStatus: 'STORE_PICKUP',
      })
      actions.push({
        id: 'reprint',
        label: 'Réimprimer',
        icon: 'printer',
      })
      actions.push({
        id: 'add_manifest',
        label: 'Ajouter à un manifeste',
        icon: 'truck',
      })
      actions.push({ id: 'view', label: 'Voir', icon: 'eye' })
      pushDelete(actions, order, role)
      break

    case 'storePickup':
      actions.push({
        id: 'mark_delivered',
        label: 'Marquer livrée',
        icon: 'check',
        primary: true,
        toStatus: 'DELIVERED',
      })
      actions.push({
        id: 'cancel',
        label: 'Annuler la commande',
        icon: 'x',
        destructive: true,
        needsDialog: 'reason',
        toStatus: 'CANCELLED',
      })
      actions.push({ id: 'view', label: 'Voir', icon: 'eye' })
      break

    case 'delivered':
    case 'paid':
      actions.push({
        id: 'request_return',
        label: 'Demander un retour',
        icon: 'rotate',
        toStatus: 'RETURN_REQUESTED',
      })
      actions.push({
        id: 'request_exchange',
        label: 'Demander un échange',
        icon: 'rotate',
        toStatus: 'EXCHANGE_REQUESTED',
      })
      actions.push({ id: 'view', label: 'Voir', icon: 'eye' })
      actions.push({ id: 'identify', label: 'Identifier', icon: 'scan' })
      break

    case 'returnRequested':
      actions.push({
        id: 'start_return',
        label: 'Colis parti en retour',
        icon: 'package',
        primary: true,
        toStatus: 'RETURN_IN_TRANSIT',
      })
      actions.push({
        id: 'withdraw_request',
        label: 'Annuler la demande',
        icon: 'x',
        toStatus: 'DELIVERED',
      })
      actions.push({ id: 'view', label: 'Voir', icon: 'eye' })
      break

    case 'exchangeRequested':
      actions.push({
        id: 'accept_exchange',
        label: 'Accepter l’échange',
        icon: 'check',
        primary: true,
        toStatus: 'RETURN_REQUESTED',
      })
      actions.push({
        id: 'withdraw_request',
        label: 'Annuler la demande',
        icon: 'x',
        toStatus: 'DELIVERED',
      })
      actions.push({ id: 'view', label: 'Voir', icon: 'eye' })
      break

    case 'returnQc':
      actions.push({
        id: 'receive_return',
        label: 'Contrôle : remis en stock / endommagé',
        icon: 'package',
        primary: true,
      })
      actions.push({ id: 'view', label: 'Voir', icon: 'eye' })
      break

    case 'shipped':
    case 'delivering':
    case 'returnReceived':
      actions.push({ id: 'view', label: 'Voir', icon: 'eye' })
      actions.push({ id: 'identify', label: 'Identifier', icon: 'scan' })
      break

    case 'deliveryFailed':
      actions.push({
        id: 'open_delivery_retry',
        label: 'Ouvrir dans la relance livraison',
        icon: 'map',
        primary: true,
      })
      if (phone) {
        actions.push({ id: 'call', label: 'Appeler', icon: 'phone' })
        actions.push({ id: 'whatsapp', label: 'WhatsApp', icon: 'message' })
      }
      actions.push({ id: 'view', label: 'Voir', icon: 'eye' })
      break

    case 'returnPending':
      actions.push({
        id: 'receive_return',
        label: 'Réceptionner le retour',
        icon: 'package',
        primary: true,
      })
      actions.push({ id: 'view', label: 'Voir', icon: 'eye' })
      break

    case 'cancelled':
    case 'unreachable':
      if (manage) {
        actions.push({
          id: 'reactivate',
          label: 'Réactiver',
          icon: 'rotate',
          primary: true,
          toStatus: 'PENDING',
        })
      }
      actions.push({ id: 'view', label: 'Voir', icon: 'eye' })
      pushDelete(actions, order, role)
      break

    default:
      actions.push({ id: 'view', label: 'Voir', icon: 'eye' })
      break
  }

  return sortActions(actions)
}

/** Intersection des actions communes (même id) pour la barre bulk. */
export function intersectOrderActions(
  orders: OrderActionContext[],
  role: MembershipRole | null | undefined,
): OrderAction[] {
  if (orders.length === 0) return []
  const lists = orders.map((o) => getOrderActions(o, role))
  const first = lists[0]!
  return first.filter((action) =>
    lists.every((list) => list.some((a) => a.id === action.id)),
  )
}

/** Actions affichables dans le dropdown pastille (hors liens utilitaires). */
export function getStatusPillActions(
  order: OrderActionContext,
  role: MembershipRole | null | undefined,
): OrderAction[] {
  return getOrderActions(order, role).filter((a) => PILL_ACTION_IDS.has(a.id))
}

export function statusPillReadonly(
  order: OrderActionContext,
  role: MembershipRole | null | undefined,
): boolean {
  return getStatusPillActions(order, role).length === 0
}

export function showPhoneCallActions(status: OrderUiStatus): boolean {
  return CONFIRMATION_PHONE_STAGES.includes(status)
}

export function showLogisticsTab(status: OrderUiStatus): boolean {
  return LOGISTICS_FROM.includes(status)
}

export function notesEditable(status: OrderUiStatus): boolean {
  return PRE_SHIP.includes(status)
}

export function showStockIndicators(status: OrderUiStatus): boolean {
  return PRE_SHIP.includes(status) && status !== 'ready'
}

/** @deprecated use getOrderActions */
export function buildDrawerActions(args: {
  status: OrderUiStatus
  allowedNext: OrderStatusApi[]
  canManage: boolean
}): OrderAction[] {
  const role: MembershipRole = args.canManage ? 'OWNER' : 'AGENT'
  return getOrderActions({ status: args.status }, role).filter(
    (a) => a.id !== 'view' && a.id !== 'call' && a.id !== 'whatsapp' && a.id !== 'identify',
  )
}

export const MOVEMENT_TYPE_FR: Record<string, string> = {
  RECEIVE: 'Réception',
  ADJUST: 'Ajustement',
  RESERVE: 'Réservation',
  RELEASE: 'Libération',
  SHIP: 'Expédition',
  RETURN_IN: 'Retour stock',
  DAMAGED: 'Endommagé',
  TRANSFER: 'Transfert',
  TRANSFER_OUT: 'Transfert sortant',
  TRANSFER_IN: 'Transfert entrant',
  IMPORT: 'Import',
  SYNC_ADJUSTMENT: 'Ajustement sync',
  PO_RESERVED: 'Réservé achat',
  PO_RECEIVED: 'Réception achat',
}

export const MANIFEST_STATUS_FR: Record<string, string> = {
  OPEN: 'Ouvert',
  CLOSED: 'Fermé',
  VALIDATED: 'Validé',
  IN_TRANSIT: 'En cours',
  DONE: 'Terminé',
}

/** Compat : ancien nom de fichier. */
export type DrawerUiStatus = OrderUiStatus
export type DrawerActionId = OrderActionId
export type DrawerAction = OrderAction
