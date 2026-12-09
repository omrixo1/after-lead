import { intigoBordereauFormat } from './intigo-bordereau-format'

describe('intigoBordereauFormat', () => {
  it('maps Réglages › Livraison formats to Partner V3.4.0 bordereau format', () => {
    expect(intigoBordereauFormat('A6_THERMAL')).toBe('zebra')
    expect(intigoBordereauFormat('A4_1')).toBe('zebra_100x100')
    expect(intigoBordereauFormat('A4_4')).toBe('a4')
    expect(intigoBordereauFormat('ZPL')).toBe('zpl')
    expect(intigoBordereauFormat(undefined)).toBe('zebra')
  })
})
