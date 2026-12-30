import type { MembershipRole } from '@/auth/types'
import type { OrderStatusApi } from '@/lib/orders-api'
import { getAppLocale, translate, type MessageKey } from '@/lib/i18n'

import { classifyIntigoCancel, isIntigoCarrier, parseIntigoStatusCode } from './intigo-cancel-policy'

/** Statuts UI alignés OrdersRichPage. */
export type OrderUiStatus =
  | 'pending'
  | 'confirmed'
  | 'fulfillment'
  | 'stock'
  | 'parcel'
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
  /** Parcel mode: carrier chosen before printing (the label shows it). */
  | 'change_carrier'
  | 'reprint'
  /** Parcel mode: open Préparation › Colis prêts for missing templates. */
  | 'view_pack_demand'
  | 'cancel_shipment'
  | 'add_manifest'
  | 'start_pack'
  /** Parcel mode: open Expédition › Expédier (never order Colisage). */
  | 'open_ship'
  | 'mark_packed'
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
  | 'pick_pack_template'
  | 'create_pack_template'
  | 'shelf_release'
  | 'retry_intigo'
  | 'unblock_order'

export type OrderActionDialog =
  | 'confirm'
  | 'reason'
  | 'postpone'
  | 'warehouse'
  | 'carrier'
  | 'delete'
  | 'cancel_shipment'
  | 'pick_template'
  | 'create_template'
  | 'shelf_release'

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
  | 'tag'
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
  /** Pack station in use (locations on, or pack check on): En préparation → pack station; else → mark packed. */
  packStation?: boolean
  /** Workspace reservation mode — hides « Transmettre à l’entrepôt » when PARCEL_ONLY. */
  reservationMode?: 'SHELF' | 'PARCEL_ONLY'
  /** Open (not yet picked-up) manifest holding the order: next step is the pickup. */
  openManifestId?: string | null
  /** « Livrer plus tard » order held until its release day: nothing to print or prepare yet. */
  scheduleHeld?: boolean
  /** Set once the order was confirmed. Hard delete is only for never-confirmed manual/test orders. */
  confirmedAt?: string | null
  trackingNumber?: string | null
  carrierStatusRaw?: string | null
  carrierKey?: string | null
  /** Bloquées: remaining reasons after the last check. */
  releaseBlocked?: boolean
  blockReasons?: Array<'no_template' | 'carrier'>
  blockVariantId?: string | null
  /** Same permission as creating / linking a pack format. */
  canPickTemplate?: boolean
  /** Same permission as a one-off shelf release. */
  canShelfRelease?: boolean
  /** Same permission as carrier retry / shipping. */
  canShippingUnblock?: boolean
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
  'parcel',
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
  'view_pack_demand',
  'reprint',
  'send_shipper',
  'cancel_shipper',
  'change_warehouse',
  'change_carrier',
  'reprint',
  'cancel_shipment',
  'add_manifest',
  'start_pack',
  'open_ship',
  'mark_packed',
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

const tr = (key: MessageKey) => translate(getAppLocale(), key)

/** Permission bag used by the UI. Role strings stay for unit tests. */
export type OrderActionAccess =
  | MembershipRole
  | null
  | undefined
  | {
      manage: boolean
      canDelete?: boolean
      canUnblock?: boolean
    }

export function orderAccessFromCan(can: (key: string) => boolean): {
  manage: boolean
  canDelete: boolean
  canUnblock: boolean
} {
  return {
    manage: can('orders.edit') || can('orders.cancel') || can('orders.delete') || can('orders.assign'),
    canDelete: can('orders.delete'),
    canUnblock: can('orders.unblock'),
  }
}

function resolveOrderAccess(access: OrderActionAccess): {
  manage: boolean
  canDelete: boolean
  canUnblock: boolean
} {
  if (access && typeof access === 'object') {
    return {
      manage: access.manage,
      canDelete: access.canDelete ?? access.manage,
      canUnblock: access.canUnblock ?? access.manage,
    }
  }
  const manage = access === 'OWNER' || access === 'TENANT_ADMIN'
  return {
    manage,
    canDelete: manage,
    canUnblock: access != null && access !== 'AGENT',
  }
}

function isManualSource(source?: string | null): boolean {
  const s = (source ?? '').toLowerCase().trim()
  return s === 'manual' || s === 'test' || s === 'manual_cod'
}

const NEVER_CONFIRMED_STATUSES: OrderUiStatus[] = ['pending', 'rescheduled', 'unreachable', 'cancelled']

function canDelete(order: OrderActionContext, access: OrderActionAccess): boolean {
  if (!resolveOrderAccess(access).canDelete) return false
  if (!isManualSource(order.source)) return false
  if (order.confirmedAt) return false
  if (!NEVER_CONFIRMED_STATUSES.includes(order.status)) return false
  if (POST_SHIP.includes(order.status)) return false
  if (order.shipmentSyncedAt) return false
  return true
}

function pushDelete(
  actions: OrderAction[],
  order: OrderActionContext,
  access: OrderActionAccess,
) {
  if (canDelete(order, access)) {
    actions.push({
      id: 'delete',
      label: tr('orderActions.delete'),
      icon: 'trash',
      destructive: true,
      needsDialog: 'delete',
    })
  }
}

function intigoParcelCancellable(order: OrderActionContext): boolean {
  if (!isIntigoCarrier(order) || !order.trackingNumber) return false
  return classifyIntigoCancel(parseIntigoStatusCode(order.carrierStatusRaw)).cancellable
}

function pushIntigoOrderCancel(actions: OrderAction[], order: OrderActionContext) {
  if (actions.some((a) => a.id === 'cancel')) return
  if (!intigoParcelCancellable(order)) return
  actions.push({
    id: 'cancel',
    label: tr('orderActions.cancel'),
    icon: 'x',
    destructive: true,
    needsDialog: 'reason',
    toStatus: 'CANCELLED',
  })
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
  access: OrderActionAccess,
): OrderAction[] {
  const manage = resolveOrderAccess(access).manage
  const actions: OrderAction[] = []
  const phone = (order.phone ?? '').replace(/\D/g, '')

  switch (order.status) {
    case 'pending':
    case 'rescheduled':
      actions.push({
        id: 'confirm',
        label: tr('orderActions.confirm'),
        icon: 'check',
        primary: true,
        toStatus: 'CONFIRMED',
      })
      actions.push({
        id: 'postpone',
        label: tr('orderActions.postpone'),
        icon: 'clock',
        needsDialog: 'postpone',
        toStatus: 'POSTPONED',
      })
      actions.push({
        id: 'open_call_queue',
        label: tr('orderActions.openCallQueue'),
        icon: 'phone',
      })
      actions.push({
        id: 'mark_unreachable',
        label: tr('orderActions.markUnreachable'),
        icon: 'phone',
        toStatus: 'UNREACHABLE',
      })
      actions.push({
        id: 'cancel',
        label: tr('orderActions.cancel'),
        icon: 'x',
        destructive: true,
        needsDialog: 'reason',
        toStatus: 'CANCELLED',
      })
      if (phone) {
        actions.push({ id: 'call', label: tr('orderActions.call'), icon: 'phone' })
        actions.push({ id: 'whatsapp', label: 'WhatsApp', icon: 'message' })
      }
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      pushDelete(actions, order, access)
      break

    case 'stock':
      if (order.reservationMode === 'PARCEL_ONLY') {
        // Parcel workspaces use Attente colis, not Attente stock.
        actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
        pushDelete(actions, order, access)
        break
      }
      // Shipper fulfillment (3PL) is disabled: no « send to Shipper » action.
      actions.push({
        id: 'send_packing',
        label: tr('orderActions.sendPacking'),
        icon: 'package',
        primary: true,
      })
      if (manage) {
        actions.push({
          id: 'change_warehouse',
          label: tr('orderActions.changeWarehouse'),
          icon: 'warehouse',
          needsDialog: 'warehouse',
        })
      }
      actions.push({
        id: 'cancel',
        label: tr('orderActions.cancel'),
        icon: 'x',
        destructive: true,
        needsDialog: 'reason',
        toStatus: 'CANCELLED',
      })
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      pushDelete(actions, order, access)
      break

    case 'parcel':
      actions.push({
        id: 'view_pack_demand',
        label: tr('orderActions.viewPackDemand'),
        icon: 'package',
        primary: true,
      })
      actions.push({
        id: 'postpone',
        label: tr('orderActions.postpone'),
        icon: 'clock',
        needsDialog: 'postpone',
        toStatus: 'POSTPONED',
      })
      actions.push({
        id: 'cancel',
        label: tr('orderActions.cancel'),
        icon: 'x',
        destructive: true,
        needsDialog: 'reason',
        toStatus: 'CANCELLED',
      })
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      pushDelete(actions, order, access)
      break

    case 'confirmed': {
      const parcelOnly = order.reservationMode === 'PARCEL_ONLY'
      const held = order.scheduleHeld === true
      actions.push({
        id: 'mark_store_pickup',
        label: tr('orderActions.storePickup'),
        icon: 'package',
        toStatus: 'STORE_PICKUP',
      })
      if (parcelOnly) {
        if (!held) {
          actions.push({
            id: 'open_ship',
            label: tr('orderActions.openShip'),
            icon: 'tag',
            primary: true,
          })
          actions.push({
            id: 'reprint',
            label: tr('orderActions.printLabels'),
            icon: 'printer',
          })
        }
        actions.push({
          id: 'change_carrier',
          label: tr('orderCarrier.change'),
          icon: 'truck',
          needsDialog: 'carrier',
        })
      } else if (!held) {
        actions.push({
          id: 'send_packing',
          label: tr('orderActions.sendPacking'),
          icon: 'package',
          primary: true,
        })
      }
      if (manage) {
        actions.push({
          id: 'change_warehouse',
          label: tr('orderActions.changeWarehouse'),
          icon: 'warehouse',
          needsDialog: 'warehouse',
        })
      }
      actions.push({
        id: 'cancel',
        label: tr('orderActions.cancel'),
        icon: 'x',
        destructive: true,
        needsDialog: 'reason',
        toStatus: 'CANCELLED',
      })
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      pushDelete(actions, order, access)
      break
    }

    case 'fulfillment':
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      pushDelete(actions, order, access)
      break

    case 'packing':
      if (order.reservationMode === 'PARCEL_ONLY') {
        // Never pack an order — labels are printed and scanned on Expédition › Expédier.
        actions.push({
          id: 'open_ship',
          label: tr('orderActions.openShip'),
          icon: 'tag',
          primary: true,
        })
        actions.push({
          id: 'reprint',
          label: tr('orderActions.reprintLabel'),
          icon: 'printer',
        })
      } else {
        actions.push(
          order.packStation
            ? { id: 'start_pack', label: tr('orderActions.startPack'), icon: 'package', primary: true }
            : { id: 'mark_packed', label: tr('orderActions.markPacked'), icon: 'package', primary: true },
        )
        actions.push({
          id: 'reprint',
          label: tr('orderActions.reprintLabel'),
          icon: 'printer',
        })
      }
      if (manage) {
        actions.push({
          id: 'cancel_shipment',
          label: tr('orderActions.cancelShipment'),
          icon: 'x',
          destructive: true,
          needsDialog: 'cancel_shipment',
        })
      }
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      pushDelete(actions, order, access)
      break

    case 'ready':
      actions.push({
        id: 'mark_store_pickup',
        label: tr('orderActions.storePickup'),
        icon: 'package',
        toStatus: 'STORE_PICKUP',
      })
      actions.push({
        id: 'reprint',
        label: tr('orderActions.reprint'),
        icon: 'printer',
      })
      // Manifests are created by the Expédier scan and their pickup is validated on the Manifestes screen.
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      pushDelete(actions, order, access)
      break

    case 'storePickup':
      actions.push({
        id: 'mark_delivered',
        label: tr('orderActions.markDelivered'),
        icon: 'check',
        primary: true,
        toStatus: 'DELIVERED',
      })
      actions.push({
        id: 'cancel',
        label: tr('orderActions.cancel'),
        icon: 'x',
        destructive: true,
        needsDialog: 'reason',
        toStatus: 'CANCELLED',
      })
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      break

    case 'delivered':
    case 'paid':
      actions.push({
        id: 'request_return',
        label: tr('orderActions.requestReturn'),
        icon: 'rotate',
        toStatus: 'RETURN_REQUESTED',
      })
      actions.push({
        id: 'request_exchange',
        label: tr('orderActions.requestExchange'),
        icon: 'rotate',
        toStatus: 'EXCHANGE_REQUESTED',
      })
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      actions.push({ id: 'identify', label: tr('orderActions.identify'), icon: 'scan' })
      break

    case 'returnRequested':
      actions.push({
        id: 'start_return',
        label: tr('orderActions.startReturn'),
        icon: 'package',
        primary: true,
        toStatus: 'RETURN_IN_TRANSIT',
      })
      actions.push({
        id: 'withdraw_request',
        label: tr('orderActions.withdrawRequest'),
        icon: 'x',
        toStatus: 'DELIVERED',
      })
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      break

    case 'exchangeRequested':
      actions.push({
        id: 'accept_exchange',
        label: tr('orderActions.acceptExchange'),
        icon: 'check',
        primary: true,
        toStatus: 'RETURN_REQUESTED',
      })
      actions.push({
        id: 'withdraw_request',
        label: tr('orderActions.withdrawRequest'),
        icon: 'x',
        toStatus: 'DELIVERED',
      })
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      break

    case 'returnQc':
      actions.push({
        id: 'receive_return',
        label: tr('orderActions.returnQc'),
        icon: 'package',
        primary: true,
      })
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      break

    case 'shipped':
    case 'delivering':
    case 'returnReceived':
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      actions.push({ id: 'identify', label: tr('orderActions.identify'), icon: 'scan' })
      break

    case 'deliveryFailed':
      actions.push({
        id: 'open_delivery_retry',
        label: tr('orderActions.openDeliveryRetry'),
        icon: 'map',
        primary: true,
      })
      if (phone) {
        actions.push({ id: 'call', label: tr('orderActions.call'), icon: 'phone' })
        actions.push({ id: 'whatsapp', label: 'WhatsApp', icon: 'message' })
      }
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      break

    case 'returnPending':
      actions.push({
        id: 'receive_return',
        label: tr('orderActions.receiveReturn'),
        icon: 'package',
        primary: true,
      })
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      break

    case 'cancelled':
    case 'unreachable':
      if (manage) {
        actions.push({
          id: 'reactivate',
          label: tr('orderActions.reactivate'),
          icon: 'rotate',
          primary: true,
          toStatus: 'PENDING',
        })
      }
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      pushDelete(actions, order, access)
      break

    default:
      actions.push({ id: 'view', label: tr('orderActions.view'), icon: 'eye' })
      break
  }

  pushIntigoOrderCancel(actions, order)
  pushUnblockActions(actions, order, access)
  return sortActions(actions)
}

function pushUnblockActions(
  actions: OrderAction[],
  order: OrderActionContext,
  access: OrderActionAccess,
) {
  if (!order.releaseBlocked) return
  if (!resolveOrderAccess(access).canUnblock) return
  const reasons = order.blockReasons ?? []
  if (reasons.includes('no_template') && order.canPickTemplate) {
    actions.push({
      id: 'pick_pack_template',
      label: tr('orders.unblock.pickTemplate'),
      icon: 'package',
      needsDialog: 'pick_template',
    })
    actions.push({
      id: 'create_pack_template',
      label: tr('orders.unblock.createTemplate'),
      icon: 'package',
      needsDialog: 'create_template',
    })
  }
  if (reasons.includes('no_template') && order.canShelfRelease) {
    actions.push({
      id: 'shelf_release',
      label: tr('orders.unblock.shelfRelease'),
      icon: 'warehouse',
      needsDialog: 'shelf_release',
    })
  }
  if (reasons.includes('carrier') && order.canShippingUnblock) {
    actions.push({
      id: 'retry_intigo',
      label: tr('orders.unblock.retryIntigo'),
      icon: 'truck',
    })
  }
  if (!reasons.length && (order.canPickTemplate || order.canShelfRelease || order.canShippingUnblock)) {
    actions.push({
      id: 'unblock_order',
      label: tr('orders.unblock.unblock'),
      icon: 'check',
      primary: true,
    })
  }
}

/** Intersection des actions communes (même id) pour la barre bulk. */
/**
 * API status a bulk action can apply through `POST /orders/bulk-status`, or null when it needs
 * a per-order step (prompt, dialog, navigation, shipping flow). Mirrors the single-order path
 * (API → UI → API status) so both send the same status.
 */
export function bulkStatusForAction(
  action: Pick<OrderAction, 'id' | 'toStatus'>,
  maps: {
    apiToUi: Partial<Record<string, string>>
    uiToApi: Partial<Record<string, string>>
  },
): OrderStatusApi | null {
  const direct: Partial<Record<OrderActionId, OrderStatusApi>> = {
    confirm: 'CONFIRMED',
    mark_unreachable: 'UNREACHABLE',
    reactivate: 'PENDING',
  }
  const PER_ORDER: ReadonlySet<OrderActionId> = new Set([
    'postpone',
    'cancel',
    'receive_return',
    'send_packing',
    'send_shipper',
    'cancel_shipper',
    'change_warehouse',
    'change_carrier',
    'reprint',
    'cancel_shipment',
    'add_manifest',
    'delete',
    'pick_pack_template',
    'create_pack_template',
    'shelf_release',
    'retry_intigo',
    'unblock_order',
  ])
  if (PER_ORDER.has(action.id)) return null
  const api = direct[action.id] ?? action.toStatus
  if (!api) return null
  const ui = maps.apiToUi[api]
  if (!ui || ui === 'returnReceived') return null
  const sent = maps.uiToApi[ui] as OrderStatusApi | undefined
  if (!sent || sent === 'PAID' || sent === 'RETURNED') return null
  return sent
}

export function intersectOrderActions(
  orders: OrderActionContext[],
  access: OrderActionAccess,
): OrderAction[] {
  if (orders.length === 0) return []
  const lists = orders.map((o) => getOrderActions(o, access))
  const first = lists[0]!
  return first.filter((action) => {
    if (!lists.every((list) => list.some((a) => a.id === action.id))) return false
    if (action.id === 'pick_pack_template' || action.id === 'create_pack_template') {
      const variant = orders[0]?.blockVariantId ?? null
      return Boolean(variant) && orders.every((o) => o.blockVariantId === variant)
    }
    return true
  })
}

/** Actions affichables dans le dropdown pastille (hors liens utilitaires). */
export function getStatusPillActions(
  order: OrderActionContext,
  access: OrderActionAccess,
): OrderAction[] {
  return getOrderActions(order, access).filter((a) => PILL_ACTION_IDS.has(a.id))
}

export function statusPillReadonly(
  order: OrderActionContext,
  access: OrderActionAccess,
): boolean {
  return getStatusPillActions(order, access).length === 0
}

const PICKUP_PENDING_MANIFEST = new Set(['OPEN', 'CLOSED'])

/** Manifest still waiting for its carrier pickup (validation) — null otherwise. */
export function openManifestIdOf(
  manifest: { id: string; status: string } | null | undefined,
): string | null {
  return manifest && PICKUP_PENDING_MANIFEST.has(manifest.status) ? manifest.id : null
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
  const access = args.canManage
    ? { manage: true, canDelete: true, canUnblock: true }
    : { manage: false, canDelete: false, canUnblock: false }
  return getOrderActions({ status: args.status }, access).filter(
    (a) => a.id !== 'view' && a.id !== 'call' && a.id !== 'whatsapp' && a.id !== 'identify',
  )
}

export { ORDER_ACTIVITY_ENTITY } from '@/lib/activity-entities'

/** Compat : ancien nom de fichier. */
export type DrawerUiStatus = OrderUiStatus
export type DrawerActionId = OrderActionId
export type DrawerAction = OrderAction
