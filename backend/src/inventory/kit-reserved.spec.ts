import { maxKitPossible } from './kit-reserved'

describe('maxKitPossible', () => {
  it('is the max of variants that share components, not the sum', () => {
    expect(maxKitPossible([2, 5, 1])).toBe(5)
    expect(maxKitPossible([2, 5, 1])).not.toBe(8)
  })
})
