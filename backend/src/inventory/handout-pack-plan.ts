/** Kit assembly plan stored on a handout: N parcels of a mixed pack template. */

export type PackPlanMixedEntry = { templateId: string; parcels: number }

function positiveInt(v: unknown): number {
  const n = Math.trunc(Number(v ?? 0))
  return Number.isFinite(n) && n > 0 ? n : 0
}

export function normalizePackPlanMixed(raw: unknown): PackPlanMixedEntry[] {
  if (!Array.isArray(raw)) return []
  const byId = new Map<string, number>()
  for (const row of raw as Array<{ templateId?: unknown; parcels?: unknown }>) {
    const templateId = String(row?.templateId ?? '').trim()
    const parcels = positiveInt(row?.parcels)
    if (templateId && parcels) byId.set(templateId, (byId.get(templateId) ?? 0) + parcels)
  }
  return [...byId.entries()].map(([templateId, parcels]) => ({ templateId, parcels }))
}

export function mergePackPlanMixed(a: PackPlanMixedEntry[], b: PackPlanMixedEntry[]): PackPlanMixedEntry[] {
  return normalizePackPlanMixed([...a, ...b])
}

export function isMissingPackPlanMixedColumn(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return /packPlanMixed/i.test(msg) && /(does not exist|42703|undefined column)/i.test(msg)
}

/** Physical kit: commercial bundle, never a quantity offer. */
export function isPhysicalKit(v: {
  isBundle?: boolean | null
  isQuantityOffer?: boolean | null
  kitPendingShopify?: boolean | null
}): boolean {
  if (v.isQuantityOffer) return false
  return Boolean(v.isBundle) || Boolean(v.kitPendingShopify)
}
