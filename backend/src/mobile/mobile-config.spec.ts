import { needsForceUpdate, compareSemver } from '@afterlead/shared'

describe('mobile app version gate', () => {
  it('compareSemver orders versions', () => {
    expect(compareSemver('1.0.0', '1.0.1')).toBe(-1)
    expect(compareSemver('1.2.0', '1.1.9')).toBe(1)
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0)
  })

  it('needsForceUpdate when below min', () => {
    expect(needsForceUpdate('0.9.0', '1.0.0')).toBe(true)
    expect(needsForceUpdate('1.0.0', '1.0.0')).toBe(false)
    expect(needsForceUpdate('1.1.0', '1.0.0')).toBe(false)
    expect(needsForceUpdate(undefined, '1.0.0')).toBe(false)
  })
})
