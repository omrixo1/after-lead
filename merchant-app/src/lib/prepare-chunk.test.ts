import { describe, expect, it } from 'vitest'

import { nextPrepareChunkSize, PREPARE_MAX_CHUNK } from '@/lib/shipping-api'

describe('nextPrepareChunkSize', () => {
  it('returns the server job max (client no longer chunks)', () => {
    expect(nextPrepareChunkSize(null)).toBe(PREPARE_MAX_CHUNK)
    expect(nextPrepareChunkSize(25_000)).toBe(PREPARE_MAX_CHUNK)
    expect(nextPrepareChunkSize(300)).toBe(PREPARE_MAX_CHUNK)
  })
})
