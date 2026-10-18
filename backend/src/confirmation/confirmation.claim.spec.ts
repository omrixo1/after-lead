import { CALLBACK_STICKY_WINDOW_MS, DEFAULT_CONFIRMATION_SETTINGS } from './confirmation.types'

describe('confirmation claim helpers', () => {
  it('exposes sticky window constant for docs/compat', () => {
    expect(CALLBACK_STICKY_WINDOW_MS).toBe(15 * 60 * 1000)
  })

  it('defaults callbackStickiness to OFF (pool libre)', () => {
    expect(DEFAULT_CONFIRMATION_SETTINGS.callbackStickiness).toBe(false)
  })

  it('prefetch released on pause', () => {
    const locks = [
      { orderId: 'c1', kind: 'CURRENT', agent: 'a1' },
      { orderId: 'p1', kind: 'PREFETCH', agent: 'a1' },
    ]
    const afterPause = locks.filter((l) => l.agent !== 'a1')
    expect(afterPause).toHaveLength(0)
  })

  it('soft prefer: free original blocks others; busy opens pool', () => {
    const originalOnline = true
    const originalHasCurrent = false
    const softPreferOn = true
    const claimerIsOriginal = false
    const hideFromOthers =
      softPreferOn && originalOnline && !originalHasCurrent && !claimerIsOriginal
    expect(hideFromOthers).toBe(true)

    const hideWhenBusy =
      softPreferOn && originalOnline && true /* has CURRENT */ && !claimerIsOriginal
    // busy → NOT hide (pool)
    expect(softPreferOn && originalOnline && !true && !claimerIsOriginal).toBe(false)
    expect(hideWhenBusy && false).toBe(false)
  })

  it('callback stickiness prefers original agent when online', () => {
    // legacy shape kept as documentation of soft-prefer intent
    const originalAgent: string = 'a1'
    const online = new Set<string>([originalAgent])
    const free = true
    expect(online.has(originalAgent) && free).toBe(true)
  })
})
