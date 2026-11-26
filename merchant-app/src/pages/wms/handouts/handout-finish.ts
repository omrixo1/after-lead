import type { MessageKey } from '@/lib/i18n'
import type { HandoutDamageReason, HandoutGapReason, HandoutLine, PackTemplate } from '@/lib/wms-handout-api'

type T = (key: MessageKey, vars?: Record<string, string | number>) => string

/** Formats always offered at the end of the day (Unité / Pack ×2 / Pack ×3), plus the product's own models and the morning split. */
export const DEFAULT_BAG_SIZES = [1, 2, 3] as const

/** One product's end-of-day entry. */
export type FinishRow = {
  /** Bags made now, by size (1 = Unité). */
  bags: Record<number, number>
  /** Sizes the agent typed himself: stop pre-filling them. */
  bagsTouched: boolean
  good: number
  /** « Non emballés » typed by the agent: stop deriving it from the rest. */
  goodTouched: boolean
  damaged: number
  reason: HandoutDamageReason | ''
  note: string
  photo: { key: string; mimeType: string } | null
  uploading: boolean
}

export const EMPTY_FINISH_ROW: FinishRow = {
  bags: {},
  bagsTouched: false,
  good: 0,
  goodTouched: false,
  damaged: 0,
  reason: '',
  note: '',
  photo: null,
  uploading: false,
}

/** Formats shown for a product: morning split ∪ active single-product bag models ∪ Unité/×2/×3. Sorted. */
export function finishSizes(line: Pick<HandoutLine, 'variantId' | 'plan'>, templates: PackTemplate[]): number[] {
  const sizes = new Set<number>(DEFAULT_BAG_SIZES)
  for (const p of line.plan ?? []) sizes.add(p.size)
  for (const t of templates) {
    if (t.active && t.lines.length === 1 && t.lines[0]!.variantId === line.variantId && t.lines[0]!.qty > 0) {
      sizes.add(t.lines[0]!.qty)
    }
  }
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

/** The row as the dialog shows it: the pre-filled split until touched, « Non emballés » = what is left until touched. */
export function effectiveRow(line: Pick<HandoutLine, 'held' | 'plan'>, row: FinishRow | undefined): FinishRow {
  const r = row ?? EMPTY_FINISH_ROW
  const bags = r.bagsTouched ? r.bags : prefillBags(line)
  const good = r.goodTouched ? r.good : Math.max(0, line.held - bagUnits(bags) - r.damaged)
  return { ...r, bags, good }
}

/** sorti = already declared + bags now + non emballés + endommagés. `gap` > 0: missing units, < 0: too many. */
export function reconcileRow(line: Pick<HandoutLine, 'held' | 'taken'>, row: Pick<FinishRow, 'bags' | 'good' | 'damaged'>) {
  const bagsNow = bagUnits(row.bags)
  const counted = bagsNow + row.good + row.damaged
  const gap = line.held - counted
  return {
    bagsNow,
    counted,
    gap,
    missing: Math.max(0, gap),
    extra: Math.max(0, -gap),
    alreadyDone: line.taken - line.held,
  }
}

export const GAP_CODE = /^\[(LOST|RECOUNT|OTHER)\]\s*/

/** « [LOST] tombés » → { code: 'LOST', text: 'tombés' }; free-text notes (old closings) → { code: null, text }. */
export function parseCloseNote(note: string | null | undefined): { code: HandoutGapReason | null; text: string } {
  const raw = (note ?? '').trim()
  const m = GAP_CODE.exec(raw)
  if (!m) return { code: null, text: raw }
  return { code: m[1] as HandoutGapReason, text: raw.slice(m[0].length).trim() }
}

/** « Perdu — tombés du camion » for display/print. */
export function closeNoteText(t: T, note: string | null | undefined): string {
  const { code, text } = parseCloseNote(note)
  const label = code ? t(`wmsHandout.finish.gap.${code}`) : ''
  return [label, text].filter(Boolean).join(' — ')
}
