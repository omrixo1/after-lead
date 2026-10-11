import type { FulfillmentType } from '@prisma/client'

/** Badge logistique par ligne : seulement si le tenant a plusieurs types de config distincts. */
export function shouldShowFulfillmentConfigBadges(
  configTypes: Iterable<FulfillmentType | string | null | undefined>,
): boolean {
  const distinct = new Set<string>()
  for (const t of configTypes) {
    const s = typeof t === 'string' ? t.trim() : ''
    if (s) distinct.add(s)
  }
  return distinct.size > 1
}
