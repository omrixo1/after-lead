/**
 * The barcode printed on a label encodes the label version: version 1 is the plain tracking number, later versions
 * (after the carrier changed) are `TRACKING~2`, `TRACKING~3`… A scanner that reads an old label therefore sends a
 * version that is no longer the order's current one, and the parcel is refused as « Étiquette périmée ».
 */
const SEP = '~'

export function labelBarcode(tracking: string, version: number): string {
  return version > 1 ? `${tracking}${SEP}${version}` : tracking
}

/** `AL…~2` → { code: 'AL…', version: 2 }. No suffix = version 1 (the plain tracking number / a typed ref). */
export function parseLabelBarcode(raw: string): { code: string; version: number } {
  const m = /^(.+)~(\d{1,3})$/.exec(raw.trim())
  if (!m) return { code: raw.trim(), version: 1 }
  return { code: m[1]!, version: Math.max(1, Number(m[2])) }
}

/** The label that was printed is no longer the one the order needs (carrier changed since). */
export function isLabelStale(o: { labelPrintedAt: Date | null; labelVersion: number; labelPrintedVersion: number | null }): boolean {
  return o.labelPrintedAt != null && (o.labelPrintedVersion ?? 1) !== o.labelVersion
}
