/**
 * Warehouse sender address is complete with gouvernorat + délégation.
 * Street is optional: carriers and labels fall back to « Délégation, Gouvernorat ».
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
  return Boolean(wh?.governorate?.trim() && wh?.city?.trim())
}
