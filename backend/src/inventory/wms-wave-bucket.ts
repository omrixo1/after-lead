import { orderPrepackSignature } from './wms-prepack-match'

export type WaveBucket = 'LABEL_ONLY' | 'MONO' | 'MULTI' | 'BLOCKED'

export type OrderLineLike = {
  variantId?: string | null
  quantity?: number | null
}

export type BucketOrder = {
  id: string
  lines: unknown
  shippingGov: string | null
  shippingCity: string | null
  boutiqueId: string | null
  carrierAccountId: string | null
  confirmedAt: Date | null
  createdAt: Date
}

/** Mono = exactement 1 ligne mappée avec qty 1. */
export function isMonoOrder(lines: unknown): boolean {
  if (!Array.isArray(lines)) return false
  const mapped: OrderLineLike[] = []
  for (const raw of lines) {
    const l = raw as OrderLineLike
    const qty = Number(l?.quantity ?? 0)
    if (!Number.isFinite(qty) || qty <= 0) continue
    if (!l.variantId) return false
    mapped.push(l)
  }
  return mapped.length === 1 && Number(mapped[0]!.quantity) === 1
}

export function unitCountOf(lines: unknown): number {
  if (!Array.isArray(lines)) return 0
  let n = 0
  for (const raw of lines) {
    const l = raw as OrderLineLike
    const qty = Number(l?.quantity ?? 0)
    if (Number.isFinite(qty) && qty > 0) n += Math.trunc(qty)
  }
  return n
}

export function primaryVariantId(lines: unknown): string | null {
  if (!Array.isArray(lines)) return null
  for (const raw of lines) {
    const l = raw as OrderLineLike
    const qty = Number(l?.quantity ?? 0)
    if (l?.variantId && Number.isFinite(qty) && qty > 0) return l.variantId
  }
  return null
}

/** Adresse minimale pour expédier (gouvernorat). */
export function isAddressBlocked(order: { shippingGov: string | null }): boolean {
  return !order.shippingGov?.trim()
}

/**
 * Classifie une commande PACKING (hors vague) :
 * LABEL_ONLY si signature template + stock prépack libre,
 * MONO / MULTI sinon, BLOCKED si adresse manquante.
 * (Le stock pickable manquant est détecté à la création de vague.)
 */
export function classifyBucket(
  order: BucketOrder,
  opts: {
    templateBySig: Map<string, { id: string; free: number }>
  },
): { bucket: WaveBucket; templateId?: string; reason?: string; signature?: string | null } {
  if (isAddressBlocked(order)) {
    return { bucket: 'BLOCKED', reason: 'ADDRESS' }
  }
  const sig = orderPrepackSignature(order.lines)
  if (sig) {
    const tpl = opts.templateBySig.get(sig)
    if (tpl && tpl.free > 0) {
      return { bucket: 'LABEL_ONLY', templateId: tpl.id, signature: sig }
    }
  }
  if (isMonoOrder(order.lines)) return { bucket: 'MONO', signature: sig }
  if (!sig && Array.isArray(order.lines)) {
    const hasUnmapped = (order.lines as OrderLineLike[]).some((l) => {
      const qty = Number(l?.quantity ?? 0)
      return Number.isFinite(qty) && qty > 0 && !l.variantId
    })
    if (hasUnmapped) return { bucket: 'BLOCKED', reason: 'UNMAPPED' }
  }
  return { bucket: 'MULTI', signature: sig }
}

export function nextWaveCode(date: Date, seq: number): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  return `V-${y}${m}${d}-${String(seq).padStart(3, '0')}`
}
