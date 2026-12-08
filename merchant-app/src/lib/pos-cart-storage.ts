import type { PosCartLine } from '@/lib/pos-api'
import {
  clearAllPosCartsIdb,
  clearPosCartIdb,
  loadPosCartFromIdb,
  savePosCartToIdb,
  type OfflineQueueScope,
} from '@/lib/offline-queues'
import { storagePlainRemoveEither } from '@/lib/storage'

/** Legacy unscoped key — cleared on wipe / migration. */
export const POS_CART_LEGACY_KEY = 'erp_pos_cart_v1'

export type PosCartState = {
  lines: PosCartLine[]
  customerName: string
  customerPhone: string
  discountKind: 'amount' | 'percent' | null
  discountValue: number | null
}

export type PosCartScope = {
  tenantId: string
  userId: string
}

/** In-memory mirror for instant reads within the tab. */
const memory = new Map<string, PosCartState>()
const idbHydrated = new Set<string>()

function memoryKey(scope: PosCartScope): string {
  return `${scope.tenantId}:${scope.userId}`
}

function scopeKey(scope: PosCartScope): OfflineQueueScope {
  return { tenantId: scope.tenantId, userId: scope.userId }
}

export function loadPosCart(scope: PosCartScope | null | undefined): PosCartState | null {
  if (!scope?.tenantId || !scope?.userId) return null
  const key = memoryKey(scope)
  const mem = memory.get(key)
  if (mem) return mem
  if (!idbHydrated.has(key)) {
    idbHydrated.add(key)
    void loadPosCartFromIdb(scopeKey(scope))
      .then((cart) => {
        if (cart) memory.set(key, cart)
      })
      .catch(() => undefined)
  }
  return null
}

export async function hydratePosCart(scope: PosCartScope | null | undefined): Promise<PosCartState | null> {
  if (!scope?.tenantId || !scope?.userId) return null
  const key = memoryKey(scope)
  const mem = memory.get(key)
  if (mem) return mem
  const cart = await loadPosCartFromIdb(scopeKey(scope))
  idbHydrated.add(key)
  if (cart) memory.set(key, cart)
  return cart
}

export function savePosCart(scope: PosCartScope | null | undefined, cart: PosCartState): void {
  if (!scope?.tenantId || !scope?.userId) return
  const key = memoryKey(scope)
  memory.set(key, cart)
  idbHydrated.add(key)
  void savePosCartToIdb(scopeKey(scope), cart).catch(() => undefined)
}

export function clearPosCart(scope: PosCartScope | null | undefined): void {
  if (!scope?.tenantId || !scope?.userId) {
    clearLegacyPosCart()
    return
  }
  const key = memoryKey(scope)
  memory.delete(key)
  idbHydrated.delete(key)
  void clearPosCartIdb(scopeKey(scope)).catch(() => undefined)
  clearLegacyPosCart()
}

/** Drop in-tab mirrors only (workspace switch — IDB carts kept per scope). */
export function clearPosCartMemory(): void {
  memory.clear()
  idbHydrated.clear()
}

/** Remove every scoped cart (logout / version wipe). */
export function clearAllPosCarts(): void {
  clearPosCartMemory()
  void clearAllPosCartsIdb().catch(() => undefined)
  clearLegacyPosCart()
}

export function clearLegacyPosCart(): void {
  try {
    storagePlainRemoveEither(POS_CART_LEGACY_KEY)
  } catch {
    /* ignore */
  }
}