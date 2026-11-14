import { describe, expect, it } from 'vitest'

import { nextPrepareChunkSize, PREPARE_MAX_CHUNK } from '@/lib/shipping-api'

describe('nextPrepareChunkSize', () => {
  it('sends one order until the server pace is known', () => {
    expect(nextPrepareChunkSize(null)).toBe(1)
    expect(nextPrepareChunkSize(Number.NaN)).toBe(1)
  })

  it('keeps one order per request on a slow database', () => {
    expect(nextPrepareChunkSize(25_000)).toBe(1)
    expect(nextPrepareChunkSize(5_000)).toBe(1)
  })

  it('batches on a fast server, capped', () => {
    expect(nextPrepareChunkSize(2_000)).toBe(4)
    expect(nextPrepareChunkSize(300)).toBe(PREPARE_MAX_CHUNK)
  })
})
