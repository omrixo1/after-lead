/**
 * Address string sent to carriers and printed on labels and manifests.
 * An empty street becomes « Délégation, Gouvernorat », never an empty string when the zone is known.
 */
export function carrierAddressLine(
  street: string | null | undefined,
  delegation: string | null | undefined,
  governorate: string | null | undefined,
): string {
  const exact = (street ?? '').trim()
  if (exact && exact !== '-') return exact
  return [delegation, governorate]
    .map((part) => (part ?? '').trim())
    .filter((part) => part && part !== '-')
    .join(', ')
}
