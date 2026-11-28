import { buildManifestPrintHtml, type PrintManifestPayload } from '@afterlead/shared'

const base: PrintManifestPayload = {
  type: 'manifest',
  code: 'BRD-20261128-001',
  hasCarrier: true,
  carrierName: 'Test carrier',
  warehouseName: null,
  pickupDate: null,
  manifestQrUrl: '',
  rows: [
    { ref: '#1055', tracking: 'TST1', client: 'Sana <b>', phone: '20123456', governorate: 'Tunis', city: 'Bardo', address: '', cod: '74.850 TND', parcels: 2 },
    { ref: '#1056', tracking: 'TST2', client: 'Ali', phone: '98123456', governorate: 'Sfax', city: '', address: '', cod: '39.920 TND', parcels: 1 },
  ],
  totalParcels: 2,
  totalCod: '114.770 TND',
  generatedAt: '2026-11-28T10:00:00Z',
  bordereau: { storeName: 'Vea', preparedBy: 'Owner', totalPieces: 3 },
}

describe('bordereau HTML', () => {
  it('lists every parcel, the totals and the two signature boxes (FR)', () => {
    const html = buildManifestPrintHtml(base)
    expect(html).toContain('BRD-20261128-001')
    expect(html).toContain('TST1')
    expect(html).toContain('TST2')
    expect(html).toContain('114.770')
    expect(html).toContain('Vea')
    expect(html).toContain('Owner')
    expect(html.match(/class="sign-box"/g)).toHaveLength(2)
  })

  it('escapes customer data', () => {
    expect(buildManifestPrintHtml(base)).not.toContain('Sana <b>')
  })

  it('renders right-to-left in Arabic', () => {
    expect(buildManifestPrintHtml({ ...base, documentLocale: 'ar' })).toContain('dir="rtl"')
  })

  it('without bordereau data it stays the regular manifest', () => {
    const { bordereau: _b, ...plain } = base
    expect(buildManifestPrintHtml(plain as PrintManifestPayload)).not.toContain('class="sign-box"')
  })
})
