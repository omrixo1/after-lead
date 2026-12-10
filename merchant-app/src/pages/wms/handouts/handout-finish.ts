import type { MessageKey } from '@/lib/i18n'
import type { HandoutDamageReason, HandoutGapReason, HandoutLine, PackTemplate } from '@/lib/wms-handout-api'

type T = (key: MessageKey, vars?: Record<string, string | number>) => string

/** One product's end-of-day entry. */
export type FinishRow = {
  /** Bags made now, by size (1 = Unité). */
  bags: Record<number, number>
  /** Sizes the agent typed himself: stop pre-filling them. */
  bagsTouched: boolean
  good: number
  /** « Rendus bons » typed by the agent: stop deriving it from the rest. */
  goodTouched: boolean
  damaged: number
  note: string
}

export const EMPTY_FINISH_ROW: FinishRow = {
  bags: {},
  bagsTouched: false,
  good: 0,
  goodTouched: false,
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

/** The row as the dialog shows it: the pre-filled split until touched, « Rendus » = what is left until touched. */
export function effectiveRow(line: Pick<HandoutLine, 'held' | 'plan'>, row: FinishRow | undefined): FinishRow {
  const r = row ?? EMPTY_FINISH_ROW
  const bags = r.bagsTouched ? r.bags : prefillBags(line)
  const good = r.goodTouched ? r.good : Math.max(0, line.held - bagUnits(bags) - r.damaged)
  return { ...r, bags, good }
}

/**
 * Live reconciliation.
 * Display écart = accounted − sorti (taken): 0 ok, < 0 missing, > 0 surplus.
 * Server still books against `held` (sorti − already accounted earlier).
 */
export function reconcileRow(line: Pick<HandoutLine, 'held' | 'taken'>, row: Pick<FinishRow, 'bags' | 'good' | 'damaged'>) {
  const bagsNow = bagUnits(row.bags)
  const alreadyDone = Math.max(0, line.taken - line.held)
  const countedNow = bagsNow + row.good + row.damaged
  const accounted = alreadyDone + countedNow
  /** Server gap on remaining held (positive = missing). */
  const heldGap = line.held - countedNow
  /** UI écart: negative = manquant, positive = en trop. */
  const ecart = accounted - line.taken
  return {
    bagsNow,
    alreadyDone,
    countedNow,
    accounted,
    heldGap,
    ecart,
    missing: Math.max(0, -ecart),
    extra: Math.max(0, ecart),
    /** @deprecated use missing/extra/ecart */
    gap: heldGap,
  }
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

export type { HandoutDamageReason }
