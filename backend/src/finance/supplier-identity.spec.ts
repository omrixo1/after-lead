import { isValidMf, maskRib, normalizeMf, resolveSupplierDisplayName } from './supplier-identity'

describe('supplier-identity', () => {
  it('normalizes MF to uppercase Tunisian form', () => {
    expect(normalizeMf('1234567/a/m/000')).toBe('1234567/A/M/000')
    expect(normalizeMf('1234567A M000')).toBe('1234567/A/M/000')
    expect(isValidMf('1234567/A/M/000')).toBe(true)
    expect(isValidMf('bad')).toBe(false)
  })

  it('masks RIB keeping last 4', () => {
    expect(maskRib('TN5900000000000000000000')).toMatch(/0000$/)
    expect(maskRib(null)).toBeNull()
  })

  it('resolves display name from identity', () => {
    expect(
      resolveSupplierDisplayName({
        type: 'SOCIETE',
        raisonSociale: 'SARL Demo',
        nomCommercial: 'Demo',
      }),
    ).toBe('Demo')
    expect(
      resolveSupplierDisplayName({
        type: 'PERSONNE',
        firstName: 'Ali',
        lastName: 'Ben',
      }),
    ).toBe('Ali Ben')
  })
})
