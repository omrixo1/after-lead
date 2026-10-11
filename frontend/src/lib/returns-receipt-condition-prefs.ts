import type { ReturnReceiptCondition } from '@/lib/returns-api'

const STORAGE_KEY = 'erp.returns.receipt-condition.v1'

let memoryCached: ReturnReceiptCondition | undefined

export function getReturnsReceiptCondition(): ReturnReceiptCondition {
  if (memoryCached !== undefined) return memoryCached
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    memoryCached = v === 'DAMAGED' ? 'DAMAGED' : 'SELLABLE'
  } catch {
    memoryCached = 'SELLABLE'
  }
  return memoryCached
}

export function setReturnsReceiptCondition(condition: ReturnReceiptCondition): void {
  memoryCached = condition
  try {
    localStorage.setItem(STORAGE_KEY, condition)
  } catch {
    // no-op
  }
}

export function returnReceiptConditionLabel(condition: ReturnReceiptCondition | null | undefined): string {
  if (condition === 'DAMAGED') return 'Endommagé'
  if (condition === 'SELLABLE') return 'Vendable'
  return '—'
}

/** Libellé badge réception (onglet Reçus). */
export function returnReceiptReceivedSummary(row: {
  returnReceivedAt: string | null
  returnReceiptCondition: ReturnReceiptCondition | null
  stockReintegrated: boolean
  fulfillmentCenter: boolean
}): string | null {
  if (!row.returnReceivedAt) return null
  if (row.fulfillmentCenter && !row.stockReintegrated) {
    return 'Reçu — stock géré par le FC'
  }
  if (row.stockReintegrated && row.returnReceiptCondition === 'DAMAGED') {
    return 'Reçu — endommagé'
  }
  if (row.stockReintegrated) {
    return 'Reçu — stock réintégré'
  }
  return 'Reçu'
}
