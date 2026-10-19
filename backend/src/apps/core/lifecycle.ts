import type { OrderStatus } from '@prisma/client'

import { resolveStockEffect } from '../../orders/order-stock-effects'
import type { TransitionSource } from '../../orders/order-transition.types'

/** Codes stables. Ne jamais les renommer. */
export const LIFECYCLE_CODES = [
  'PENDING',
  'POSTPONED',
  'UNREACHABLE',
  'CONFIRMED',
  'AWAITING_STOCK',
  'PACKING',
  'AT_FULFILLMENT',
  'READY_TO_SHIP',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERY_FAILED',
  'DELIVERED',
  'PAID',
  'RETURN_IN_TRANSIT',
  'RETURNED',
  'CANCELLED',
] as const satisfies readonly OrderStatus[]

export type LifecyclePhase = 'confirmation' | 'preparation' | 'transit' | 'outcome' | 'exception'
export type LifecycleActor = 'agent' | 'system' | 'carrier' | 'fulfillment' | 'channel'
export type LifecycleMetric = 'confirmed' | 'delivered' | 'returned'

export type LifecycleStatus = {
  code: OrderStatus
  phase: LifecyclePhase
  meaning: { fr: string; en: string }
  terminal: boolean
  /** Cible atteinte seulement par le pipeline préparation / fulfillment, pas par le menu agent. */
  fulfillmentOnlyTarget: boolean
  /** Rang monotone pour les webhooks : un hint externe ne descend pas. */
  rank: number
  confirmationQueue: boolean
  deliveryRescueQueue: boolean
  /** Heures max dans le statut. null = pas d’alerte SLA. */
  slaHours: number | null
  metrics: LifecycleMetric[]
}

export type LifecycleEdge = {
  from: OrderStatus
  to: OrderStatus
  actors: readonly LifecycleActor[]
}

export const LIFECYCLE_STATUSES: Record<OrderStatus, LifecycleStatus> = {
  PENDING: {
    code: 'PENDING',
    phase: 'confirmation',
    meaning: { fr: 'En attente', en: 'Pending' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 10,
    confirmationQueue: true,
    deliveryRescueQueue: false,
    slaHours: 24,
    metrics: [],
  },
  POSTPONED: {
    code: 'POSTPONED',
    phase: 'confirmation',
    meaning: { fr: 'Reportée', en: 'Postponed' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 27,
    confirmationQueue: true,
    deliveryRescueQueue: false,
    slaHours: 48,
    metrics: [],
  },
  UNREACHABLE: {
    code: 'UNREACHABLE',
    phase: 'confirmation',
    meaning: { fr: 'Injoignable', en: 'Unreachable' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 15,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 72,
    metrics: [],
  },
  CONFIRMED: {
    code: 'CONFIRMED',
    phase: 'confirmation',
    meaning: { fr: 'Confirmée', en: 'Confirmed' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 20,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 24,
    metrics: ['confirmed'],
  },
  AWAITING_STOCK: {
    code: 'AWAITING_STOCK',
    phase: 'preparation',
    meaning: { fr: 'Attente stock', en: 'Awaiting stock' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 25,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 72,
    metrics: [],
  },
  PACKING: {
    code: 'PACKING',
    phase: 'preparation',
    meaning: { fr: 'En préparation', en: 'Packing' },
    terminal: false,
    fulfillmentOnlyTarget: true,
    rank: 28,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 8,
    metrics: [],
  },
  AT_FULFILLMENT: {
    code: 'AT_FULFILLMENT',
    phase: 'preparation',
    meaning: { fr: 'Envoyée au fulfillment', en: 'At fulfillment' },
    terminal: false,
    fulfillmentOnlyTarget: true,
    rank: 26,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 48,
    metrics: [],
  },
  READY_TO_SHIP: {
    code: 'READY_TO_SHIP',
    phase: 'preparation',
    meaning: { fr: 'Prêt à expédier', en: 'Ready to ship' },
    terminal: false,
    fulfillmentOnlyTarget: true,
    rank: 30,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 12,
    metrics: [],
  },
  SHIPPED: {
    code: 'SHIPPED',
    phase: 'transit',
    meaning: { fr: 'Expédiée', en: 'Shipped' },
    terminal: false,
    fulfillmentOnlyTarget: true,
    rank: 40,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 72,
    metrics: [],
  },
  OUT_FOR_DELIVERY: {
    code: 'OUT_FOR_DELIVERY',
    phase: 'transit',
    meaning: { fr: 'En livraison', en: 'Out for delivery' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 45,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 24,
    metrics: [],
  },
  DELIVERY_FAILED: {
    code: 'DELIVERY_FAILED',
    phase: 'exception',
    meaning: { fr: 'Échec livraison', en: 'Delivery failed' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 47,
    confirmationQueue: false,
    deliveryRescueQueue: true,
    slaHours: 48,
    metrics: [],
  },
  DELIVERED: {
    code: 'DELIVERED',
    phase: 'outcome',
    meaning: { fr: 'Livrée', en: 'Delivered' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 50,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 168,
    metrics: ['delivered'],
  },
  PAID: {
    code: 'PAID',
    phase: 'outcome',
    meaning: { fr: 'Payée', en: 'Paid' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 50,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: null,
    metrics: ['delivered'],
  },
  RETURN_IN_TRANSIT: {
    code: 'RETURN_IN_TRANSIT',
    phase: 'exception',
    meaning: { fr: 'Retour en cours', en: 'Return in transit' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 55,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 72,
    metrics: [],
  },
  RETURNED: {
    code: 'RETURNED',
    phase: 'outcome',
    meaning: { fr: 'Retournée', en: 'Returned' },
    terminal: true,
    fulfillmentOnlyTarget: false,
    rank: 60,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: null,
    metrics: ['returned'],
  },
  CANCELLED: {
    code: 'CANCELLED',
    phase: 'outcome',
    meaning: { fr: 'Annulée', en: 'Cancelled' },
    terminal: true,
    fulfillmentOnlyTarget: false,
    rank: 100,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: null,
    metrics: [],
  },
}

const agent = ['agent', 'system'] as const
const pipe = ['fulfillment', 'carrier'] as const
const road = ['agent', 'system', 'carrier', 'fulfillment'] as const

/** Arêtes explicites. Le canal peut en plus monter le rang ou annuler tôt. */
export const LIFECYCLE_EDGES: readonly LifecycleEdge[] = [
  { from: 'PENDING', to: 'CONFIRMED', actors: agent },
  { from: 'PENDING', to: 'AWAITING_STOCK', actors: agent },
  { from: 'PENDING', to: 'POSTPONED', actors: agent },
  { from: 'PENDING', to: 'CANCELLED', actors: agent },
  { from: 'PENDING', to: 'UNREACHABLE', actors: agent },
  { from: 'CONFIRMED', to: 'AWAITING_STOCK', actors: agent },
  { from: 'CONFIRMED', to: 'POSTPONED', actors: agent },
  { from: 'CONFIRMED', to: 'CANCELLED', actors: agent },
  { from: 'CONFIRMED', to: 'PACKING', actors: pipe },
  { from: 'CONFIRMED', to: 'AT_FULFILLMENT', actors: pipe },
  { from: 'AWAITING_STOCK', to: 'PENDING', actors: agent },
  { from: 'AWAITING_STOCK', to: 'CONFIRMED', actors: agent },
  { from: 'AWAITING_STOCK', to: 'POSTPONED', actors: agent },
  { from: 'AWAITING_STOCK', to: 'CANCELLED', actors: agent },
  { from: 'AT_FULFILLMENT', to: 'CANCELLED', actors: [...agent, ...pipe] },
  { from: 'AT_FULFILLMENT', to: 'POSTPONED', actors: agent },
  { from: 'AT_FULFILLMENT', to: 'SHIPPED', actors: pipe },
  { from: 'AT_FULFILLMENT', to: 'OUT_FOR_DELIVERY', actors: pipe },
  { from: 'AT_FULFILLMENT', to: 'DELIVERED', actors: pipe },
  { from: 'AT_FULFILLMENT', to: 'DELIVERY_FAILED', actors: pipe },
  { from: 'AT_FULFILLMENT', to: 'RETURN_IN_TRANSIT', actors: pipe },
  { from: 'PACKING', to: 'AWAITING_STOCK', actors: agent },
  { from: 'PACKING', to: 'CONFIRMED', actors: agent },
  { from: 'PACKING', to: 'POSTPONED', actors: agent },
  { from: 'PACKING', to: 'CANCELLED', actors: agent },
  { from: 'PACKING', to: 'READY_TO_SHIP', actors: pipe },
  { from: 'READY_TO_SHIP', to: 'CONFIRMED', actors: agent },
  { from: 'READY_TO_SHIP', to: 'AWAITING_STOCK', actors: agent },
  { from: 'READY_TO_SHIP', to: 'POSTPONED', actors: agent },
  { from: 'READY_TO_SHIP', to: 'CANCELLED', actors: agent },
  { from: 'READY_TO_SHIP', to: 'SHIPPED', actors: pipe },
  { from: 'POSTPONED', to: 'PENDING', actors: agent },
  { from: 'POSTPONED', to: 'CONFIRMED', actors: agent },
  { from: 'POSTPONED', to: 'AWAITING_STOCK', actors: agent },
  { from: 'POSTPONED', to: 'CANCELLED', actors: agent },
  { from: 'POSTPONED', to: 'UNREACHABLE', actors: agent },
  { from: 'SHIPPED', to: 'OUT_FOR_DELIVERY', actors: road },
  { from: 'SHIPPED', to: 'DELIVERED', actors: road },
  { from: 'SHIPPED', to: 'DELIVERY_FAILED', actors: road },
  { from: 'SHIPPED', to: 'RETURN_IN_TRANSIT', actors: road },
  { from: 'SHIPPED', to: 'CANCELLED', actors: road },
  { from: 'OUT_FOR_DELIVERY', to: 'DELIVERED', actors: road },
  { from: 'OUT_FOR_DELIVERY', to: 'DELIVERY_FAILED', actors: road },
  { from: 'OUT_FOR_DELIVERY', to: 'RETURN_IN_TRANSIT', actors: road },
  { from: 'OUT_FOR_DELIVERY', to: 'POSTPONED', actors: road },
  { from: 'DELIVERY_FAILED', to: 'OUT_FOR_DELIVERY', actors: road },
  { from: 'DELIVERY_FAILED', to: 'RETURN_IN_TRANSIT', actors: road },
  { from: 'DELIVERY_FAILED', to: 'DELIVERED', actors: road },
  { from: 'DELIVERY_FAILED', to: 'CANCELLED', actors: road },
  { from: 'DELIVERY_FAILED', to: 'POSTPONED', actors: road },
  { from: 'DELIVERED', to: 'PAID', actors: agent },
  { from: 'DELIVERED', to: 'RETURN_IN_TRANSIT', actors: road },
  { from: 'PAID', to: 'RETURN_IN_TRANSIT', actors: agent },
  { from: 'CANCELLED', to: 'PENDING', actors: agent },
  { from: 'CANCELLED', to: 'POSTPONED', actors: agent },
  { from: 'CANCELLED', to: 'CONFIRMED', actors: agent },
  { from: 'CANCELLED', to: 'AWAITING_STOCK', actors: agent },
  { from: 'RETURN_IN_TRANSIT', to: 'RETURNED', actors: road },
  { from: 'RETURN_IN_TRANSIT', to: 'DELIVERED', actors: road },
  { from: 'UNREACHABLE', to: 'PENDING', actors: agent },
  { from: 'UNREACHABLE', to: 'CANCELLED', actors: agent },
]

export function lifecycleStatus(code: OrderStatus): LifecycleStatus {
  return LIFECYCLE_STATUSES[code]
}

export function orderStatusRank(status: OrderStatus): number {
  return LIFECYCLE_STATUSES[status]?.rank ?? 0
}

export function edgesFrom(from: OrderStatus, actor?: LifecycleActor): LifecycleEdge[] {
  return LIFECYCLE_EDGES.filter(
    (edge) => edge.from === from && (actor == null || edge.actors.includes(actor)),
  )
}

export function allowedNextStatuses(from: OrderStatus): OrderStatus[] {
  return edgesFrom(from, 'agent').map((edge) => edge.to)
}

export function fulfillmentNextStatuses(from: OrderStatus): OrderStatus[] {
  const targets = new Set<OrderStatus>()
  for (const edge of LIFECYCLE_EDGES) {
    if (edge.from !== from || !edge.actors.includes('fulfillment')) continue
    const pipelineOnly = !edge.actors.includes('agent')
    const atFulfillmentCancel = from === 'AT_FULFILLMENT' && edge.to === 'CANCELLED'
    if (pipelineOnly || atFulfillmentCancel) targets.add(edge.to)
  }
  return [...targets]
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return false
  return allowedNextStatuses(from).includes(to)
}

export function canFulfillmentTransition(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return false
  return fulfillmentNextStatuses(from).includes(to)
}

export function isFulfillmentOnlyTarget(status: OrderStatus): boolean {
  return LIFECYCLE_STATUSES[status]?.fulfillmentOnlyTarget === true
}

export function canCancelFromExternal(status: OrderStatus): boolean {
  return status === 'PENDING' || status === 'CONFIRMED'
}

export function isEditableByExternal(status: OrderStatus): boolean {
  return status === 'PENDING' || status === 'AWAITING_STOCK'
}

export function actorForSource(source: TransitionSource): LifecycleActor {
  if (source === 'webhook') return 'channel'
  if (source === 'courier') return 'carrier'
  if (source === 'shipping' || source === 'scan') return 'fulfillment'
  if (source === 'system' || source === 'undo') return 'system'
  return 'agent'
}

/** Politique d’autorisation alignée sur OrderTransitionService.assertAllowed. */
export function transitionAllowed(
  from: OrderStatus,
  to: OrderStatus,
  source: TransitionSource,
  allowExternalRank = false,
): boolean {
  if (from === to) return false
  if (source === 'undo') return true
  if (source === 'system') {
    if (canTransition(from, to)) return true
    if (from === 'AWAITING_STOCK' && (to === 'CONFIRMED' || to === 'PENDING')) return true
    return false
  }
  if (source === 'webhook' || allowExternalRank) {
    if (to === 'CANCELLED' && canCancelFromExternal(from)) return true
    if (orderStatusRank(to) > orderStatusRank(from)) return true
    if (canTransition(from, to)) return true
    return false
  }
  if (source === 'shipping' || source === 'scan' || source === 'courier') {
    if (canFulfillmentTransition(from, to)) return true
    if (canTransition(from, to)) return true
    return false
  }
  return canTransition(from, to)
}

export function edgeStockEffect(from: OrderStatus, to: OrderStatus) {
  return resolveStockEffect(from, to)
}

export function publicLifecycle() {
  return {
    version: 1,
    statuses: LIFECYCLE_CODES.map((code) => {
      const row = LIFECYCLE_STATUSES[code]
      return {
        code,
        phase: row.phase,
        label: row.meaning,
        terminal: row.terminal,
        slaHours: row.slaHours,
        confirmationQueue: row.confirmationQueue,
        deliveryRescueQueue: row.deliveryRescueQueue,
        metrics: row.metrics,
        agentTransitions: allowedNextStatuses(code),
        fulfillmentTransitions: fulfillmentNextStatuses(code),
      }
    }),
  }
}
