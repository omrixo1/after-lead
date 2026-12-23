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

/** v11 — docs/design/outcome-picker-v11.html (base C · tint · hover · label · sub). */
const V11_PALETTE: Record<
  (typeof OUTCOME_STYLE_PICKER_KEYS)[number],
  { base: string; bg: string; hover: string; text: string; hint: string }
> = {
  recall: { base: '#f59e0b', bg: '#fdefd7', hover: '#fce5bf', text: '#6e4704', hint: '#ab6e07' },
  hesitant: { base: '#fb7185', bg: '#fee8eb', hover: '#fddadf', text: '#70323b', hint: '#af4f5d' },
  cancelled: { base: '#ef4444', bg: '#fce1e1', hover: '#facece', text: '#6b1e1e', hint: '#a72f2f' },
  price_refuse: { base: '#d946ef', bg: '#f8e1fc', hover: '#f5cefa', text: '#611f6b', hint: '#9731a7' },
  delivery_refuse: { base: '#a8a29e', bg: '#f1f0ef', hover: '#e8e6e5', text: '#4b4847', hint: '#75716e' },
  out_of_zone: { base: '#a8a29e', bg: '#f1f0ef', hover: '#e8e6e5', text: '#4b4847', hint: '#75716e' },
  product_unavailable: { base: '#a8a29e', bg: '#f1f0ef', hover: '#e8e6e5', text: '#4b4847', hint: '#75716e' },
  no_answer: { base: '#facc15', bg: '#fef6d9', hover: '#fdf1c2', text: '#705b09', hint: '#af8e0e' },
  busy: { base: '#fb923c', bg: '#feeddf', hover: '#fde2cc', text: '#70411a', hint: '#af662a' },
  phone_off: { base: '#94a3b8', bg: '#edf0f3', hover: '#e3e7ec', text: '#424952', hint: '#677280' },
  rejected: { base: '#a8a29e', bg: '#f1f0ef', hover: '#e8e6e5', text: '#4b4847', hint: '#75716e' },
  fake_number: { base: '#f43f5e', bg: '#fde0e5', hover: '#fccdd5', text: '#6d1c2a', hint: '#aa2c41' },
  duplicate: { base: '#ec4899', bg: '#fbe1ee', hover: '#facfe4', text: '#6a2044', hint: '#a5326b' },
  disqualified: { base: '#71717a', bg: '#e8e8e9', hover: '#dadadc', text: '#323236', hint: '#4f4f55' },
  do_not_call: { base: '#991b1b', bg: '#eedada', hover: '#e4c3c3', text: '#440c0c', hint: '#6b1212' },
  other: { base: '#a8a29e', bg: '#f1f0ef', hover: '#e8e6e5', text: '#4b4847', hint: '#75716e' },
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

describe('OUTCOME_STYLE v11', () => {
  it('defines base · tint · label + icon per picker outcome', () => {
    for (const key of OUTCOME_STYLE_PICKER_KEYS) {
      const style = OUTCOME_STYLE[key]
      const expected = V11_PALETTE[key]
      expect(style, key).toBeDefined()
      expect(style!.bgClass).toMatch(/^bg-outcome-.*-bg$/)
      expect(style!.textClass).toMatch(/^text-outcome-.*-text$/)
      expect(style!.cssVar).toMatch(/^var\(--outcome-.*\)$/)
      expect(style!.icon).toBeTruthy()
      expect(style!.hexBase.toLowerCase()).toBe(expected.base)
      expect(style!.hexLight.toLowerCase()).toBe(expected.bg)
      expect(style!.hexHover.toLowerCase()).toBe(expected.hover)
      expect(style!.hexText.toLowerCase()).toBe(expected.text)
      expect(style!.hexHint.toLowerCase()).toBe(expected.hint)
      expect(style!.hexBadge.toLowerCase()).toBe(expected.base)
      expect(style!.solid).toBe(false)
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

  it('keeps the v11 label at ≥ 4.5:1 on the tint fill', () => {
    for (const key of OUTCOME_STYLE_PICKER_KEYS) {
      const style = OUTCOME_STYLE[key]!
      expect(contrastRatio(style.hexText, style.hexLight), `${key} label`).toBeGreaterThanOrEqual(
        4.5,
      )
    }
  })

  it('uses the same flat tile for every outcome, including Ne pas appeler', () => {
    expect(OUTCOME_STYLE.do_not_call!.solid).toBe(false)
    expect(OUTCOME_STYLE.do_not_call!.hexBase.toLowerCase()).toBe('#991b1b')
    expect(OUTCOME_STYLE.no_answer!.hexBase.toLowerCase()).toBe('#facc15')
  })
})
