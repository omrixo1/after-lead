import type { MessageKey } from '@/lib/i18n'
import type { HandoutDamageReason, HandoutDetail, HandoutGapReason, HandoutLine, PackTemplate } from '@/lib/wms-handout-api'

type T = (key: MessageKey, vars?: Record<string, string | number>) => string

/** One product's retour entry — never auto-balances columns. */
export type FinishRow = {
  /** Bags made now, by size (1 = Unité). */
  bags: Record<number, number>
  /** Sizes the agent typed himself: stop pre-filling them. */
  bagsTouched: boolean
  good: number
  damaged: number
  note: string
}

export const EMPTY_FINISH_ROW: FinishRow = {
  bags: {},
  bagsTouched: false,
  good: 0,
  damaged: 0,
  note: '',
}

/**
 * Formats the variant really has: morning plan ∪ active single-product pack models ∪ packAs.
 * Never invents ×2/×3 when the product has no such pack. Falls back to unit (1) if empty.
 */
export function finishSizes(
  line: Pick<HandoutLine, 'variantId' | 'plan' | 'packAs'>,
  templates: PackTemplate[],
): number[] {
  const sizes = new Set<number>()
  for (const p of line.plan ?? []) {
    if (p.size > 0) sizes.add(p.size)
  }
  if (line.packAs && line.packAs > 0) sizes.add(line.packAs)
  for (const t of templates) {
    if (t.active && t.lines.length === 1 && t.lines[0]!.variantId === line.variantId && t.lines[0]!.qty > 0) {
      sizes.add(t.lines[0]!.qty)
    }
  }
  if (!sizes.size) sizes.add(1)
  return [...sizes].sort((a, b) => a - b)
}

/**
 * Bags pre-filled from the morning split (targets − already declared), never more units than the packer still holds.
 * Does not touch « Rendus » / « Endommagés ».
 */
export function prefillBags(line: Pick<HandoutLine, 'held' | 'plan'>): Record<number, number> {
  const out: Record<number, number> = {}
  let left = line.held
  for (const p of [...(line.plan ?? [])].sort((a, b) => a.size - b.size)) {
    const todo = Math.max(0, p.bags - p.done)
    const n = Math.min(todo, Math.floor(left / p.size))
    if (n > 0) {
      out[p.size] = n
      left -= n * p.size
    }
  }
  return out
}

export function bagUnits(bags: Record<number, number>): number {
  return Object.entries(bags).reduce((s, [size, n]) => s + Number(size) * (n || 0), 0)
}

/** Prefill bags until touched; good/damaged stay as typed (no auto-balance). */
export function effectiveRow(line: Pick<HandoutLine, 'held' | 'plan'>, row: FinishRow | undefined): FinishRow {
  const r = row ?? EMPTY_FINISH_ROW
  const bags = r.bagsTouched ? r.bags : prefillBags(line)
  return { ...r, bags }
}

/** Units still with the packer after this entry (incl. mixed consumption for the variant). */
export function heldRemaining(
  line: Pick<HandoutLine, 'held'>,
  row: Pick<FinishRow, 'bags' | 'good' | 'damaged'>,
  mixedUnits = 0,
): number {
  return line.held - bagUnits(row.bags) - row.good - row.damaged - mixedUnits
}

/**
 * Live reconciliation against taken.
 * Display écart = accounted − sorti: 0 ok, < 0 missing, > 0 surplus.
 */
export function reconcileRow(
  line: Pick<HandoutLine, 'held' | 'taken'>,
  row: Pick<FinishRow, 'bags' | 'good' | 'damaged'>,
  mixedUnits = 0,
) {
  const bagsNow = bagUnits(row.bags)
  const alreadyDone = Math.max(0, line.taken - line.held)
  const countedNow = bagsNow + row.good + row.damaged + mixedUnits
  const accounted = alreadyDone + countedNow
  const heldLeft = line.held - countedNow
  const ecart = accounted - line.taken
  return {
    bagsNow,
    alreadyDone,
    countedNow,
    accounted,
    heldLeft,
    heldGap: heldLeft,
    ecart,
    missing: Math.max(0, -ecart),
    extra: Math.max(0, ecart),
    /** @deprecated use missing/extra/ecart */
    gap: heldLeft,
  }
}

/** Mixed templates the packer's held stock can still make (multi-line only). */
export function matchingMixedTemplates(templates: PackTemplate[], handout: HandoutDetail) {
  const held = new Map(handout.lines.map((l) => [l.variantId, l.held]))
  return templates
    .filter((t) => t.active && t.lines.length > 1)
    .map((t) => ({
      ...t,
      maxParcels: Math.min(...t.lines.map((l) => Math.floor((held.get(l.variantId) ?? 0) / l.qty))),
    }))
    .filter((t) => t.maxParcels > 0)
}

/** Units of a variant consumed by current mixed steppers. */
export function mixedUnitsForVariant(
  mixed: Record<string, number>,
  templates: Array<Pick<PackTemplate, 'id' | 'lines'>>,
  variantId: string,
): number {
  let n = 0
  for (const t of templates) {
    const parcels = mixed[t.id] ?? 0
    if (parcels <= 0) continue
    const line = t.lines.find((l) => l.variantId === variantId)
    if (line) n += line.qty * parcels
  }
  return n
}

export const GAP_CODE = /^\[(LOST|RECOUNT|OTHER)\](?:\[(CHARGE|NO_CHARGE)\])?\s*/

/** « [LOST][CHARGE] tombés » → { code, charge, text }. */
export function parseCloseNote(note: string | null | undefined): {
  code: HandoutGapReason | null
  charge: boolean | null
  text: string
} {
  const raw = (note ?? '').trim()
  const m = GAP_CODE.exec(raw)
  if (!m) return { code: null, charge: null, text: raw }
  return {
    code: m[1] as HandoutGapReason,
    charge: m[2] == null ? null : m[2] === 'CHARGE',
    text: raw.slice(m[0].length).trim(),
  }
}

/** Encode gap reason + charge flag for the close note / journal. */
export function encodeCloseNote(args: {
  reason: HandoutGapReason
  chargeToWorker: boolean
  note: string | null
}): string {
  const flag = args.chargeToWorker ? 'CHARGE' : 'NO_CHARGE'
  const text = args.note?.trim() || ''
  return `[${args.reason}][${flag}]${text ? ` ${text}` : ''}`.slice(0, 1000)
}

/** « Perdu — tombés du camion » for display/print. */
export function closeNoteText(t: T, note: string | null | undefined): string {
  const { code, text } = parseCloseNote(note)
  const label = code ? t(`wmsHandout.finish.gap.${code}`) : ''
  return [label, text].filter(Boolean).join(' — ')
}

/** Proper plural: 1 sac / 5 sacs (never sac(s)). */
export function bagsLabel(t: T, n: number): string {
  return n === 1 ? t('wmsHandout.retour.bagsOne', { n }) : t('wmsHandout.retour.bagsMany', { n })
}

export type { HandoutDamageReason }
