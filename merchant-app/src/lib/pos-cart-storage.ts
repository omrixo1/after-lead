import type { PosCartLine } from '@/lib/pos-api'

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

function storageKey(scope: PosCartScope): string {
  return `erp_pos_cart_v2:${scope.tenantId}:${scope.userId}`
}

export function loadPosCart(scope: PosCartScope | null | undefined): PosCartState | null {
  if (!scope?.tenantId || !scope?.userId) return null
  const key = storageKey(scope)
  const mem = memory.get(key)
  if (mem) return mem
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PosCartState
    memory.set(key, parsed)
    return parsed
  } catch {
    return null
  }
}

export function savePosCart(scope: PosCartScope | null | undefined, cart: PosCartState): void {
  if (!scope?.tenantId || !scope?.userId) return
  const key = storageKey(scope)
  memory.set(key, cart)
  try {
    sessionStorage.setItem(key, JSON.stringify(cart))
  } catch {
    /* quota / private mode */
  }
}

export function clearPosCart(scope: PosCartScope | null | undefined): void {
  if (!scope?.tenantId || !scope?.userId) {
    clearLegacyPosCart()
    return
  }
  const key = storageKey(scope)
  memory.delete(key)
  try {
    sessionStorage.removeItem(key)
  } catch {
    /* ignore */
  }
  clearLegacyPosCart()
}

/** Remove every scoped cart (logout / version wipe). */
export function clearAllPosCarts(): void {
  memory.clear()
  try {
    const dead: string[] = []
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i)
      if (k?.startsWith('erp_pos_cart_v2:')) dead.push(k)
    }
    for (const k of dead) sessionStorage.removeItem(k)
  } catch {
    /* ignore */
  }
  clearLegacyPosCart()
}

export function clearLegacyPosCart(): void {
  try {
    localStorage.removeItem(POS_CART_LEGACY_KEY)
    sessionStorage.removeItem(POS_CART_LEGACY_KEY)
  } catch {
    /* ignore */
  }
}
