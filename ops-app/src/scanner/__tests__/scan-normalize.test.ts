import {
  gs1DateToIso,
  isValidGtin,
  normalizeScan,
  parseGs1,
  readScan,
  symbologyFromLabelType,
  toGtin14,
} from '@afterlead/shared'

const GS = '\u001d'

describe('GTIN check digit', () => {
  it.each(['4006381333931', '5901234123457', '036000291452', '96385074', '05901234123457'])('accepts %s', (code) => {
    expect(isValidGtin(code)).toBe(true)
  })

  it.each(['4006381333932', '590123412345', '12345', 'ABC4006381333', ''])('rejects %s', (code) => {
    expect(isValidGtin(code)).toBe(false)
  })

  it('pads to GTIN-14', () => {
    expect(toGtin14('4006381333931')).toBe('04006381333931')
    expect(toGtin14('4006381333932')).toBeNull()
  })
})

describe('symbology hints', () => {
  it.each([
    ['LABEL-TYPE-EAN13', 'ean13'],
    ['LABEL-TYPE-EAN128', 'gs1-128'],
    ['LABEL-TYPE-CODE128', 'code128'],
    ['LABEL-TYPE-QRCODE', 'qr'],
    ['LABEL-TYPE-DATAMATRIX', 'datamatrix'],
    ['d', 'ean13'],
    ['j', 'code128'],
    ['w', 'datamatrix'],
    ['D', 'ean8'],
    ['E', 'upce'],
    ['I', 'gs1-128'],
    ['x', 'unknown'],
    ['upc_a', 'upca'],
    ['itf14', 'itf'],
    [null, 'unknown'],
  ])('%s → %s', (label, sym) => {
    expect(symbologyFromLabelType(label)).toBe(sym)
  })
})

describe('normalizeScan', () => {
  it('strips line endings and keeps the raw read', () => {
    const n = normalizeScan('ABC123\r\n')
    expect(n.value).toBe('ABC123')
    expect(n.raw).toBe('ABC123')
  })

  it('strips an AIM prefix and uses it as symbology', () => {
    const n = normalizeScan(']E04006381333931')
    expect(n.value).toBe('4006381333931')
    expect(n.symbology).toBe('ean13')
  })

  it('parses GS1-128 with FNC1 separators', () => {
    const n = normalizeScan(`]C10105901234123457${GS}10ABC123${GS}17261231`)
    expect(n.symbology).toBe('gs1-128')
    expect(n.gs1).toEqual({ '01': '05901234123457', '10': 'ABC123', '17': '261231' })
    expect(n.value).not.toContain(GS)
  })

  it('parses fixed-length AIs without separators', () => {
    expect(parseGs1('0105901234123457172612311000LOT9')).toEqual({
      '01': '05901234123457',
      '17': '261231',
      '10': '00LOT9',
    })
  })

  it('parses human-readable GS1', () => {
    expect(parseGs1('(01)05901234123457(17)261231(10)LOT7')).toEqual({
      '01': '05901234123457',
      '17': '261231',
      '10': 'LOT7',
    })
  })

  it('parses weight AIs (310n)', () => {
    expect(parseGs1('01059012341234573103001250')).toEqual({ '01': '05901234123457', '3103': '001250' })
  })

  it('does not treat plain text as GS1', () => {
    expect(normalizeScan('A-01-02-03').gs1).toBeNull()
  })
})

describe('gs1DateToIso', () => {
  it('converts YYMMDD and day 00 to month end', () => {
    expect(gs1DateToIso('261231')).toBe('2026-12-31')
    expect(gs1DateToIso('270200')).toBe('2027-02-28')
    expect(gs1DateToIso('271301')).toBeNull()
  })
})

describe('readScan classification', () => {
  const orderToken = 'AbCdEfGhIjKlMnOpQrStUvWxYz012345'

  it('order token (raw and URL)', () => {
    expect(readScan(orderToken)).toMatchObject({ kind: 'order', key: orderToken })
    expect(readScan(`https://app.afterlead.io/s/${orderToken}`)).toMatchObject({ kind: 'order', key: orderToken })
  })

  it('manifest and lot tokens', () => {
    expect(readScan('https://app.afterlead.io/s/m_AbCdEfGhIjKl')).toMatchObject({
      kind: 'manifest',
      key: 'm_AbCdEfGhIjKl',
    })
    expect(readScan(']Q1l_AbCdEfGhIjKlMn')).toMatchObject({ kind: 'lot', key: 'l_AbCdEfGhIjKlMn' })
  })

  it('EAN-13 keeps the printed digits as key', () => {
    expect(readScan('4006381333931', { labelType: 'LABEL-TYPE-EAN13' })).toMatchObject({
      kind: 'gtin',
      key: '4006381333931',
      gtin: '04006381333931',
    })
  })

  it('GS1 product with batch and expiry', () => {
    expect(readScan(`]C10105901234123457${GS}10ABC123${GS}17261231`)).toMatchObject({
      kind: 'gtin',
      key: '05901234123457',
      batch: 'ABC123',
      expiry: '2026-12-31',
    })
  })

  it('SSCC', () => {
    expect(readScan(']C100106141412345678908')).toMatchObject({ kind: 'sscc', key: '106141412345678908' })
  })

  it('numeric Code128 tracking stays a lookup even with a valid check digit', () => {
    expect(readScan('4006381333931', { labelType: 'LABEL-TYPE-CODE128' })).toMatchObject({
      kind: 'lookup',
      key: '4006381333931',
    })
  })

  it('location codes, trackings and #refs go to server lookup', () => {
    expect(readScan('A-01-02-03')).toMatchObject({ kind: 'lookup', key: 'A-01-02-03' })
    expect(readScan('#1037')).toMatchObject({ kind: 'lookup', key: '1037' })
    expect(readScan('AL12345678901234567')).toMatchObject({ kind: 'lookup', key: 'AL12345678901234567' })
  })

  it('never uses a URL as lookup key', () => {
    expect(readScan('https://evil.example/x')).toMatchObject({ kind: 'lookup', key: null })
  })

  it('empty', () => {
    expect(readScan(' \r\n')).toMatchObject({ kind: 'empty', key: null })
  })
})
