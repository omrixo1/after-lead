import { normalizeMf } from './supplier-identity'

describe('normalizeMf (blur / API)', () => {
  it('uppercases and trims loose MF on blur-equivalent input', () => {
    expect(normalizeMf('1234567/a/m/000')).toBe('1234567/A/M/000')
    expect(normalizeMf('  1234567/a/m/000  ')).toBe('1234567/A/M/000')
    expect(normalizeMf('1234567a/m/000')).toBe('1234567/A/M/000')
  })
})
