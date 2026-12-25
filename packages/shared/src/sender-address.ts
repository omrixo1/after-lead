/**
 * Warehouse sender address is complete with street + city/délégation + gouvernorat.
 * Used by the missing-address banner, transmit blocker, and sender dialog.
 */
export function isSenderAddressComplete(
  wh:
    | {
        governorate?: string | null
        city?: string | null
        address?: string | null
      }
    | null
    | undefined,
): boolean {
  return Boolean(wh?.address?.trim() && wh?.city?.trim() && wh?.governorate?.trim())
}
