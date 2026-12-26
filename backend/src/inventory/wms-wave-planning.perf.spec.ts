import { classifyBucket, isMonoOrder, nextWaveCode, unitCountOf } from './wms-wave-bucket'

/**
 * Lightweight perf/regression guards for wave planning helpers (no DB).
 * Bulk create timings are covered by e2e against local Postgres when seeded.
 */
describe('wms-wave-planning helpers (perf smoke)', () => {
  it('classifies 5_000 synthetic orders under 100 ms', () => {
    const templateBySig = new Map([['a:1', { id: 'tpl', free: 1000 }]])
    const orders = Array.from({ length: 5000 }, (_, i) => ({
      id: `o${i}`,
      lines:
        i % 10 < 6
          ? [{ variantId: 'a', quantity: 1 }]
          : [
              { variantId: 'a', quantity: 1 },
              { variantId: 'b', quantity: 1 },
            ],
      shippingGov: i % 50 === 0 ? null : 'Tunis',
      shippingCity: 'Tunis',
      boutiqueId: null,
      carrierAccountId: null,
      confirmedAt: new Date(),
      createdAt: new Date(),
    }))
    for (const o of orders) classifyBucket(o, { templateBySig })
    const run = () => {
      const t0 = Date.now()
      let mono = 0
      let multi = 0
      let blocked = 0
      let label = 0
      for (const o of orders) {
        const c = classifyBucket(o, { templateBySig })
        if (c.bucket === 'MONO') mono += 1
        else if (c.bucket === 'MULTI') multi += 1
        else if (c.bucket === 'BLOCKED') blocked += 1
        else label += 1
      }
      expect(mono + multi + blocked + label).toBe(5000)
      return Date.now() - t0
    }
    // Warmup + median of 3 samples: same 100 ms budget. A single
    // Date.now() sample flaked at 102 ms on the 2-vCPU Verify runner
    // while Jest recycled workers at 1 GB.
    run()
    const median = [run(), run(), run()].sort((a, b) => a - b)[1]
    expect(median).toBeLessThan(100)
    expect(isMonoOrder([{ variantId: 'a', quantity: 1 }])).toBe(true)
    expect(unitCountOf([{ variantId: 'a', quantity: 2 }])).toBe(2)
    expect(nextWaveCode(new Date('2026-11-15T00:00:00Z'), 1)).toBe('V-20261115-001')
  })
})
