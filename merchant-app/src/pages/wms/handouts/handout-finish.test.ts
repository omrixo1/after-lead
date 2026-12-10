import { describe, expect, it } from 'vitest'

import type { PackTemplate } from '@/lib/wms-handout-api'

import {
  bagsLabel,
  closeNoteText,
  effectiveRow,
  encodeCloseNote,
  finishSizes,
  heldRemaining,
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

describe('retour logic', () => {
  it('pre-fills the split minus already declared, never more than the packer holds', () => {
    expect(prefillBags(line)).toEqual({ 2: 2, 3: 1 })
    expect(prefillBags({ held: 10, plan: [{ size: 2, bags: 2, done: 1 }, { size: 3, bags: 1, done: 0 }] })).toEqual({
      2: 1,
      3: 1,
    })
    expect(prefillBags({ held: 5, plan: [{ size: 2, bags: 2, done: 0 }, { size: 3, bags: 1, done: 0 }] })).toEqual({ 2: 2 })
    expect(prefillBags({ held: 3, plan: [] })).toEqual({})
  })

  it('never auto-balances « rendus » from bags — columns stay independent', () => {
    const eff = effectiveRow(line, undefined)
    expect(eff.bags).toEqual({ 2: 2, 3: 1 })
    expect(eff.good).toBe(0)
    expect(eff.damaged).toBe(0)
    expect(heldRemaining(line, eff)).toBe(3)
  })

  it('held remaining = held − bags − good − damaged (− mixed)', () => {
    const row = { ...effectiveRow(line, undefined), good: 1, damaged: 1 }
    expect(heldRemaining(line, row)).toBe(1)
    expect(heldRemaining(line, row, 1)).toBe(0)
  })

  it('écart: negative when missing, positive when surplus', () => {
    const base = effectiveRow(line, undefined)
    // prefill accounts 7 of 10 → ecart -3 until rest is returned
    expect(reconcileRow(line, base)).toMatchObject({ ecart: -3, missing: 3, extra: 0 })
    expect(reconcileRow(line, { ...base, good: 3 })).toMatchObject({ ecart: 0, missing: 0, extra: 0 })
    expect(reconcileRow(line, { ...base, good: 5 })).toMatchObject({ ecart: 2, missing: 0, extra: 2 })
  })

  it('formats = plan ∪ own bag models only (no invented ×2/×3)', () => {
    const tpl = { active: true, lines: [{ variantId: 'v1', qty: 5 }] } as unknown as PackTemplate
    const other = { active: true, lines: [{ variantId: 'v2', qty: 9 }] } as unknown as PackTemplate
    expect(finishSizes(line, [tpl, other])).toEqual([2, 3, 5])
    expect(finishSizes({ variantId: 'v1', plan: [], packAs: null }, [])).toEqual([1])
  })

  it('bags plural: 1 sac / 5 sacs, never sac(s)', () => {
    const t = ((k: string, v?: Record<string, string | number>) =>
      k === 'wmsHandout.retour.bagsOne' ? '1 sac' : `${v?.n} sacs`) as never
    expect(bagsLabel(t, 1)).toBe('1 sac')
    expect(bagsLabel(t, 5)).toBe('5 sacs')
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
