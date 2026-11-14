import { packUnitMargin } from './pack-margin'

describe('packUnitMargin', () => {
  it('subtracts component costs from pack price', () => {
    expect(
      packUnitMargin(80, [
        { qty: 2, costPrice: 10 },
        { qty: 1, costPrice: 15 },
      ]),
    ).toBe(45)
  })
})
