import { describe, expect, it } from 'vitest'

import {
  OUTCOME_COLOR_GROUPS,
  outcomeEffectTone,
  outcomeGroupFor,
  outcomeGroupTone,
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
