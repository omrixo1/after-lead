import { isLabelStale, labelBarcode, parseLabelBarcode } from './label-barcode'

describe('label barcode', () => {
  it('version 1 is the plain tracking number, later versions carry a suffix', () => {
    expect(labelBarcode('AL2026ABC', 1)).toBe('AL2026ABC')
    expect(labelBarcode('AL2026ABC', 2)).toBe('AL2026ABC~2')
  })

  it('parses a scanned value back to the code and the version', () => {
    expect(parseLabelBarcode('AL2026ABC')).toEqual({ code: 'AL2026ABC', version: 1 })
    expect(parseLabelBarcode(' AL2026ABC~3 ')).toEqual({ code: 'AL2026ABC', version: 3 })
    expect(parseLabelBarcode('#1055')).toEqual({ code: '#1055', version: 1 })
  })

  it('a printed label is stale once the order moved to a newer version', () => {
    const d = new Date()
    expect(isLabelStale({ labelPrintedAt: null, labelVersion: 2, labelPrintedVersion: null })).toBe(false)
    expect(isLabelStale({ labelPrintedAt: d, labelVersion: 1, labelPrintedVersion: null })).toBe(false)
    expect(isLabelStale({ labelPrintedAt: d, labelVersion: 2, labelPrintedVersion: null })).toBe(true)
    expect(isLabelStale({ labelPrintedAt: d, labelVersion: 2, labelPrintedVersion: 2 })).toBe(false)
  })
})
