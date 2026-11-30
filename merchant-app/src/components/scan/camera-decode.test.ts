import { describe, expect, it, vi } from 'vitest'

import { chooseScanHit, cropColumns, scanFrame, toLuminance, type ScanHit } from './camera-decode'

const barcode: ScanHit = { format: 'code_128', text: 'AL1058B' }
const qr: ScanHit = { format: 'qr_code', text: 'https://app.afterlead.io/s/KoKdZaC5BR0jzOl5W2WNkwiHYMDNB4XF?v=2' }

describe('chooseScanHit', () => {
  it('prefers the barcode when both are in the frame, whatever the order', () => {
    expect(chooseScanHit([qr, barcode])).toBe('AL1058B')
    expect(chooseScanHit([barcode, qr])).toBe('AL1058B')
  })

  it('falls back to the QR when there is no barcode', () => {
    expect(chooseScanHit([qr])).toBe(qr.text)
  })

  it('ignores empty reads and formats we did not ask for', () => {
    expect(chooseScanHit([])).toBeNull()
    expect(chooseScanHit([{ format: 'code_128', text: '  ' }])).toBeNull()
    expect(chooseScanHit([{ format: 'ean_13', text: '6191234567890' }])).toBeNull()
    expect(chooseScanHit([{ format: 'code_128', text: ' ' }, qr])).toBe(qr.text)
  })
})

describe('scanFrame', () => {
  it('returns the direct read without trying the mirror', async () => {
    const read = vi.fn(async () => [barcode])
    expect(await scanFrame(read, 1)).toBe('AL1058B')
    expect(read).toHaveBeenCalledTimes(1)
    expect(read).toHaveBeenCalledWith(false)
  })

  it('tries the mirrored picture on odd ticks when nothing is found (mirrored laptop camera)', async () => {
    const read = vi.fn(async (mirrored: boolean) => (mirrored ? [qr] : []))
    expect(await scanFrame(read, 1)).toBe(qr.text)
    expect(read.mock.calls.map((c) => c[0])).toEqual([false, true])
  })

  it('keeps even ticks cheap: no mirrored attempt', async () => {
    const read = vi.fn(async (mirrored: boolean) => (mirrored ? [qr] : []))
    expect(await scanFrame(read, 2)).toBeNull()
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('a mirrored camera is read within two ticks', async () => {
    const read = async (mirrored: boolean) => (mirrored ? [barcode] : [])
    const found = [await scanFrame(read, 0), await scanFrame(read, 1)]
    expect(found).toEqual([null, 'AL1058B'])
  })
})

describe('toLuminance', () => {
  it('turns RGBA into one grey byte per pixel (white stays white, black stays black)', () => {
    const rgba = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255])
    const lum = toLuminance(rgba, 3, 1)
    expect(lum[0]).toBeGreaterThanOrEqual(254)
    expect(lum[1]).toBe(0)
    expect(lum[2]).toBeGreaterThan(50)
    expect(lum[2]).toBeLessThan(120)
  })
})

describe('cropColumns', () => {
  it('keeps the asked columns of every row', () => {
    // 4 x 2 picture: rows [1 2 3 4] / [5 6 7 8] → columns 1..2
    const lum = new Uint8ClampedArray([1, 2, 3, 4, 5, 6, 7, 8])
    expect(Array.from(cropColumns(lum, 4, 2, 1, 2))).toEqual([2, 3, 6, 7])
  })
})
