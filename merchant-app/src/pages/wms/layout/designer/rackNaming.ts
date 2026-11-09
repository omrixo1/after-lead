import { LAYOUT_STORAGE_KINDS, type LayoutElementDto } from '@afterlead/shared'

import type { MessageKey } from '@/lib/i18n'
import { nextAisleLetter } from '@/pages/wms/layout/designer/ArrayDialog'

type TFn = (key: MessageKey, vars?: Record<string, string | number>) => string

/** Display name follows UI language; codes stay letter-only. */
export function rackDisplayName(aisle: string, t?: TFn): string {
  const letter = (aisle || 'A').toUpperCase().charAt(0)
  if (t) return t('wms.layout.name.rack', { letter })
  return `Rack ${letter}`
}

export function usedAisleLetters(elements: LayoutElementDto[]): Set<string> {
  const used = new Set<string>()
  for (const el of elements) {
    if (!LAYOUT_STORAGE_KINDS.includes(el.kind as (typeof LAYOUT_STORAGE_KINDS)[number])) continue
    const aisle = String((el.config as Record<string, unknown> | undefined)?.aisle ?? '')
      .toUpperCase()
      .charAt(0)
    if (aisle >= 'A' && aisle <= 'Z') used.add(aisle)
  }
  return used
}

export function nextFreeAisleLetter(elements: LayoutElementDto[], from = 'A'): string {
  const used = usedAisleLetters(elements)
  let letter = (from || 'A').toUpperCase().charAt(0)
  if (letter < 'A' || letter > 'Z') letter = 'A'
  for (let i = 0; i < 26; i++) {
    const cand = nextAisleLetter(letter, i)
    if (!used.has(cand)) return cand
  }
  return nextAisleLetter(letter, used.size)
}

export function nextFreeAisleSequence(
  elements: LayoutElementDto[],
  afterLetter: string,
  count: number,
): string[] {
  const used = usedAisleLetters(elements)
  const start = (afterLetter || 'A').toUpperCase().charAt(0)
  const out: string[] = []
  for (let i = 1; out.length < count && i < 60; i++) {
    const cand = nextAisleLetter(start, i)
    if (used.has(cand) || out.includes(cand)) continue
    out.push(cand)
  }
  while (out.length < count) {
    out.push(nextAisleLetter(start, out.length + 1))
  }
  return out
}
