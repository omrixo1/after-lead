import type { StockInitialLine } from '@/pages/products/StockActionsDialogs'

/** Entrepôt › Réception in « Réception libre » mode (product + qty, no purchase order). */
export const FREE_RECEPTION_PATH = '/app/wms/reception?mode=libre'

/** Router `state` carrying the lines to pre-fill (from Stock › Disponible). */
export type FreeReceptionState = { receiveLines?: StockInitialLine[] }

export function freeReceptionLines(state: unknown): StockInitialLine[] | undefined {
  const lines = (state as FreeReceptionState | null)?.receiveLines
  return Array.isArray(lines) && lines.length ? lines : undefined
}
