import type {
  DeliveryFailureReason,
  OrderCancelReason,
  OrderReturnReason,
  OrderStatus,
  Prisma,
  StockSourceMode,
} from '@prisma/client'

import type { StoredOrderLine } from '../inventory/inventory.types'

export type TransitionSource =
  | 'wms'
  | 'queue'
  | 'table'
  | 'drawer'
  | 'bulk'
  | 'webhook'
  | 'system'
  | 'undo'
  | 'scan'
  | 'courier'
  /** Envoyer en préparation / manifeste / réparation étiquette. */
  | 'shipping'
  /** Point de vente (caisse) — encaissement immédiat autorisé. */
  | 'pos'
  /** Rapprochement encaissements COD (module Finance). */
  | 'reconciliation'

export type ReturnLineDecision = {
  /** Index dans order.lines, ou variantId si index absent. */
  lineIndex?: number
  variantId?: string
  mode: 'RETURN_IN' | 'DAMAGED'
  /** Packs: restock whole BoM or only selected components. */
  packMode?: 'whole' | 'partial'
  selectedComponents?: Array<{ variantId: string; qty: number }>
}

export type TransitionContext = {
  tenantId: string
  actorUserId?: string | null
  /** Rôle tenant de l’acteur (garde Encaissement COD manuel). */
  actorRole?: 'OWNER' | 'TENANT_ADMIN' | 'AGENT' | 'COURIER' | 'PREPARATEUR' | null
  /** Encaissement COD manuel : montant reversé + référence du versement. */
  codCollection?: { amount: number; reference: string }
  reason?: string | null
  source: TransitionSource
  /**
   * Webhook / system : autorise transitions hors graphe manuel
   * si rang monotone (ou cancel externe).
   */
  allowExternalRank?: boolean
  /** Décisions par ligne pour → RETURNED (défaut RETURN_IN). */
  returnDecisions?: ReturnLineDecision[]
  /** Champs commande additionnels (callback, attempts…) appliqués dans la même TX. */
  orderPatch?: Record<string, unknown>
  /**
   * Explicit callback when moving to POSTPONED (drawer Reporter sheet).
   * If omitted on POSTPONED, the transition defaults to the next relance-plan slot.
   */
  callbackAt?: Date | string | null
  /**
   * Optimistic concurrency: ISO timestamp of Order.updatedAt when the agent loaded the card.
   * Mismatch → ConflictException (confirmation.orderChangedByOther).
   */
  expectedUpdatedAt?: string | Date | null
  /** Skip SSE (ex. déjà émis par ingest). */
  silent?: boolean
  /** Réutiliser une transaction Prisma existante (ingest webhook). */
  tx?: Prisma.TransactionClient
  /** Bulk callers: settings already loaded once for the whole batch. */
  stockSettings?: {
    stockSourceMode: StockSourceMode
    allowConfirmUnmapped: boolean
    reservationMode?: 'SHELF' | 'PARCEL_ONLY'
    allowConfirmWithoutParcel?: boolean
  }
  /**
   * Skip RESERVE/DEDUCT/RESTOCK/… in this transition. Étiquetage already moved
   * COLIS-PRETS → staging via consume; status flip must stay lean.
   */
  skipStockEffects?: boolean
  /**
   * « Confirmer · livrer plus tard »: entering Confirmée does not reserve (stock / ready bag) now; the scheduled
   * release reserves later ({@link OrderTransitionService.reserveDeferredConfirm}). Other effects are unchanged.
   */
  deferReserve?: boolean
  /** Étape personnalisée souhaitée. Ignorée si son statut global ≠ statut appliqué. */
  targetStageId?: string | null
  cancelReason?: OrderCancelReason | null
  /** Intigo cancel already ran: do not call the carrier again or clear tracking on a return. */
  skipCarrierCancel?: boolean
  deliveryFailureReason?: DeliveryFailureReason | null
  returnReason?: OrderReturnReason | null
  /** Report de passage livreur. N’est pas un statut. */
  deliveryRescheduleAt?: Date | null
  /** Livraison partielle : quantités gardées et montant encaissé. */
  partialDelivery?: {
    accepted: Array<{ lineIndex: number; quantity: number }>
    amountCollected: number
  }
}

export type StockEffect = 'NONE' | 'RESERVE' | 'RELEASE' | 'SHIP' | 'RETURN' | 'PARTIAL'

export type TransitionResult = {
  orderId: string
  fromStatus: OrderStatus
  toStatus: OrderStatus
  stockEffect: StockEffect
  /** Statut effectivement appliqué (peut être AWAITING_STOCK si réserve insuffisante). */
  appliedStatus: OrderStatus
  fromStageId?: string | null
  toStageId?: string | null
  shortages?: Array<{
    variantId: string
    title: string
    sku: string | null
    need: number
    available: number
  }>
  lines?: StoredOrderLine[]
}
