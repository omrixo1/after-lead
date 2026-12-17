import { describe, expect, it } from 'vitest'

import {
  OUTCOME_COLOR_GROUPS,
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

  it('maps legacy wrong_number into the invalid (rouge) group', () => {
    expect(outcomeGroupTone('wrong_number')).toBe('critical')
    expect(outcomeGroupFor('wrong_number')?.outcomes).toContain('wrong_number')
  })

  it('keeps soft tones without white-on-light (success/warning/critical/info only)', () => {
    for (const g of OUTCOME_COLOR_GROUPS) {
      expect(['success', 'warning', 'critical', 'info']).toContain(g.tone)
    }
  })
})
