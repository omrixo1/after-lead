import { createScanPipeline } from '../pipeline'

function clock(start = 1_000) {
  let t = start
  return { now: () => t, advance: (ms: number) => (t += ms) }
}

describe('scan pipeline', () => {
  it('drops a re-read of the same key inside the window', () => {
    const c = clock()
    const p = createScanPipeline({ dedupeMs: 1500, now: c.now })
    expect(p.push({ data: 'A-01-02', source: 'datawedge' })).toMatchObject({ kind: 'lookup', seq: 1 })
    c.advance(400)
    expect(p.push({ data: 'A-01-02\n', source: 'wedge' })).toBeNull()
    expect(p.duplicates).toBe(1)
  })

  it('a held trigger keeps extending the window', () => {
    const c = clock()
    const p = createScanPipeline({ dedupeMs: 1000, now: c.now })
    p.push({ data: 'X1', source: 'camera' })
    for (let i = 0; i < 5; i++) {
      c.advance(600)
      expect(p.push({ data: 'X1', source: 'camera' })).toBeNull()
    }
    c.advance(1001)
    expect(p.push({ data: 'X1', source: 'camera' })).toMatchObject({ seq: 2 })
  })

  it('accepts the same key again after another key', () => {
    const p = createScanPipeline({ now: () => 0 })
    expect(p.push({ data: 'AAA', source: 'manual' })).not.toBeNull()
    expect(p.push({ data: 'BBB', source: 'manual' })).not.toBeNull()
    expect(p.push({ data: 'AAA', source: 'manual' })).not.toBeNull()
  })

  it('dedupes the same product read through different symbology wrappers', () => {
    const p = createScanPipeline({ now: () => 0 })
    expect(p.push({ data: '4006381333931', source: 'camera', labelType: 'ean13' })).not.toBeNull()
    expect(p.push({ data: '4006381333931', source: 'honeywell', aimId: ']E0' })).toBeNull()
  })

  it('applies the Honeywell AIM id', () => {
    const p = createScanPipeline()
    expect(p.push({ data: '4006381333931', source: 'honeywell', aimId: ']E0' })).toMatchObject({
      symbology: 'ean13',
      kind: 'gtin',
      source: 'honeywell',
    })
  })

  it('ignores empty reads', () => {
    const p = createScanPipeline()
    expect(p.push({ data: '\r\n', source: 'wedge' })).toBeNull()
    expect(p.duplicates).toBe(0)
  })
})
