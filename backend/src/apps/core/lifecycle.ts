import type { OrderStatus } from '@prisma/client'

import { resolveStockEffect } from '../../orders/order-stock-effects'
import type { TransitionSource } from '../../orders/order-transition.types'

/** Codes stables. Ne jamais les renommer. */
export const LIFECYCLE_CODES = [
  'PENDING',
  'POSTPONED',
  'ON_HOLD',
  'UNREACHABLE',
  'CONFIRMED',
  'AWAITING_STOCK',
  'AWAITING_PARCEL',
  'PACKING',
  'AT_FULFILLMENT',
  'READY_TO_SHIP',
  'STORE_PICKUP',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERY_FAILED',
  'LOST',
  'DELIVERED',
  'PARTIALLY_DELIVERED',
  'PAID',
  'RETURN_IN_TRANSIT',
  'RETURN_REQUESTED',
  'EXCHANGE_REQUESTED',
  'RETURN_QC',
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
  /** Sens court affiché à côté du libellé (Réglages → Workflow). */
  hint: { fr: string; en: string }
  /** Phrase complète qui explique le statut au marchand (détail Workflow). */
  explanation: { fr: string; en: string }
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
  /** Un hint externe ne peut pas atteindre ce statut par simple montée de rang. */
  externalRank: boolean
  /** Aucune expédition tant que la commande est ici. */
  blocksPreparation: boolean
}

export type LifecycleEdge = {
  from: OrderStatus
  to: OrderStatus
  actors: readonly LifecycleActor[]
}

export type LifecycleCode = (typeof LIFECYCLE_CODES)[number]

export const LIFECYCLE_STATUSES: Record<LifecycleCode, LifecycleStatus> = {
  PENDING: {
    code: 'PENDING',
    phase: 'confirmation',
    meaning: { fr: 'En attente', en: 'Pending' },
    hint: { fr: 'Nouvelle commande à traiter', en: 'New order to handle' },
    explanation: { fr: 'La commande vient d’arriver et n’a pas encore été traitée. Un agent doit appeler le client pour la confirmer.', en: 'The order just arrived and has not been handled yet. An agent must call the customer to confirm it.' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 10,
    confirmationQueue: true,
    deliveryRescueQueue: false,
    slaHours: 24,
    metrics: [],
    externalRank: true,
    blocksPreparation: false,
  },
  POSTPONED: {
    code: 'POSTPONED',
    phase: 'confirmation',
    meaning: { fr: 'À rappeler', en: 'To call back' },
    hint: { fr: 'Le client a demandé à être rappelé', en: 'The customer asked to be called back' },
    explanation: { fr: 'Le client a demandé à être rappelé plus tard, ou il hésite encore. La commande attend le prochain appel.', en: 'The customer asked to be called back later, or is still hesitating. The order waits for the next call.' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 27,
    confirmationQueue: true,
    deliveryRescueQueue: false,
    slaHours: 48,
    metrics: [],
    externalRank: true,
    blocksPreparation: false,
  },
  ON_HOLD: {
    code: 'ON_HOLD',
    phase: 'exception',
    meaning: { fr: 'En pause', en: 'On hold' },
    hint: { fr: 'Commande mise en pause', en: 'Order on hold' },
    explanation: { fr: 'La commande est mise en pause, à la demande du client ou de l’équipe. Elle ne part pas en préparation tant qu’elle est ici.', en: 'The order is paused at the customer’s or the team’s request. It does not move to preparation while here.' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 16,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 72,
    metrics: [],
    externalRank: false,
    blocksPreparation: false,
  },
  UNREACHABLE: {
    code: 'UNREACHABLE',
    phase: 'confirmation',
    meaning: { fr: 'Injoignable', en: 'Unreachable' },
    hint: { fr: 'Client injoignable', en: 'Customer unreachable' },
    explanation: { fr: 'Le client ne répond pas malgré les appels. La commande sort de la file active une fois les tentatives épuisées.', en: 'The customer does not answer despite the calls. The order leaves the active queue once attempts are exhausted.' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 15,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 72,
    metrics: [],
    externalRank: true,
    blocksPreparation: false,
  },
  CONFIRMED: {
    code: 'CONFIRMED',
    phase: 'confirmation',
    meaning: { fr: 'Confirmée', en: 'Confirmed' },
    hint: { fr: 'Commande confirmée', en: 'Order confirmed' },
    explanation: { fr: 'Le client a été appelé et a validé sa commande. Le stock est réservé et la préparation peut commencer.', en: 'The customer was called and validated the order. Stock is reserved and preparation can start.' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 20,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 24,
    metrics: ['confirmed'],
    externalRank: true,
    blocksPreparation: false,
  },

  AWAITING_STOCK: {
    code: 'AWAITING_STOCK',
    phase: 'preparation',
    meaning: { fr: 'Attente stock', en: 'Awaiting stock' },
    hint: { fr: 'En attente de stock', en: 'Awaiting stock' },
    explanation: { fr: 'La commande attend qu’un produit revienne en stock avant de pouvoir être préparée.', en: 'The order waits for a product to come back in stock before it can be prepared.' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 25,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 72,
    metrics: [],
    externalRank: true,
    blocksPreparation: false,
  },
  AWAITING_PARCEL: {
    code: 'AWAITING_PARCEL',
    phase: 'preparation',
    meaning: { fr: 'Attente colis', en: 'Awaiting parcel' },
    hint: { fr: 'En attente de colis prêts', en: 'Awaiting ready parcels' },
    explanation: {
      fr: 'La commande est confirmée mais il manque des colis prêts à réserver. Les emballeurs doivent déclarer les colis manquants.',
      en: 'The order is confirmed but ready parcels are missing. Packers must declare the missing parcels.',
    },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 24,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 48,
    metrics: [],
    externalRank: true,
    blocksPreparation: false,
  },
  PACKING: {
    code: 'PACKING',
    phase: 'preparation',
    meaning: { fr: 'En préparation', en: 'Packing' },
    hint: { fr: 'Colis en cours de préparation', en: 'Parcel being packed' },
    explanation: { fr: 'Le colis est en cours de préparation dans l’entrepôt : articles rassemblés et emballés.', en: 'The parcel is being prepared in the warehouse: items picked and packed.' },
    terminal: false,
    fulfillmentOnlyTarget: true,
    rank: 28,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 8,
    metrics: [],
    externalRank: true,
    blocksPreparation: false,
  },
  AT_FULFILLMENT: {
    code: 'AT_FULFILLMENT',
    phase: 'preparation',
    meaning: { fr: 'Envoyée au fulfillment', en: 'At fulfillment' },
    hint: { fr: 'Colis chez le prestataire', en: 'Parcel at the fulfillment partner' },
    explanation: { fr: 'Le colis a été transmis au prestataire fulfillment, qui prend le relais pour la suite.', en: 'The parcel was handed to the fulfillment partner, who takes over from here.' },
    terminal: false,
    fulfillmentOnlyTarget: true,
    rank: 26,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 48,
    metrics: [],
    externalRank: true,
    blocksPreparation: false,
  },
  READY_TO_SHIP: {
    code: 'READY_TO_SHIP',
    phase: 'preparation',
    meaning: { fr: 'Prêt à expédier', en: 'Ready to ship' },
    hint: { fr: 'Prêt à expédier, en attente du livreur', en: 'Ready to ship, awaiting courier' },
    explanation: { fr: 'Le colis est prêt et emballé. Il attend le passage du livreur.', en: 'The parcel is ready and packed. It waits for the courier pickup.' },
    terminal: false,
    fulfillmentOnlyTarget: true,
    rank: 30,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 12,
    metrics: [],
    externalRank: true,
    blocksPreparation: false,
  },
  STORE_PICKUP: {
    code: 'STORE_PICKUP',
    phase: 'transit',
    meaning: { fr: 'Retrait sur place', en: 'Store pickup' },
    hint: { fr: 'À récupérer sur place par le client', en: 'To be picked up in store' },
    explanation: { fr: 'La commande est à retirer sur place par le client, au magasin ou au point de retrait.', en: 'The order is to be picked up in person by the customer, in store or at a pickup point.' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 32,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 72,
    metrics: [],
    externalRank: false,
    blocksPreparation: false,
  },
  SHIPPED: {
    code: 'SHIPPED',
    phase: 'transit',
    meaning: { fr: 'Expédiée', en: 'Shipped' },
    hint: { fr: 'Expédiée et en transit', en: 'Shipped and in transit' },
    explanation: { fr: 'Le colis a été remis au livreur et est en transit vers la ville du client.', en: 'The parcel was handed to the courier and is in transit to the customer’s city.' },
    terminal: false,
    fulfillmentOnlyTarget: true,
    rank: 40,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 72,
    metrics: [],
    externalRank: true,
    blocksPreparation: false,
  },
  OUT_FOR_DELIVERY: {
    code: 'OUT_FOR_DELIVERY',
    phase: 'transit',
    meaning: { fr: 'En livraison', en: 'Out for delivery' },
    hint: { fr: 'En tournée de livraison', en: 'Out for delivery' },
    explanation: { fr: 'Le colis est en tournée aujourd’hui avec le livreur.', en: 'The parcel is out on today’s delivery round.' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 45,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 24,
    metrics: [],
    externalRank: true,
    blocksPreparation: false,
  },
  DELIVERY_FAILED: {
    code: 'DELIVERY_FAILED',
    phase: 'exception',
    meaning: { fr: 'Échec livraison', en: 'Delivery failed' },
    hint: { fr: 'Échec de livraison, à relancer', en: 'Delivery failed, to follow up' },
    explanation: { fr: 'Le livreur n’a pas pu remettre le colis (absence, adresse, refus). La commande est à relancer rapidement.', en: 'The courier could not hand over the parcel (absence, address, refusal). The order needs a quick follow-up.' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 47,
    confirmationQueue: false,
    deliveryRescueQueue: true,
    slaHours: 48,
    metrics: [],
    externalRank: true,
    blocksPreparation: false,
  },
  LOST: {
    code: 'LOST',
    phase: 'exception',
    meaning: { fr: 'Perdue', en: 'Lost' },
    hint: { fr: 'Perdue en transit', en: 'Lost in transit' },
    explanation: { fr: 'Le livreur a déclaré le colis perdu. Il faut un geste commercial ou une réexpédition.', en: 'The courier declared the parcel lost. A commercial gesture or a reshipment is needed.' },
    terminal: true,
    fulfillmentOnlyTarget: false,
    rank: 90,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: null,
    metrics: [],
    externalRank: false,
    blocksPreparation: false,
  },
  DELIVERED: {
    code: 'DELIVERED',
    phase: 'outcome',
    meaning: { fr: 'Livrée', en: 'Delivered' },
    hint: { fr: 'Livraison terminée', en: 'Delivery completed' },
    explanation: { fr: 'Le client a reçu son colis et payé en espèces à la livraison. Il reste au livreur à reverser l’argent au marchand (Encaissement reçu).', en: 'The customer received the parcel and paid cash on delivery. The courier still has to transfer the money to the merchant (COD collected).' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 50,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 168,
    metrics: ['delivered'],
    externalRank: true,
    blocksPreparation: false,
  },
  PARTIALLY_DELIVERED: {
    code: 'PARTIALLY_DELIVERED',
    phase: 'outcome',
    meaning: { fr: 'Partiellement livrée', en: 'Partially delivered' },
    hint: { fr: 'Livrée en partie', en: 'Partially delivered' },
    explanation: { fr: 'Une partie seulement des articles a été livrée. Le reste suit ou fait l’objet d’un avoir.', en: 'Only part of the items was delivered. The rest follows or becomes a credit note.' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 52,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 72,
    metrics: ['delivered'],
    externalRank: false,
    blocksPreparation: false,
  },
  PAID: {
    code: 'PAID',
    phase: 'outcome',
    // After Lead est COD uniquement : PAID = l’argent du contre-remboursement
    // a été reversé au marchand par le transporteur / le fulfillment.
    meaning: { fr: 'Encaissement reçu', en: 'COD collected' },
    hint: { fr: 'Montant COD reçu du livreur', en: 'COD cash received from the courier' },
    explanation: { fr: 'Le livreur ou le prestataire fulfillment a reversé au marchand l’argent encaissé à la livraison. Posé par la réconciliation livreur/fulfillment, ou manuellement par un responsable avec montant et référence.', en: 'The courier or fulfillment partner transferred the cash collected on delivery to the merchant. Set by courier/fulfillment reconciliation, or manually by an owner/admin with amount and reference.' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 50,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: null,
    metrics: ['delivered'],
    externalRank: true,
    blocksPreparation: false,
  },

  RETURN_IN_TRANSIT: {
    code: 'RETURN_IN_TRANSIT',
    phase: 'exception',
    meaning: { fr: 'Retour en cours', en: 'Return in transit' },
    hint: { fr: 'Retour en route vers nous', en: 'Return on its way back' },
    explanation: { fr: 'Le colis repart vers nous. Il sera contrôlé à réception avant toute décision.', en: 'The parcel is on its way back to us. It will be checked on arrival before any decision.' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 55,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 72,
    metrics: [],
    externalRank: true,
    blocksPreparation: false,
  },
  RETURN_REQUESTED: {
    code: 'RETURN_REQUESTED',
    phase: 'exception',
    meaning: { fr: 'Retour demandé', en: 'Return requested' },
    hint: { fr: 'Retour demandé par le client', en: 'Return requested by the customer' },
    explanation: { fr: 'Le client a demandé un retour. Il faut organiser la récupération du colis.', en: 'The customer requested a return. The parcel pickup has to be arranged.' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 56,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 48,
    metrics: [],
    externalRank: false,
    blocksPreparation: false,
  },
  EXCHANGE_REQUESTED: {
    code: 'EXCHANGE_REQUESTED',
    phase: 'exception',
    meaning: { fr: 'Échange demandé', en: 'Exchange requested' },
    hint: { fr: 'Échange demandé par le client', en: 'Exchange requested by the customer' },
    explanation: { fr: 'Le client veut échanger un article. Un retour et une nouvelle expédition sont à organiser.', en: 'The customer wants an exchange. A return and a new shipment have to be arranged.' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 56,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 48,
    metrics: [],
    externalRank: false,
    blocksPreparation: false,
  },
  RETURN_QC: {
    code: 'RETURN_QC',
    phase: 'exception',
    meaning: { fr: 'Contrôle retour', en: 'Return quality check' },
    hint: { fr: 'Contrôle qualité du retour', en: 'Return quality check' },
    explanation: { fr: 'Le colis retourné est arrivé et attend un contrôle qualité, article par article.', en: 'The returned parcel arrived and waits for quality control, item by item.' },
    terminal: false,
    fulfillmentOnlyTarget: false,
    rank: 58,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: 24,
    metrics: [],
    externalRank: false,
    blocksPreparation: false,
  },
  RETURNED: {
    code: 'RETURNED',
    phase: 'outcome',
    meaning: { fr: 'Retournée', en: 'Returned' },
    hint: { fr: 'Retour reçu', en: 'Return received' },
    explanation: { fr: 'Le retour est reçu et contrôlé. Les articles revendables repartent en stock.', en: 'The return is received and checked. Resellable items go back into stock.' },
    terminal: true,
    fulfillmentOnlyTarget: false,
    rank: 60,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: null,
    metrics: ['returned'],
    externalRank: true,
    blocksPreparation: false,
  },
  CANCELLED: {
    code: 'CANCELLED',
    phase: 'outcome',
    meaning: { fr: 'Annulée', en: 'Cancelled' },
    hint: { fr: 'Commande annulée', en: 'Order cancelled' },
    explanation: { fr: 'La commande est annulée : elle ne sera ni préparée ni livrée, et la réservation de stock est libérée.', en: 'The order is cancelled: it will not be prepared nor delivered, and the stock reservation is released.' },
    terminal: true,
    fulfillmentOnlyTarget: false,
    rank: 100,
    confirmationQueue: false,
    deliveryRescueQueue: false,
    slaHours: null,
    metrics: [],
    externalRank: true,
    blocksPreparation: false,
  },
}

const agent = ['agent', 'system'] as const
const pipe = ['fulfillment', 'carrier'] as const
const road = ['agent', 'system', 'carrier', 'fulfillment'] as const

/** Arêtes explicites. Le canal peut en plus monter le rang ou annuler tôt. */
export const LIFECYCLE_EDGES: readonly LifecycleEdge[] = [
  { from: 'PENDING', to: 'CONFIRMED', actors: agent },
  { from: 'PENDING', to: 'AWAITING_STOCK', actors: agent },
  { from: 'PENDING', to: 'AWAITING_PARCEL', actors: agent },
  { from: 'PENDING', to: 'POSTPONED', actors: agent },
  { from: 'PENDING', to: 'CANCELLED', actors: agent },
  { from: 'PENDING', to: 'UNREACHABLE', actors: agent },
  { from: 'CONFIRMED', to: 'AWAITING_STOCK', actors: agent },
  { from: 'CONFIRMED', to: 'AWAITING_PARCEL', actors: agent },
  { from: 'CONFIRMED', to: 'POSTPONED', actors: agent },
  { from: 'CONFIRMED', to: 'CANCELLED', actors: agent },
  { from: 'CONFIRMED', to: 'PACKING', actors: pipe },
  { from: 'CONFIRMED', to: 'READY_TO_SHIP', actors: pipe },
  { from: 'CONFIRMED', to: 'AT_FULFILLMENT', actors: pipe },
  { from: 'AWAITING_STOCK', to: 'PENDING', actors: agent },
  { from: 'AWAITING_STOCK', to: 'CONFIRMED', actors: agent },
  { from: 'AWAITING_STOCK', to: 'POSTPONED', actors: agent },
  { from: 'AWAITING_STOCK', to: 'CANCELLED', actors: agent },
  { from: 'AWAITING_STOCK', to: 'PACKING', actors: pipe },
  { from: 'AWAITING_STOCK', to: 'AT_FULFILLMENT', actors: pipe },
  { from: 'AWAITING_PARCEL', to: 'PENDING', actors: agent },
  { from: 'AWAITING_PARCEL', to: 'CONFIRMED', actors: agent },
  { from: 'AWAITING_PARCEL', to: 'POSTPONED', actors: agent },
  { from: 'AWAITING_PARCEL', to: 'CANCELLED', actors: agent },
  { from: 'AWAITING_PARCEL', to: 'PACKING', actors: pipe },
  { from: 'AWAITING_PARCEL', to: 'READY_TO_SHIP', actors: pipe },
  { from: 'AWAITING_PARCEL', to: 'AT_FULFILLMENT', actors: pipe },
  { from: 'AT_FULFILLMENT', to: 'CANCELLED', actors: [...agent, ...pipe] },
  { from: 'AT_FULFILLMENT', to: 'POSTPONED', actors: agent },
  { from: 'AT_FULFILLMENT', to: 'SHIPPED', actors: pipe },
  { from: 'AT_FULFILLMENT', to: 'OUT_FOR_DELIVERY', actors: pipe },
  { from: 'AT_FULFILLMENT', to: 'DELIVERED', actors: pipe },
  { from: 'AT_FULFILLMENT', to: 'DELIVERY_FAILED', actors: pipe },
  { from: 'AT_FULFILLMENT', to: 'RETURN_IN_TRANSIT', actors: pipe },
  { from: 'PACKING', to: 'AWAITING_STOCK', actors: agent },
  { from: 'PACKING', to: 'AWAITING_PARCEL', actors: agent },
  { from: 'PACKING', to: 'CONFIRMED', actors: agent },
  { from: 'PACKING', to: 'POSTPONED', actors: agent },
  { from: 'PACKING', to: 'CANCELLED', actors: agent },
  { from: 'PACKING', to: 'READY_TO_SHIP', actors: pipe },
  { from: 'READY_TO_SHIP', to: 'CONFIRMED', actors: agent },
  { from: 'READY_TO_SHIP', to: 'AWAITING_STOCK', actors: agent },
  { from: 'READY_TO_SHIP', to: 'AWAITING_PARCEL', actors: agent },
  { from: 'READY_TO_SHIP', to: 'POSTPONED', actors: agent },
  { from: 'READY_TO_SHIP', to: 'CANCELLED', actors: agent },
  { from: 'READY_TO_SHIP', to: 'SHIPPED', actors: pipe },
  { from: 'POSTPONED', to: 'PENDING', actors: agent },
  { from: 'POSTPONED', to: 'CONFIRMED', actors: agent },
  { from: 'POSTPONED', to: 'AWAITING_STOCK', actors: agent },
  { from: 'POSTPONED', to: 'AWAITING_PARCEL', actors: agent },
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
  { from: 'OUT_FOR_DELIVERY', to: 'CANCELLED', actors: ['carrier', 'fulfillment', 'system'] },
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
  { from: 'CANCELLED', to: 'AWAITING_PARCEL', actors: agent },
  { from: 'RETURN_IN_TRANSIT', to: 'RETURNED', actors: road },
  { from: 'RETURN_IN_TRANSIT', to: 'DELIVERED', actors: road },
  { from: 'UNREACHABLE', to: 'PENDING', actors: agent },
  { from: 'UNREACHABLE', to: 'CANCELLED', actors: agent },
  { from: 'PENDING', to: 'ON_HOLD', actors: agent },
  { from: 'CONFIRMED', to: 'ON_HOLD', actors: agent },
  { from: 'AWAITING_STOCK', to: 'ON_HOLD', actors: agent },
  { from: 'AWAITING_PARCEL', to: 'ON_HOLD', actors: agent },
  { from: 'PACKING', to: 'ON_HOLD', actors: agent },
  { from: 'AT_FULFILLMENT', to: 'ON_HOLD', actors: agent },
  { from: 'READY_TO_SHIP', to: 'ON_HOLD', actors: agent },
  { from: 'POSTPONED', to: 'ON_HOLD', actors: agent },
  { from: 'UNREACHABLE', to: 'ON_HOLD', actors: agent },
  { from: 'SHIPPED', to: 'PARTIALLY_DELIVERED', actors: road },
  { from: 'SHIPPED', to: 'LOST', actors: road },
  { from: 'SHIPPED', to: 'ON_HOLD', actors: agent },
  { from: 'OUT_FOR_DELIVERY', to: 'PARTIALLY_DELIVERED', actors: road },
  { from: 'OUT_FOR_DELIVERY', to: 'LOST', actors: road },
  { from: 'OUT_FOR_DELIVERY', to: 'ON_HOLD', actors: agent },
  { from: 'DELIVERY_FAILED', to: 'LOST', actors: road },
  { from: 'DELIVERY_FAILED', to: 'ON_HOLD', actors: agent },
  { from: 'DELIVERED', to: 'PARTIALLY_DELIVERED', actors: road },
  { from: 'DELIVERED', to: 'ON_HOLD', actors: agent },
  { from: 'PARTIALLY_DELIVERED', to: 'PAID', actors: agent },
  { from: 'PARTIALLY_DELIVERED', to: 'RETURN_IN_TRANSIT', actors: road },
  { from: 'PARTIALLY_DELIVERED', to: 'ON_HOLD', actors: agent },
  { from: 'PAID', to: 'ON_HOLD', actors: agent },
  { from: 'RETURN_IN_TRANSIT', to: 'ON_HOLD', actors: agent },
  { from: 'LOST', to: 'SHIPPED', actors: [...pipe, 'system'] },
  { from: 'CONFIRMED', to: 'STORE_PICKUP', actors: agent },
  { from: 'READY_TO_SHIP', to: 'STORE_PICKUP', actors: agent },
  { from: 'STORE_PICKUP', to: 'DELIVERED', actors: agent },
  { from: 'STORE_PICKUP', to: 'CANCELLED', actors: agent },
  { from: 'STORE_PICKUP', to: 'ON_HOLD', actors: agent },
  { from: 'DELIVERED', to: 'RETURN_REQUESTED', actors: agent },
  { from: 'DELIVERED', to: 'EXCHANGE_REQUESTED', actors: agent },
  { from: 'PAID', to: 'RETURN_REQUESTED', actors: agent },
  { from: 'PAID', to: 'EXCHANGE_REQUESTED', actors: agent },
  { from: 'PARTIALLY_DELIVERED', to: 'RETURN_REQUESTED', actors: agent },
  { from: 'RETURN_REQUESTED', to: 'RETURN_IN_TRANSIT', actors: road },
  { from: 'RETURN_REQUESTED', to: 'DELIVERED', actors: agent },
  { from: 'RETURN_REQUESTED', to: 'ON_HOLD', actors: agent },
  { from: 'EXCHANGE_REQUESTED', to: 'RETURN_REQUESTED', actors: agent },
  { from: 'EXCHANGE_REQUESTED', to: 'DELIVERED', actors: agent },
  { from: 'EXCHANGE_REQUESTED', to: 'ON_HOLD', actors: agent },
  { from: 'RETURN_IN_TRANSIT', to: 'RETURN_QC', actors: road },
  { from: 'RETURN_QC', to: 'RETURNED', actors: road },
  { from: 'RETURN_QC', to: 'ON_HOLD', actors: agent },
]

export function lifecycleStatus(code: OrderStatus): LifecycleStatus | undefined {
  // AWAITING_PAYMENT / REFUNDED ont quitté le registre (COD uniquement) :
  // l’enum Prisma les conserve pour l’historique, ils n’ont plus d’entrée.
  return (LIFECYCLE_STATUSES as Partial<Record<OrderStatus, LifecycleStatus>>)[code]
}

export function orderStatusRank(status: OrderStatus): number {
  return lifecycleStatus(status)?.rank ?? 0
}

export function edgesFrom(from: OrderStatus, actor?: LifecycleActor): LifecycleEdge[] {
  return LIFECYCLE_EDGES.filter(
    (edge) => edge.from === from && (actor == null || edge.actors.includes(actor)),
  )
}

export function allowedNextStatuses(from: OrderStatus): OrderStatus[] {
  return edgesFrom(from, 'agent').map((edge) => edge.to)
}

/** En pause, la seule cible agent est le statut quitté. */
export function allowedNextStatusesForOrder(
  from: OrderStatus,
  holdResumeStatus?: OrderStatus | null,
): OrderStatus[] {
  if (from === 'ON_HOLD' && holdResumeStatus) return [holdResumeStatus]
  return allowedNextStatuses(from)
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
  return lifecycleStatus(status)?.fulfillmentOnlyTarget === true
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
  if (source === 'shipping' || source === 'scan' || source === 'reconciliation' || source === 'wms') {
    return 'fulfillment'
  }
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
  // Encaissement COD : jamais depuis un canal. La garde rôle + montant +
  // référence pour le chemin manuel vit dans OrderTransitionService.
  if (to === 'PAID') return source !== 'webhook'
  if (from === 'ON_HOLD') return source !== 'webhook'
  if (lifecycleStatus(from)?.blocksPreparation && isPreparationTarget(to)) {
    return canTransition(from, to)
  }
  if (source === 'system') {
    if (canTransition(from, to)) return true
    if (from === 'AWAITING_STOCK' && (to === 'CONFIRMED' || to === 'PENDING')) return true
    if (from === 'AWAITING_PARCEL' && (to === 'CONFIRMED' || to === 'PENDING')) return true
    return false
  }
  if (source === 'webhook' || allowExternalRank) {
    if (to === 'CANCELLED' && canCancelFromExternal(from)) return true
    if (orderStatusRank(to) > orderStatusRank(from) && lifecycleStatus(to)?.externalRank) return true
    if (canTransition(from, to)) return true
    return false
  }
  if (
    source === 'shipping' ||
    source === 'scan' ||
    source === 'courier' ||
    source === 'reconciliation' ||
    source === 'wms'
  ) {
    if (canFulfillmentTransition(from, to)) return true
    if (canTransition(from, to)) return true
    return false
  }
  return canTransition(from, to)
}

const PREPARATION_TARGETS = new Set<OrderStatus>([
  'PACKING',
  'AT_FULFILLMENT',
  'READY_TO_SHIP',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
])

function isPreparationTarget(status: OrderStatus): boolean {
  return PREPARATION_TARGETS.has(status)
}

/** Tags de signalement. Ce ne sont pas des statuts. */
export const ORDER_FLAG_TAGS = ['suspect', 'duplicate', 'online_payment'] as const

export function edgeStockEffect(from: OrderStatus, to: OrderStatus) {
  return resolveStockEffect(from, to)
}

export function publicLifecycle() {
  return {
    version: 2,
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
        externalRank: row.externalRank,
        blocksPreparation: row.blocksPreparation,
        agentTransitions: allowedNextStatuses(code),
        fulfillmentTransitions: fulfillmentNextStatuses(code),
      }
    }),
    attributes: {
      cancelReasons: ['CUSTOMER', 'DUPLICATE', 'OUT_OF_STOCK', 'FRAUD', 'PRICING', 'OTHER'],
      deliveryFailureReasons: ['CUSTOMER_UNAVAILABLE', 'WRONG_ADDRESS', 'REFUSED', 'CARRIER_DELAY', 'OTHER'],
      returnReasons: ['CHANGED_MIND', 'DAMAGED', 'WRONG_ITEM', 'NOT_AS_DESCRIBED', 'PARTIAL_REFUSAL', 'OTHER'],
      flags: ORDER_FLAG_TAGS,
      exchangeOfOrderId: true,
      deliveryRescheduleAt: true,
      carrierClaim: true,
    },
  }
}
