import { apiFetch } from '@/lib/api'
import type { MessageKey } from '@/lib/i18n'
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

export function bucketLabelKey(bucket: StockBucket): MessageKey {
  return `stock.bucket.${bucket}` as MessageKey
}

export type StockRuleAction =
  | 'RESERVE'
  | 'DEDUCT'
  | 'RESTOCK'
  | 'TO_QC'
  | 'TO_DAMAGED'
  | 'NONE'
  | 'CUSTOM'

export const STOCK_RULE_ACTION_IDS: StockRuleAction[] = [
  'RESERVE',
  'DEDUCT',
  'RESTOCK',
  'TO_QC',
  'TO_DAMAGED',
  'NONE',
  'CUSTOM',
]

export function actionLabelKey(action: StockRuleAction): MessageKey {
  return `stockRules.action.${action}` as MessageKey
}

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

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string

/** Phrase claire recomposée via i18n (le libellé serveur reste en FR, on ne l'affiche plus). */
export function stockRuleSentence(
  draft: {
    action: StockRuleAction
    fromBucket: StockBucket
    toBucket: StockBucket
    undoPrevious: boolean
  },
  triggerLabel: string,
  t: Translate,
): string {
  switch (draft.action) {
    case 'RESERVE':
      return t('stockRules.sentence.reserve', { trigger: triggerLabel })
    case 'DEDUCT':
      return t('stockRules.sentence.deduct', { trigger: triggerLabel })
    case 'RESTOCK':
      return t('stockRules.sentence.restock', { trigger: triggerLabel })
    case 'TO_QC':
      return t('stockRules.sentence.toQc', { trigger: triggerLabel })
    case 'TO_DAMAGED':
      return t('stockRules.sentence.toDamaged', { trigger: triggerLabel })
    case 'NONE':
      return t('stockRules.sentence.none', { trigger: triggerLabel })
    case 'CUSTOM':
      return draft.undoPrevious
        ? t('stockRules.sentence.customUndo', {
            trigger: triggerLabel,
            from: t(bucketLabelKey(draft.fromBucket)),
            to: t(bucketLabelKey(draft.toBucket)),
          })
        : t('stockRules.sentence.custom', {
            trigger: triggerLabel,
            from: t(bucketLabelKey(draft.fromBucket)),
            to: t(bucketLabelKey(draft.toBucket)),
          })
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
