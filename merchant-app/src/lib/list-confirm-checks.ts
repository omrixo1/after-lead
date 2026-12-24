/** Same client checks as the call screen before a list/drawer confirm. Server remains authoritative. */
export type ListConfirmBlock = 'zone' | 'kit' | null

export function listConfirmClientBlock(
  row: { governorate?: string | null; city?: string | null; hasUndefinedKit?: boolean } | null | undefined,
  apiStatus: string,
): ListConfirmBlock {
  if (apiStatus !== 'CONFIRMED' && apiStatus !== 'AWAITING_STOCK' && apiStatus !== 'AWAITING_PARCEL') return null
  const gov = row?.governorate?.trim()
  const city = row?.city?.trim()
  if (!gov || !city || city === '—') return 'zone'
  if (row?.hasUndefinedKit) return 'kit'
  return null
}
