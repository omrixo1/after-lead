import { describe, expect, it } from 'vitest'

import { listConfirmClientBlock } from './list-confirm-checks'

describe('listConfirmClientBlock', () => {
  it('blocks confirm without gouvernorat or délégation, with the call-screen zone rule', () => {
    expect(listConfirmClientBlock({ governorate: '', city: 'Bab Bhar' }, 'CONFIRMED')).toBe('zone')
    expect(listConfirmClientBlock({ governorate: 'Tunis', city: '—' }, 'CONFIRMED')).toBe('zone')
    expect(listConfirmClientBlock({ governorate: 'Tunis', city: 'Bab Bhar', hasUndefinedKit: true }, 'CONFIRMED')).toBe(
      'kit',
    )
    expect(listConfirmClientBlock({ governorate: 'Tunis', city: 'Bab Bhar' }, 'CONFIRMED')).toBeNull()
  })

  it('does not run on cancel / postpone', () => {
    expect(listConfirmClientBlock({ governorate: '', city: '' }, 'CANCELLED')).toBeNull()
  })
})
