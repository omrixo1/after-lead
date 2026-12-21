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
} from '@/lib/call-outcome-groups'

/** FLAT v6 palette — docs/design/outcome-picker-v6.html (must match packages/ui tokens). */
const V6_PALETTE: Record<(typeof OUTCOME_STYLE_PICKER_KEYS)[number], string> = {
  recall: '#3566aa',
  hesitant: '#aa7b35',
  cancelled: '#aa3935',
  price_refuse: '#aa3570',
  delivery_refuse: '#b55234',
  out_of_zone: '#6635aa',
  product_unavailable: '#775135',
  no_answer: '#999232',
  busy: '#35aa9a',
  phone_off: '#535e6e',
  rejected: '#a035aa',
  fake_number: '#3a3f4a',
  duplicate: '#3535aa',
  disqualified: '#333333',
  do_not_call: '#8b2c43',
  other: '#3587aa',
}

describe('call outcome color groups', () => {
  it('groups outcomes into reached / noAnswer / invalid / other', () => {
    expect(OUTCOME_COLOR_GROUPS.map((g) => g.id)).toEqual([
      'reached',
      'noAnswer',
      'invalid',
      'other',
    ])
    expect(outcomeGroupFor('confirmed')?.id).toBe('reached')
    expect(outcomeGroupFor('no_answer')?.id).toBe('noAnswer')
    expect(outcomeGroupFor('fake_number')?.id).toBe('invalid')
    expect(outcomeGroupFor('disqualified')?.id).toBe('invalid')
    expect(outcomeGroupFor('other')?.id).toBe('other')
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

describe('OUTCOME_STYLE FLAT v6', () => {
  it('defines one colour + icon per picker outcome', () => {
    for (const key of OUTCOME_STYLE_PICKER_KEYS) {
      const style = OUTCOME_STYLE[key]
      expect(style, key).toBeDefined()
      expect(style!.bgClass).toMatch(/^bg-outcome-/)
      expect(style!.cssVar).toMatch(/^var\(--outcome-/)
      expect(style!.icon).toBeTruthy()
      expect(style!.hexLight.toLowerCase()).toBe(V6_PALETTE[key])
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

  it('locks the v6 muted palette hexes (white label; some hues are < 4.5:1 by design)', () => {
    const white = '#ffffff'
    const ratios = OUTCOME_STYLE_PICKER_KEYS.map((key) => ({
      key,
      hex: OUTCOME_STYLE[key]!.hexLight,
      ratio: contrastRatio(OUTCOME_STYLE[key]!.hexLight, white),
    }))
    // Every tile still has a readable white label at ≥ 2.5:1 (design floor for this palette).
    for (const row of ratios) {
      expect(row.ratio, `${row.key} ${row.hex}`).toBeGreaterThanOrEqual(2.5)
    }
  })
})
