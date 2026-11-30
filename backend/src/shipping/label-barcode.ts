import type { Prisma } from '@prisma/client'
import {
  normalizeScanInput,
  parseShortLabelCode,
  shortLabelCode,
  swapAzertyLetters,
  type ParsedLabelCode,
} from '@afterlead/shared'

/**
 * The code printed on a label (Code128): `AL1055A` = order number + label version letter (see shared `label-code`).
 * A scanner that reads an old label (the carrier changed since) sends a version that is no longer the order's current
 * one, and the parcel is refused as « Étiquette périmée ». The long tracking number is printed as text only.
 *
 * Labels printed before this format carried the tracking number itself (`TRACKING`, then `TRACKING~2`…): they are still
 * understood.
 */
const LEGACY_SEP = '~'

export function labelBarcode(order: {
  externalNumber: string | null
  id: string
  labelVersion: number
  /** Another order of the workspace has the same number. */
  clash?: boolean
}): string {
  return shortLabelCode({
    externalNumber: order.externalNumber,
    id: order.id,
    version: order.labelVersion,
    clash: order.clash,
  })
}

export type ParsedBarcode = {
  /** What to compare with a tracking number: the cleaned scan without a legacy `~N` suffix. */
  code: string
  /** Label version read from a legacy `~N` suffix (1 when absent). */
  version: number
  /** Set when the scan is a short label code (`AL1055B`). */
  short: ParsedLabelCode | null
}

/** `AL…~2` → { code: 'AL…', version: 2 }; `AL1055B` → short code, version 2. Typos of a scanner are corrected first. */
export function parseLabelBarcode(raw: string): ParsedBarcode {
  const cleaned = normalizeScanInput(raw)
  const short = parseShortLabelCode(cleaned) ?? parseShortLabelCode(swapAzertyLetters(cleaned))
  const m = new RegExp(`^(.+)${LEGACY_SEP}(\\d{1,3})$`).exec(cleaned)
  if (!m) return { code: cleaned, version: short?.version ?? 1, short }
  return { code: m[1]!, version: Math.max(1, Number(m[2])), short }
}

/** Order filters that find the parcel a scanned label belongs to (tracking number, order number, short code, id). */
export function labelCodeConditions(raw: string): Prisma.OrderWhereInput[] {
  const cleaned = normalizeScanInput(raw)
  const parsed = parseLabelBarcode(raw)
  const out: Prisma.OrderWhereInput[] = [
    { trackingNumber: parsed.code },
    { externalNumber: cleaned },
    { id: cleaned },
  ]
  const s = parsed.short
  if (s?.kind === 'number') {
    out.push(
      { externalNumber: { equals: `#${s.base}`, mode: 'insensitive' } },
      { externalNumber: { equals: s.base, mode: 'insensitive' } },
    )
  } else if (s?.kind === 'id') {
    out.push({ id: { endsWith: s.tail } })
  }
  return out
}

/** Prefer the order whose label is waiting to be scanned when several share a number. */
export function pickLabelMatch<T extends { status?: unknown; labelPrintedAt?: Date | null; createdAt?: Date }>(
  rows: T[],
): T | null {
  if (rows.length <= 1) return rows[0] ?? null
  const score = (r: T) => (r.labelPrintedAt ? 2 : 0) + (String(r.status) === 'CONFIRMED' ? 1 : 0)
  return [...rows].sort((a, b) => score(b) - score(a) || (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))[0] ?? null
}

/** Statuses where a parcel can still be waiting for its (re)printed label: after shipping, no label is « old ». */
const LABEL_LIVE_STATUSES: ReadonlySet<string> = new Set([
  'PENDING',
  'CONFIRMED',
  'AWAITING_STOCK',
  'AWAITING_PARCEL',
  'PACKING',
  'READY_TO_SHIP',
])

/**
 * A scanned code read the label of a parcel (barcode or QR link carrying a version) and that version is no longer the
 * order's current one: the carrier changed since, this sticker is an old label (« Étiquette périmée »). A code that
 * carries no version (reference typed by hand, old QR printed before versions) never counts as old.
 */
export function isStaleLabelRead(
  order: { status: unknown; labelPrintedAt: Date | null; labelPrecreatedAt: Date | null; labelVersion: number },
  read: { version: number } | null,
): boolean {
  if (!read) return false
  if (order.labelPrecreatedAt || !order.labelPrintedAt) return false
  if (!LABEL_LIVE_STATUSES.has(String(order.status))) return false
  return read.version !== order.labelVersion
}

/** The label that was printed is no longer the one the order needs (carrier changed since). */
export function isLabelStale(o: { labelPrintedAt: Date | null; labelVersion: number; labelPrintedVersion: number | null }): boolean {
  return o.labelPrintedAt != null && (o.labelPrintedVersion ?? 1) !== o.labelVersion
}
