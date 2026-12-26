import { nextWaveCode, unitCountOf } from './wms-wave-bucket'

/**
 * Synthetic timing guard for wave-create bookkeeping (no DB).
 * Real <5s / 1k orders is validated against local Postgres when seed:wave-volume is used.
 */
describe('wave create bookkeeping (perf smoke)', () => {
  it('aggregates 1_000 mono lines under 50 ms', () => {
    const run = () => {
      const t0 = Date.now()
      const agg = new Map<string, number>()
      for (let i = 0; i < 1000; i++) {
        const lines = [{ variantId: `v${i % 20}`, quantity: 1 }]
        const key = `${lines[0]!.variantId}|loc`
        agg.set(key, (agg.get(key) ?? 0) + unitCountOf(lines))
      }
      const codes = Array.from({ length: 100 }, (_, i) => nextWaveCode(new Date('2026-11-15T12:00:00Z'), i + 1))
      expect(agg.size).toBe(20)
      expect(codes[0]).toBe('V-20261115-001')
      expect(codes[99]).toBe('V-20261115-100')
      return Date.now() - t0
    }
    // Same warmup + median pattern as geo-search: keep the 50 ms budget.
    run()
    const median = [run(), run(), run()].sort((a, b) => a - b)[1]
    expect(median).toBeLessThan(50)
  })
})
