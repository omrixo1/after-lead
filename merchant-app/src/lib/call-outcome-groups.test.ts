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

/** v9 — docs/design/outcome-picker-v9.html (badge · tint bg · border · label · sub). */
const V9_PALETTE: Record<
  (typeof OUTCOME_STYLE_PICKER_KEYS)[number],
  { bg: string; border: string; text: string; hint: string; badge: string }
> = {
  recall: { bg: '#f3ece1', border: '#dbc3a0', text: '#583503', hint: '#885305', badge: '#a16207' },
  hesitant: { bg: '#feedf0', border: '#fdc9d0', text: '#8a3e49', hint: '#d56071', badge: '#fb7185' },
  cancelled: { bg: '#f7e2e7', border: '#e6a4b4', text: '#680921', hint: '#a10f33', badge: '#be123c' },
  price_refuse: { bg: '#f3e3e9', border: '#d9a6bb', text: '#560c2a', hint: '#851341', badge: '#9d174d' },
  delivery_refuse: { bg: '#f3f3f4', border: '#dbdbde', text: '#58585d', hint: '#888890', badge: '#a1a1aa' },
  out_of_zone: { bg: '#f3f3f4', border: '#dbdbde', text: '#58585d', hint: '#888890', badge: '#a1a1aa' },
  product_unavailable: { bg: '#f3f3f4', border: '#dbdbde', text: '#58585d', hint: '#888890', badge: '#a1a1aa' },
  no_answer: { bg: '#fcf5e1', border: '#f7e2a1', text: '#806204', hint: '#c69806', badge: '#eab308' },
  busy: { bg: '#feeee3', border: '#fcc9a6', text: '#883f0c', hint: '#d36112', badge: '#f97316' },
  phone_off: { bg: '#eeeded', border: '#cbc9c7', text: '#423e3b', hint: '#66605b', badge: '#78716c' },
  rejected: { bg: '#f3f3f4', border: '#dbdbde', text: '#58585d', hint: '#888890', badge: '#a1a1aa' },
  fake_number: { bg: '#fae4e4', border: '#f1acac', text: '#791414', hint: '#bb2020', badge: '#dc2626' },
  duplicate: { bg: '#fae5ee', border: '#f1accb', text: '#781541', hint: '#ba2165', badge: '#db2777' },
  disqualified: { bg: '#e7e7e8', border: '#b6b6b8', text: '#222226', hint: '#35353b', badge: '#3f3f46' },
  do_not_call: { bg: '#7f1d1d', border: '#7f1d1d', text: '#ffffff', hint: '#f3d0d0', badge: '#7f1d1d' },
  other: { bg: '#f4f3f3', border: '#dddbda', text: '#5c5956', hint: '#8e8986', badge: '#a8a29e' },
}

const PROBLEM_BADGES = new Set([
  '#eab308',
  '#f97316',
  '#78716c',
  '#dc2626',
  '#db2777',
  '#3f3f46',
  '#7f1d1d',
  '#a16207',
  '#fb7185',
  '#be123c',
  '#9d174d',
  '#a8a29e',
  '#a1a1aa',
])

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

describe('OUTCOME_STYLE v9', () => {
  it('defines badge · tint · label + icon per picker outcome', () => {
    for (const key of OUTCOME_STYLE_PICKER_KEYS) {
      const style = OUTCOME_STYLE[key]
      const expected = V9_PALETTE[key]
      expect(style, key).toBeDefined()
      expect(style!.bgClass).toMatch(/^bg-outcome-.*-bg$/)
      expect(style!.borderClass).toMatch(/^border-outcome-.*-border$/)
      expect(style!.textClass).toMatch(/^text-outcome-.*-text$/)
      expect(style!.cssVar).toMatch(/^var\(--outcome-.*\)$/)
      expect(style!.icon).toBeTruthy()
      expect(style!.hexLight.toLowerCase()).toBe(expected.bg)
      expect(style!.hexBorder.toLowerCase()).toBe(expected.border)
      expect(style!.hexText.toLowerCase()).toBe(expected.text)
      expect(style!.hexHint.toLowerCase()).toBe(expected.hint)
      expect(style!.hexBadge.toLowerCase()).toBe(expected.badge)
      expect(PROBLEM_BADGES.has(style!.hexBadge.toLowerCase()), `${key} badge`).toBe(true)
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

  it('keeps the v9 label at ≥ 4.5:1 on the tint fill', () => {
    for (const key of OUTCOME_STYLE_PICKER_KEYS) {
      const style = OUTCOME_STYLE[key]!
      expect(contrastRatio(style.hexText, style.hexLight), `${key} label`).toBeGreaterThanOrEqual(
        4.5,
      )
    }
  })

  it('marks Ne pas appeler as the solid tile', () => {
    expect(OUTCOME_STYLE.do_not_call!.solid).toBe(true)
    expect(OUTCOME_STYLE.no_answer!.solid).toBe(false)
  })
})
