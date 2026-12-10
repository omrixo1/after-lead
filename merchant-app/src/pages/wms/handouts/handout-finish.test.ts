import { describe, expect, it } from 'vitest'

import type { PackTemplate } from '@/lib/wms-handout-api'

import {
  closeNoteText,
  effectiveRow,
  encodeCloseNote,
  finishSizes,
  parseCloseNote,
  prefillBags,
  reconcileRow,
} from './handout-finish'

const line = {
  variantId: 'v1',
  taken: 10,
  held: 10,
  packAs: null as number | null,
  plan: [
    { size: 2, bags: 2, done: 0 },
    { size: 3, bags: 1, done: 0 },
  ],
}

describe('end-of-day logic', () => {
  it('pre-fills the split minus already declared, never more than the packer holds', () => {
    expect(prefillBags(line)).toEqual({ 2: 2, 3: 1 })
    expect(prefillBags({ held: 10, plan: [{ size: 2, bags: 2, done: 1 }, { size: 3, bags: 1, done: 0 }] })).toEqual({
      2: 1,
      3: 1,
    })
    expect(prefillBags({ held: 5, plan: [{ size: 2, bags: 2, done: 0 }, { size: 3, bags: 1, done: 0 }] })).toEqual({ 2: 2 })
    expect(prefillBags({ held: 3, plan: [] })).toEqual({})
  })

  it('10 out = 2×Pack×2 + 1×Pack×3 + 2 loose + 1 damaged → reconciled', () => {
    const eff = effectiveRow(line, { ...effectiveRow(line, undefined), damaged: 1 })
    expect(eff.good).toBe(2)
    expect(reconcileRow(line, eff)).toMatchObject({ accounted: 10, ecart: 0, missing: 0, extra: 0 })
  })

  it('écart: negative when missing, positive when surplus', () => {
    const base = effectiveRow(line, undefined)
    expect(reconcileRow(line, { ...base, good: 1 })).toMatchObject({ ecart: -2, missing: 2, extra: 0 })
    expect(reconcileRow(line, { ...base, good: 5 })).toMatchObject({ ecart: 2, missing: 0, extra: 2 })
  })

  it('a typed « rendus » is kept; otherwise it follows the rest', () => {
    const typed = effectiveRow(line, { ...effectiveRow(line, undefined), good: 0, goodTouched: true })
    expect(typed.good).toBe(0)
  })

  it('formats = plan ∪ own bag models only (no invented ×2/×3)', () => {
    const tpl = { active: true, lines: [{ variantId: 'v1', qty: 5 }] } as unknown as PackTemplate
    const other = { active: true, lines: [{ variantId: 'v2', qty: 9 }] } as unknown as PackTemplate
    expect(finishSizes(line, [tpl, other])).toEqual([2, 3, 5])
    expect(finishSizes({ variantId: 'v1', plan: [], packAs: null }, [])).toEqual([1])
    expect(finishSizes({ variantId: 'v1', plan: [{ size: 1, bags: 3, done: 0 }], packAs: null }, [])).toEqual([1])
  })

  it('close note: [CODE][CHARGE] prefix is localized, free text from older closings is kept', () => {
    const t = ((k: string) => (k === 'wmsHandout.finish.gap.LOST' ? 'Perdu' : k)) as never
    expect(parseCloseNote('[LOST] tombés')).toEqual({ code: 'LOST', charge: null, text: 'tombés' })
    expect(parseCloseNote('[LOST][CHARGE] tombés')).toEqual({ code: 'LOST', charge: true, text: 'tombés' })
    expect(parseCloseNote('[LOST][NO_CHARGE]')).toEqual({ code: 'LOST', charge: false, text: '' })
    expect(encodeCloseNote({ reason: 'LOST', chargeToWorker: true, note: 'tombés' })).toBe('[LOST][CHARGE] tombés')
    expect(closeNoteText(t, '[LOST] tombés')).toBe('Perdu — tombés')
    expect(closeNoteText(t, '5 A introuvables')).toBe('5 A introuvables')
  })
})
