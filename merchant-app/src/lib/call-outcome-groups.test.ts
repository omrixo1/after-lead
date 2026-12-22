import { describe, expect, it } from 'vitest'

import { contrastRatio } from '@/lib/appearance'
import {
  OUTCOME_COLOR_GROUPS,
  OUTCOME_STYLE,
  OUTCOME_STYLE_PICKER_KEYS,
  outcomeEffectTone,
  outcomeGroupFor,
  outcomeGroupTone,
  outcomeStyle,
  isCallOutcomeEnabled,
} from '@/lib/call-outcome-groups'

/** PASTEL v7 — docs/design/outcome-picker-v7.html (bg · border · text). */
const V7_PALETTE: Record<
  (typeof OUTCOME_STYLE_PICKER_KEYS)[number],
  { bg: string; border: string; text: string }
> = {
  recall: { bg: '#d2e2f8', border: '#a9c6ee', text: '#0f3b7a' },
  hesitant: { bg: '#f8ead2', border: '#eed5a9', text: '#61420c' },
  cancelled: { bg: '#f8d3d2', border: '#eeaba9', text: '#7a130f' },
  price_refuse: { bg: '#f8d2e5', border: '#eea9cc', text: '#7a0f44' },
  delivery_refuse: { bg: '#f8dfd2', border: '#eec0a9', text: '#7a330f' },
  out_of_zone: { bg: '#e2d2f8', border: '#c6a9ee', text: '#3b0f7a' },
  product_unavailable: { bg: '#eee4dc', border: '#dccabb', text: '#614228' },
  no_answer: { bg: '#f8f5d2', border: '#eee8a9', text: '#534d0a' },
  busy: { bg: '#d2f8f3', border: '#a9eee5', text: '#0a554b' },
  phone_off: { bg: '#e0e4ea', border: '#c3cad4', text: '#324156' },
  rejected: { bg: '#f5d2f8', border: '#e8a9ee', text: '#710f7a' },
  fake_number: { bg: '#e2e4e8', border: '#c6cad1', text: '#364053' },
  duplicate: { bg: '#d2d2f8', border: '#a9a9ee', text: '#0f0f7a' },
  disqualified: { bg: '#e5e5e5', border: '#cccccc', text: '#3f3f46' },
  do_not_call: { bg: '#f8d2db', border: '#eea9ba', text: '#7a0f2a' },
  other: { bg: '#d2edf8', border: '#a9d9ee', text: '#0d4c68' },
}

function mixHex(fg: string, bg: string, amount: number): string {
  const parse = (hex: string) => {
    const n = parseInt(hex.slice(1), 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const
  }
  const [fr, fgG, fb] = parse(fg)
  const [br, bgG, bb] = parse(bg)
  const ch = (a: number, b: number) =>
    Math.max(0, Math.min(255, Math.round(a * amount + b * (1 - amount))))
      .toString(16)
      .padStart(2, '0')
  return `#${ch(fr, br)}${ch(fgG, bgG)}${ch(fb, bb)}`
}

describe('call outcome color groups', () => {
  it('groups outcomes into noAnswer / invalid / reached / other', () => {
    expect(OUTCOME_COLOR_GROUPS.map((g) => g.id)).toEqual([
      'noAnswer',
      'invalid',
      'reached',
      'other',
    ])
    expect(outcomeGroupFor('confirmed')?.id).toBe('reached')
    expect(outcomeGroupFor('no_answer')?.id).toBe('noAnswer')
    expect(outcomeGroupFor('fake_number')?.id).toBe('invalid')
    expect(outcomeGroupFor('disqualified')?.id).toBe('invalid')
    expect(outcomeGroupFor('other')?.id).toBe('other')
    expect(outcomeGroupFor('rejected')?.id).toBe('noAnswer')
    expect(outcomeGroupFor('out_of_zone')?.id).toBe('reached')
  })

  it('treats the four legacy outcomes as disabled unless the tenant re-enables them', () => {
    expect(isCallOutcomeEnabled('rejected', [])).toBe(false)
    expect(isCallOutcomeEnabled('out_of_zone', [])).toBe(false)
    expect(isCallOutcomeEnabled('product_unavailable', [])).toBe(false)
    expect(isCallOutcomeEnabled('delivery_refuse', [])).toBe(false)
    expect(isCallOutcomeEnabled('no_answer', [])).toBe(true)
    expect(isCallOutcomeEnabled('rejected', [{ outcome: 'rejected', enabled: true }])).toBe(true)
  })

  it('maps legacy wrong_number into the invalid group', () => {
    expect(outcomeGroupFor('wrong_number')?.id).toBe('invalid')
    expect(outcomeGroupFor('wrong_number')?.outcomes).toContain('wrong_number')
    expect(outcomeGroupTone('wrong_number')).toBe('critical')
  })

  it('colours by effect, not by group — rule overrides defaults', () => {
    expect(outcomeEffectTone('recall')).toBe('retry')
    expect(outcomeEffectTone('hesitant')).toBe('retry')
    expect(outcomeEffectTone('no_answer')).toBe('retry')
    expect(outcomeEffectTone('cancelled')).toBe('cancel')
    expect(outcomeEffectTone('price_refuse')).toBe('cancel')
    expect(outcomeEffectTone('fake_number')).toBe('closed')
    expect(outcomeEffectTone('duplicate')).toBe('closed')
    expect(outcomeEffectTone('disqualified')).toBe('closed')
    expect(outcomeEffectTone('other')).toBe('info')

    expect(
      outcomeEffectTone('hesitant', { retryable: false, targetStatus: 'CANCELLED' }),
    ).toBe('cancel')
    expect(
      outcomeEffectTone('price_refuse', { retryable: true, targetStatus: null }),
    ).toBe('retry')
    expect(
      outcomeEffectTone('fake_number', { retryable: true, targetStatus: null }),
    ).toBe('closed')
  })
})

describe('OUTCOME_STYLE PASTEL v7', () => {
  it('defines bg · border · text + icon per picker outcome', () => {
    for (const key of OUTCOME_STYLE_PICKER_KEYS) {
      const style = OUTCOME_STYLE[key]
      const expected = V7_PALETTE[key]
      expect(style, key).toBeDefined()
      expect(style!.bgClass).toMatch(/^bg-outcome-.*-bg$/)
      expect(style!.borderClass).toMatch(/^border-outcome-.*-border$/)
      expect(style!.textClass).toMatch(/^text-outcome-.*-text$/)
      expect(style!.cssVar).toMatch(/^var\(--outcome-.*-text\)$/)
      expect(style!.icon).toBeTruthy()
      expect(style!.hexLight.toLowerCase()).toBe(expected.bg)
      expect(style!.hexBorder.toLowerCase()).toBe(expected.border)
      expect(style!.hexText.toLowerCase()).toBe(expected.text)
    }
  })

  it('aliases wrong_number / postpone to fixed styles', () => {
    expect(outcomeStyle('wrong_number').bgClass).toBe(OUTCOME_STYLE.fake_number!.bgClass)
    expect(outcomeStyle('postpone').bgClass).toBe(OUTCOME_STYLE.recall!.bgClass)
  })

  it('lets custom outcomes override via styleKey', () => {
    expect(outcomeStyle('my_custom', { styleKey: 'busy' }).bgClass).toBe(
      OUTCOME_STYLE.busy!.bgClass,
    )
    expect(outcomeStyle('unknown_xyz').bgClass).toBe(OUTCOME_STYLE.other!.bgClass)
  })

  it('keeps label and 80% hint at ≥ 4.5:1 on the pastel fill', () => {
    for (const key of OUTCOME_STYLE_PICKER_KEYS) {
      const style = OUTCOME_STYLE[key]!
      const hint = mixHex(style.hexText, style.hexLight, 0.8)
      expect(contrastRatio(style.hexText, style.hexLight), `${key} label`).toBeGreaterThanOrEqual(
        4.5,
      )
      expect(contrastRatio(hint, style.hexLight), `${key} hint ${hint}`).toBeGreaterThanOrEqual(4.5)
    }
  })
})
