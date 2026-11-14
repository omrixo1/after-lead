import { mapLimit } from './map-limit'

describe('mapLimit', () => {
  it('keeps input order and never exceeds the limit', async () => {
    let active = 0
    let peak = 0
    const out = await mapLimit([30, 5, 20, 1, 10, 2], 2, async (ms, i) => {
      active += 1
      peak = Math.max(peak, active)
      await new Promise((r) => setTimeout(r, ms))
      active -= 1
      return i * 10
    })
    expect(out).toEqual([0, 10, 20, 30, 40, 50])
    expect(peak).toBe(2)
  })

  it('handles an empty list', async () => {
    expect(await mapLimit([], 4, async () => 1)).toEqual([])
  })

  it('rejects when a call fails', async () => {
    await expect(
      mapLimit([1, 2, 3], 2, async (n) => {
        if (n === 2) throw new Error('boom')
        return n
      }),
    ).rejects.toThrow('boom')
  })
})
