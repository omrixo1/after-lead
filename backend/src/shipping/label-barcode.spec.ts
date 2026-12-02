import {
  isLabelStale,
  isStaleLabelRead,
  labelBarcode,
  labelCodeConditions,
  parseLabelBarcode,
  pickLabelMatch,
} from './label-barcode'
import { code128LabelSvg, LABEL_BARCODE } from './barcode-svg'

describe('label barcode (short code AL + number + version letter)', () => {
  it('first label = order number + A; a reprint after a carrier change moves to the next letter', () => {
    expect(labelBarcode({ externalNumber: '#1055', id: 'cmx1234567890', labelVersion: 1 })).toBe('AL1055A')
    expect(labelBarcode({ externalNumber: '#1055', id: 'cmx1234567890', labelVersion: 2 })).toBe('AL1055B')
    expect(labelBarcode({ externalNumber: '#lv1', id: 'cmx1234567890', labelVersion: 1 })).toBe('ALLV1A')
  })

  it('letters and digits only: a number with symbols, or shared by two orders, falls back to the id', () => {
    const odd = labelBarcode({ externalNumber: 'WC-1055 / b', id: 'cmxabcdefg12345', labelVersion: 1 })
    expect(odd).toMatch(/^ALX[0-9A-Z]{7}A$/)
    const clash = labelBarcode({ externalNumber: '#1055', id: 'cmxabcdefg12345', labelVersion: 1, clash: true })
    expect(clash).toBe('ALXFG12345A')
    for (const c of [odd, clash]) expect(c).toMatch(/^[A-Z0-9]+$/)
  })

  it('reads a short code, a legacy tracking~version, and corrects what a scanner typed', () => {
    expect(parseLabelBarcode('AL1055B')).toMatchObject({ version: 2, short: { kind: 'number', base: '1055', version: 2 } })
    expect(parseLabelBarcode(' al1055a ')).toMatchObject({ short: { kind: 'number', base: '1055' } })
    // AZERTY keyboard: digits typed as &é"'(-è_çà, prefix / suffix ignored
    expect(parseLabelBarcode(']C0AL&à((A\r').short).toMatchObject({ base: '1055' })
    // scanner set up for QWERTY read by an AZERTY computer: A↔Q
    expect(parseLabelBarcode('QL1055B').short).toMatchObject({ base: '1055', version: 2 })
    // legacy labels
    expect(parseLabelBarcode('AL20261128105500112233')).toMatchObject({ code: 'AL20261128105500112233', version: 1, short: null })
    expect(parseLabelBarcode(' AL2026ABC~3 ')).toMatchObject({ code: 'AL2026ABC', version: 3 })
    expect(parseLabelBarcode('#1055')).toMatchObject({ code: '#1055', version: 1, short: null })
  })

  it('looks the order up by number or id, tracking number, typed ref', () => {
    const conds = JSON.stringify(labelCodeConditions('AL1055B'))
    expect(conds).toContain('"equals":"#1055"')
    expect(conds).toContain('"equals":"1055"')
    expect(JSON.stringify(labelCodeConditions('ALXFG12345A'))).toContain('"endsWith":"fg12345"')
    expect(JSON.stringify(labelCodeConditions('AL20261128105500112233'))).toContain('"trackingNumber":"AL20261128105500112233"')
  })

  it('several orders with the same number: the one whose label is waiting to be scanned wins', () => {
    const waiting = { status: 'CONFIRMED', labelPrintedAt: new Date(), createdAt: new Date(1) }
    const old = { status: 'DELIVERED', labelPrintedAt: new Date(), createdAt: new Date(2) }
    const fresh = { status: 'PENDING', labelPrintedAt: null, createdAt: new Date(3) }
    expect(pickLabelMatch([old, fresh, waiting])).toBe(waiting)
    expect(pickLabelMatch([])).toBeNull()
  })

  it('a label printed for an older version is stale', () => {
    const printed = new Date()
    expect(isLabelStale({ labelPrintedAt: printed, labelVersion: 2, labelPrintedVersion: 1 })).toBe(true)
    expect(isLabelStale({ labelPrintedAt: printed, labelVersion: 2, labelPrintedVersion: 2 })).toBe(false)
    expect(isLabelStale({ labelPrintedAt: null, labelVersion: 2, labelPrintedVersion: null })).toBe(false)
  })

  it('scanning an older letter is a stale read even when printedVersion was bumped', () => {
    const printed = new Date()
    const order = {
      status: 'CONFIRMED',
      labelPrintedAt: printed,
      labelPrecreatedAt: null,
      labelVersion: 2,
    }
    expect(isStaleLabelRead(order, { version: 1 })).toBe(true)
    expect(isStaleLabelRead(order, { version: 2 })).toBe(false)
    // After a stale scan we store printedVersion = scanned letter → À imprimer again.
    expect(isLabelStale({ labelPrintedAt: printed, labelVersion: 2, labelPrintedVersion: 1 })).toBe(true)
  })
})

describe('printed barcode geometry (Code128, readable by a basic USB scanner)', () => {
  it('bar module ≥ 0.33 mm, bars ≥ 15 mm high, quiet zones ≥ 3 mm on both sides, white background', async () => {
    const svg = await code128LabelSvg('AL1055A')
    const w = Number(/width="([\d.]+)mm"/.exec(svg)![1])
    const h = Number(/height="([\d.]+)mm"/.exec(svg)![1])
    const vb = /viewBox="(-?[\d.]+) 0 ([\d.]+) ([\d.]+)"/.exec(svg)!
    const quietModules = -Number(vb[1])
    const modules = Number(vb[2]) - 2 * quietModules
    expect(modules).toBe(112) // 7 characters: start + 7 data + check (11 modules each) + stop (13)
    const moduleMm = w / Number(vb[2])
    expect(moduleMm).toBeGreaterThanOrEqual(0.33)
    expect(moduleMm).toBeCloseTo(LABEL_BARCODE.moduleMm, 3)
    expect(h).toBeGreaterThanOrEqual(15)
    expect(quietModules * moduleMm).toBeGreaterThanOrEqual(3 - 1e-6)
    expect(svg).toContain('fill="#fff"')
    // fits the left column of the 100 mm label (94 mm of content − 25 mm QR − gap)
    expect(w).toBeLessThanOrEqual(67)
  })
})
