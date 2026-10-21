import { apiFetch } from '@/lib/api'
import type { OrderStatusApi } from '@/lib/orders-api'

export type StockBucket =
  | 'DISPONIBLE'
  | 'ENGAGE'
  | 'QC'
  | 'ENDOMMAGE'
  | 'SECURITE'
  | 'ENTRANT'
  | 'RETIRE'

export const STOCK_BUCKETS: StockBucket[] = [
  'DISPONIBLE',
  'ENGAGE',
  'QC',
  'ENDOMMAGE',
  'SECURITE',
  'ENTRANT',
  'RETIRE',
]

export const STOCK_BUCKET_LABEL: Record<StockBucket, string> = {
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

export const STOCK_RULE_ACTIONS: Array<{ id: StockRuleAction; label: string }> = [
  { id: 'RESERVE', label: 'Réserver' },
  { id: 'DEDUCT', label: 'Sortir du stock' },
  { id: 'RESTOCK', label: 'Remettre en stock' },
  { id: 'TO_QC', label: 'Envoyer en contrôle qualité' },
  { id: 'TO_DAMAGED', label: 'Marquer endommagé' },
  { id: 'NONE', label: 'Ne rien faire' },
  { id: 'CUSTOM', label: 'Personnalisé' },
]

export const STOCK_RULE_ACTION_LABEL: Record<StockRuleAction, string> = Object.fromEntries(
  STOCK_RULE_ACTIONS.map((a) => [a.id, a.label]),
) as Record<StockRuleAction, string>

export type StockRuleView = {
  id: string
  triggerStageId: string | null
  triggerStatus: OrderStatusApi | null
  action: StockRuleAction
  fromBucket: StockBucket | null
  toBucket: StockBucket | null
  undoPrevious: boolean
  enabled: boolean
  isDefault: boolean
  position: number
  triggerLabel: string
  sentence: string
  movement: { kind: 'move' | 'undo' | 'none'; from?: StockBucket; to?: StockBucket }
}

/** Phrase en français clair, en direct dans le tiroir (miroir du backend). */
export function stockRuleSentence(
  draft: {
    action: StockRuleAction
    fromBucket: StockBucket
    toBucket: StockBucket
    undoPrevious: boolean
  },
  triggerLabel: string,
): string {
  const when = `Quand une commande arrive à « ${triggerLabel} »`
  switch (draft.action) {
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
    case 'CUSTOM':
      return draft.undoPrevious
        ? `${when}, les mouvements précédents sont d'abord annulés, puis les articles passent de « ${STOCK_BUCKET_LABEL[draft.fromBucket]} » à « ${STOCK_BUCKET_LABEL[draft.toBucket]} ».`
        : `${when}, ses articles passent de « ${STOCK_BUCKET_LABEL[draft.fromBucket]} » à « ${STOCK_BUCKET_LABEL[draft.toBucket]} ».`
  }
}

export function fetchStockRules(token: string) {
  return apiFetch<{ items: StockRuleView[]; version: number }>('/inventory/stock-rules', { token })
}

export type StockRuleInput = {
  triggerStageId?: string | null
  triggerStatus?: OrderStatusApi | null
  action: StockRuleAction
  fromBucket?: StockBucket | null
  toBucket?: StockBucket | null
  undoPrevious?: boolean
  enabled?: boolean
}

export function createStockRule(token: string, body: StockRuleInput) {
  return apiFetch<StockRuleView>('/inventory/stock-rules', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function updateStockRule(token: string, id: string, body: Partial<StockRuleInput>) {
  return apiFetch<StockRuleView>(`/inventory/stock-rules/${id}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function deleteStockRule(token: string, id: string) {
  return apiFetch<{ ok: true }>(`/inventory/stock-rules/${id}`, { method: 'DELETE', token })
}

/** Déplacement libre entre compartiments (Inventaire : QC, rebut…). */
export function moveBucketStock(
  token: string,
  body: {
    variantId: string
    warehouseId?: string | null
    fromBucket: StockBucket
    toBucket: StockBucket
    qty: number
    reason?: string
  },
) {
  return apiFetch<{ moved: number; warehouseId: string }>('/inventory/levels/bucket-move', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}
