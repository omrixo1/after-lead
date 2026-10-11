import { listCodConfirmations, type CodOrderConfirmation } from '@/lib/shopify-api'

/** Taille des lots pour l’API confirmations (query `orderIds`) — moins d’allers-retours réseau. */
export const COD_CONFIRMATIONS_ID_CHUNK = 80

/** Laisse le thread peindre entre deux lots (léger : charge totale plus rapide qu’un idle long à chaque lot). */
export function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      window.requestIdleCallback(() => resolve(), { timeout: 48 })
    } else {
      setTimeout(resolve, 0)
    }
  })
}

/**
 * Charge les confirmations par morceaux, en priorisant les premières commandes (souvent visibles en haut du tableau).
 */
export async function forEachCodConfirmationChunk(
  token: string,
  shopDomain: string,
  orderIds: number[],
  onChunk: (rows: CodOrderConfirmation[], chunkIndex: number) => void,
  options?: {
    prioritizeFirst?: number
    signal?: AbortSignal
    tenantId?: string | null
  },
): Promise<void> {
  const seen = new Set<number>()
  const ordered: number[] = []
  const head = Math.max(0, options?.prioritizeFirst ?? 0)

  for (let i = 0; i < orderIds.length && i < head; i++) {
    const id = orderIds[i]
    if (!seen.has(id)) {
      seen.add(id)
      ordered.push(id)
    }
  }
  for (const id of orderIds) {
    if (!seen.has(id)) {
      seen.add(id)
      ordered.push(id)
    }
  }

  let chunkIndex = 0
  for (let i = 0; i < ordered.length; i += COD_CONFIRMATIONS_ID_CHUNK) {
    if (options?.signal?.aborted) return
    const chunk = ordered.slice(i, i + COD_CONFIRMATIONS_ID_CHUNK)
    const rows = await listCodConfirmations(token, shopDomain, chunk, options?.tenantId)
    if (options?.signal?.aborted) return
    onChunk(rows, chunkIndex)
    /* Après le 1er lot : céder le thread un lot sur deux (indices 1, 3, 5…). */
    if (chunkIndex >= 1 && chunkIndex % 2 === 1) {
      await yieldToMain()
    }
    chunkIndex += 1
  }
}
