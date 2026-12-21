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

    // Merchant sets Hésitant → cancel
    expect(
      outcomeEffectTone('hesitant', { retryable: false, targetStatus: 'CANCELLED' }),
    ).toBe('cancel')
    // Merchant sets a cancel outcome to retry
    expect(
      outcomeEffectTone('price_refuse', { retryable: true, targetStatus: null }),
    ).toBe('retry')
    // Invalid stays closed even if a rule looks retryable
    expect(
      outcomeEffectTone('fake_number', { retryable: true, targetStatus: null }),
    ).toBe('closed')
  })
})

describe('OUTCOME_STYLE FLAT v5', () => {
  it('defines one colour + icon per picker outcome', () => {
    for (const key of OUTCOME_STYLE_PICKER_KEYS) {
      const style = OUTCOME_STYLE[key]
      expect(style, key).toBeDefined()
      expect(style!.bgClass).toMatch(/^bg-outcome-/)
      expect(style!.cssVar).toMatch(/^var\(--outcome-/)
      expect(style!.icon).toBeTruthy()
      expect(style!.hexLight).toMatch(/^#[0-9a-f]{6}$/i)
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

  it('guarantees white text contrast ≥ 4.5:1 on every light token', () => {
    const white = '#ffffff'
    for (const key of OUTCOME_STYLE_PICKER_KEYS) {
      const hex = OUTCOME_STYLE[key]!.hexLight
      const ratio = contrastRatio(hex, white)
      expect(ratio, `${key} ${hex}`).toBeGreaterThanOrEqual(4.5)
    }
  })
})
