import type { OrderStatus } from '@prisma/client'

import { LIFECYCLE_EDGES } from '../apps/core/lifecycle'

/** Compartiments de stock (buckets) — voir InventoryLevel. */
export const STOCK_BUCKETS = [
  'DISPONIBLE',
  'ENGAGE',
  'QC',
  'ENDOMMAGE',
  'SECURITE',
  'ENTRANT',
  'RETIRE',
] as const
export type StockBucket = (typeof STOCK_BUCKETS)[number]

export const STOCK_BUCKET_LABEL_FR: Record<StockBucket, string> = {
  DISPONIBLE: 'Disponible',
  ENGAGE: 'Engagé',
  QC: 'Contrôle qualité',
  ENDOMMAGE: 'Endommagé',
  SECURITE: 'Stock de sécurité',
  ENTRANT: 'Entrant',
  RETIRE: 'Retiré',
}

export type StockRuleAction =
  | 'RESERVE'
  | 'DEDUCT'
  | 'RESTOCK'
  | 'TO_QC'
  | 'TO_DAMAGED'
  | 'NONE'
  | 'CUSTOM'

export const STOCK_RULE_ACTIONS: StockRuleAction[] = [
  'RESERVE',
  'DEDUCT',
  'RESTOCK',
  'TO_QC',
  'TO_DAMAGED',
  'NONE',
  'CUSTOM',
]

export const STOCK_RULE_ACTION_LABEL_FR: Record<StockRuleAction, string> = {
  RESERVE: 'Réserver',
  DEDUCT: 'Sortir du stock',
  RESTOCK: 'Remettre en stock',
  TO_QC: 'Envoyer en contrôle qualité',
  TO_DAMAGED: 'Marquer endommagé',
  NONE: 'Ne rien faire',
  CUSTOM: 'Personnalisé',
}

export type StockRuleRow = {
  id: string
  triggerStageId: string | null
  triggerStatus: OrderStatus | null
  action: StockRuleAction
  fromBucket: StockBucket | null
  toBucket: StockBucket | null
  undoPrevious: boolean
  enabled: boolean
  isDefault: boolean
  position: number
}

/** Mouvement affiché dans le tableau (chips compartiment → compartiment). */
export function ruleMovement(rule: Pick<StockRuleRow, 'action' | 'fromBucket' | 'toBucket' | 'undoPrevious'>): {
  kind: 'move' | 'undo' | 'none'
  from?: StockBucket
  to?: StockBucket
} {
  switch (rule.action) {
    case 'RESERVE':
      return { kind: 'move', from: 'DISPONIBLE', to: 'ENGAGE' }
    case 'DEDUCT':
      return { kind: 'move', from: 'ENGAGE', to: 'RETIRE' }
    case 'TO_QC':
      return { kind: 'move', from: 'RETIRE', to: 'QC' }
    case 'TO_DAMAGED':
      return { kind: 'move', from: 'RETIRE', to: 'ENDOMMAGE' }
    case 'RESTOCK':
      return { kind: 'undo' }
    case 'CUSTOM':
      return rule.undoPrevious
        ? { kind: 'undo' }
        : { kind: 'move', from: rule.fromBucket ?? 'DISPONIBLE', to: rule.toBucket ?? 'ENGAGE' }
    default:
      return { kind: 'none' }
  }
}

/** Phrase claire affichée sous chaque règle et en direct dans le tiroir. */
export function ruleSentence(
  rule: Pick<StockRuleRow, 'action' | 'fromBucket' | 'toBucket' | 'undoPrevious'>,
  triggerLabel: string,
): string {
  const when = `Quand une commande arrive à « ${triggerLabel} »`
  switch (rule.action) {
    case 'RESERVE':
      return `${when}, ses articles sont réservés et ne peuvent plus être vendus.`
    case 'DEDUCT':
      return `${when}, ses articles sortent définitivement du stock.`
    case 'RESTOCK':
      return `${when}, tous les mouvements de stock précédents de la commande sont annulés : les articles redeviennent disponibles.`
    case 'TO_QC':
      return `${when}, ses articles rentrent en contrôle qualité et ne peuvent pas être vendus tant que le contrôle n'est pas terminé.`
    case 'TO_DAMAGED':
      return `${when}, ses articles sont marqués endommagés et ne peuvent plus être vendus.`
    case 'NONE':
      return `${when}, le stock ne bouge pas.`
    case 'CUSTOM': {
      if (rule.undoPrevious) {
        return `${when}, les mouvements précédents sont d'abord annulés, puis les articles passent de « ${STOCK_BUCKET_LABEL_FR[rule.fromBucket ?? 'DISPONIBLE']} » à « ${STOCK_BUCKET_LABEL_FR[rule.toBucket ?? 'ENGAGE']} ».`
      }
      return `${when}, ses articles passent de « ${STOCK_BUCKET_LABEL_FR[rule.fromBucket ?? 'DISPONIBLE']} » à « ${STOCK_BUCKET_LABEL_FR[rule.toBucket ?? 'ENGAGE']} ».`
    }
  }
}

/**
 * Règles par défaut (Source « Par défaut »), équivalentes au comportement
 * historique : réserver à la confirmation, sortir à l'expédition, tout
 * remettre en stock à l'annulation / au retour, contrôle qualité dédié.
 * L'échec de livraison ne touche à rien par défaut (attente de la réception
 * du retour) — le marchand peut le passer en « Remettre en stock ».
 */
/**
 * Règle applicable à une transition : le déclencheur « étape » fait autorité,
 * sinon repli sur le déclencheur « statut global ». Première par position.
 */
export function resolveStockRule(
  rules: StockRuleRow[],
  stageId: string | null,
  status: OrderStatus,
): StockRuleRow | null {
  const enabled = rules.filter((r) => r.enabled)
  if (stageId) {
    const byStage = enabled.find((r) => r.triggerStageId === stageId)
    if (byStage) return byStage
  }
  return enabled.find((r) => !r.triggerStageId && r.triggerStatus === status) ?? null
}

export const DEFAULT_STOCK_RULE_DEFS: Array<{
  triggerStatus: OrderStatus
  action: StockRuleAction
  position: number
}> = [
  { triggerStatus: 'CONFIRMED', action: 'RESERVE', position: 10 },
  { triggerStatus: 'SHIPPED', action: 'DEDUCT', position: 20 },
  { triggerStatus: 'DELIVERY_FAILED', action: 'NONE', position: 30 },
  { triggerStatus: 'CANCELLED', action: 'RESTOCK', position: 40 },
  { triggerStatus: 'RETURN_QC', action: 'TO_QC', position: 50 },
  { triggerStatus: 'RETURNED', action: 'RESTOCK', position: 60 },
]

type Phase = 'free' | 'reserved' | 'out' | 'qc' | 'damaged'
type PhaseKind = 'reserve' | 'deduct' | 'restock' | 'toqc' | 'todamaged' | 'neutral'

/** Effet d'une règle sur la phase du stock d'une commande (validation). */
function phaseEffect(
  rule: Pick<StockRuleRow, 'action' | 'fromBucket' | 'toBucket'>,
): { kind: PhaseKind; needs: Phase[] | null; to: Phase | null; label: string } {
  switch (rule.action) {
    case 'RESERVE':
      return { kind: 'reserve', needs: ['free'], to: 'reserved', label: 'réserver' }
    case 'DEDUCT':
      return { kind: 'deduct', needs: ['reserved'], to: 'out', label: 'sortir du stock' }
    case 'RESTOCK':
      return { kind: 'restock', needs: ['reserved', 'out', 'qc', 'damaged'], to: 'free', label: 'remettre en stock' }
    case 'TO_QC':
      return { kind: 'toqc', needs: ['out', 'reserved'], to: 'qc', label: 'envoyer en contrôle qualité' }
    case 'TO_DAMAGED':
      return { kind: 'todamaged', needs: ['out', 'reserved', 'qc'], to: 'damaged', label: 'marquer endommagé' }
    case 'CUSTOM': {
      if (rule.fromBucket === 'DISPONIBLE' && rule.toBucket === 'ENGAGE') {
        return { kind: 'reserve', needs: ['free'], to: 'reserved', label: 'réserver (personnalisé)' }
      }
      if (rule.fromBucket === 'ENGAGE' && rule.toBucket === 'RETIRE') {
        return { kind: 'deduct', needs: ['reserved'], to: 'out', label: 'sortir du stock (personnalisé)' }
      }
      if (rule.toBucket === 'DISPONIBLE') {
        return { kind: 'restock', needs: ['reserved', 'out', 'qc', 'damaged'], to: 'free', label: 'remettre en stock (personnalisé)' }
      }
      if (rule.toBucket === 'QC') {
        return { kind: 'toqc', needs: ['out', 'reserved', 'free'], to: 'qc', label: 'contrôle qualité (personnalisé)' }
      }
      if (rule.toBucket === 'ENDOMMAGE') {
        return { kind: 'todamaged', needs: ['out', 'reserved', 'qc', 'free'], to: 'damaged', label: 'endommagé (personnalisé)' }
      }
      return { kind: 'neutral', needs: null, to: null, label: 'déplacer (personnalisé)' }
    }
    default:
      return { kind: 'neutral', needs: null, to: null, label: 'ne rien faire' }
  }
}

const CANONICAL_PATHS: OrderStatus[][] = [
  ['PENDING', 'CONFIRMED', 'PACKING', 'READY_TO_SHIP', 'SHIPPED', 'DELIVERED', 'RETURN_IN_TRANSIT', 'RETURNED'],
  ['PENDING', 'CONFIRMED', 'CANCELLED'],
  ['PENDING', 'CONFIRMED', 'PACKING', 'READY_TO_SHIP', 'SHIPPED', 'DELIVERY_FAILED', 'RETURN_IN_TRANSIT', 'RETURN_QC', 'RETURNED'],
  ['PENDING', 'CONFIRMED', 'PACKING', 'READY_TO_SHIP', 'SHIPPED', 'DELIVERY_FAILED', 'RETURN_IN_TRANSIT', 'RETURNED'],
  ['PENDING', 'CONFIRMED', 'STORE_PICKUP', 'DELIVERED'],
  ['PENDING', 'CONFIRMED', 'STORE_PICKUP', 'CANCELLED'],
  ['PENDING', 'CONFIRMED', 'PACKING', 'READY_TO_SHIP', 'SHIPPED', 'CANCELLED'],
]

/**
 * Validation de l'ensemble des règles actives (mêmes garanties que
 * l'historique) : aucun chemin canonique ne peut déduire deux fois,
 * libérer sans avoir réservé, ni rester engagé/sorti à la fin.
 * Les règles par étape sont résolues vers leur statut global pour le contrôle.
 */
export function validateStockRuleSet(
  rules: StockRuleRow[],
  stageStatus: (stageId: string) => OrderStatus | null,
): string | null {
  const active = rules.filter((r) => r.enabled)
  const byStatus = new Map<OrderStatus, StockRuleRow[]>()
  for (const rule of active) {
    const status = rule.triggerStageId
      ? stageStatus(rule.triggerStageId)
      : rule.triggerStatus
    if (!status) continue
    const list = byStatus.get(status) ?? []
    list.push(rule)
    byStatus.set(status, list)
  }

  for (const path of CANONICAL_PATHS) {
    let phase: Phase = 'free'
    for (let i = 0; i < path.length - 1; i++) {
      const from = path[i]!
      const to = path[i + 1]!
      if (!LIFECYCLE_EDGES.some((edge) => edge.from === from && edge.to === to)) {
        return `Transition inconnue ${from} → ${to}`
      }
      for (const rule of byStatus.get(to) ?? []) {
        const effect = phaseEffect(rule)
        if (!effect.needs || !effect.to) continue
        if (effect.needs.includes(phase)) {
          phase = effect.to
          continue
        }
        // Remise en stock / contrôle qualité / endommagé : ces actions sont
        // bornées par le registre (elles n’annulent que ce qui existe) —
        // hors phase, ce sont des no-op sûrs, jamais des créations de stock.
        if (
          effect.kind === 'restock' ||
          effect.kind === 'toqc' ||
          effect.kind === 'todamaged'
        ) {
          continue
        }
        if (effect.kind === 'reserve') {
          return 'Une réserve se superpose à un stock déjà engagé (double déduction possible).'
        }
        if (effect.kind === 'deduct') {
          return phase === 'out'
            ? 'Le stock sortirait une seconde fois (double déduction).'
            : 'Le stock sortirait sans réserve préalable.'
        }
        return `L’action « ${effect.label} » intervient alors que le stock n’est pas dans l’état attendu.`
      }
    }
    const end = path[path.length - 1]!
    if ((end === 'CANCELLED' || end === 'RETURNED') && phase !== 'free') {
      return end === 'CANCELLED'
        ? 'L’annulation laisse le stock engagé : ajoutez une remise en stock.'
        : 'Le retour ne restitue pas le stock : ajoutez une remise en stock ou un contrôle qualité suivi d’une décision.'
    }
    // Note : un parcours « retrait magasin » peut finir livré encore réservé ;
    // le marchand peut alors déplacer la règle de sortie à « Livrée ».
  }

  const hasReserve = active.some((r) => phaseEffect(r).to === 'reserved')
  const hasRelease = active.some((r) => phaseEffect(r).to === 'free')
  if (hasReserve && !hasRelease) {
    return 'Le stock réservé ne serait jamais libéré : ajoutez une règle « Remettre en stock » (annulation / retour).'
  }
  return null
}
