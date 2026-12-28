// @vitest-environment happy-dom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const motion = vi.hoisted(() => ({ enabled: true }))
vi.mock('../../../../packages/ui/src/motion/motion-env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../packages/ui/src/motion/motion-env')>()
  return { ...actual, useMotionEnabled: () => motion.enabled }
})

import { LoadingCrossfade, RevealOnMountProvider } from '@afterlead/ui'
import { Sparkline } from '@/components/charts/Sparkline'
import { CHART_MOTION } from '@/components/charts/chart-tokens'
import { chartDatasetKey, useChartReveal } from '@/components/charts/use-chart-reveal'

let host: HTMLDivElement
let root: Root

function render(node: React.ReactNode) {
  act(() => {
    root.render(node)
  })
}

/** Flush double-rAF gate (rAF is stubbed to setTimeout under fake timers). */
function flushPaintGate() {
  act(() => {
    vi.advanceTimersByTime(1)
  })
  act(() => {
    vi.advanceTimersByTime(1)
  })
}

function Probe({ datasetKey }: { datasetKey: string }) {
  const { run, revealing, morphing } = useChartReveal(datasetKey, CHART_MOTION.lineMs, CHART_MOTION.morphMs)
  return (
    <span data-run={run}>{revealing ? 'revealing' : morphing ? 'morphing' : 'final'}</span>
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  motion.enabled = true
  // Map rAF → timers so flushPaintGate can open the reveal gate under fake timers.
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) =>
    setTimeout(() => cb(performance.now()), 0) as unknown as number,
  )
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
  // happy-dom: fire IO immediately so viewport-gated reveals still run in tests.
  class ImmediateIO {
    readonly cb: IntersectionObserverCallback
    constructor(cb: IntersectionObserverCallback) {
      this.cb = cb
    }
    observe(el: Element) {
      this.cb(
        [{ isIntersecting: true, target: el, intersectionRatio: 1 } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      )
    }
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return []
    }
    root = null
    rootMargin = ''
    thresholds = [0.2]
  }
  vi.stubGlobal('IntersectionObserver', ImmediateIO)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('useChartReveal', () => {
  it('clips on mount even when painted from cache', () => {
    render(<Probe datasetKey="a" />)
    flushPaintGate()
    expect(host.textContent).toBe('revealing')
    act(() => vi.advanceTimersByTime(CHART_MOTION.lineMs + 60))
    expect(host.textContent).toBe('final')
  })

  it('reveals once when the chart replaces a skeleton, then settles', () => {
    render(
      <RevealOnMountProvider value>
        <Probe datasetKey="a" />
      </RevealOnMountProvider>,
    )
    flushPaintGate()
    expect(host.textContent).toBe('revealing')
    act(() => vi.advanceTimersByTime(CHART_MOTION.lineMs + 60))
    expect(host.textContent).toBe('final')
  })

  it('morphs when a new dataset arrives after the mount clip', () => {
    render(<Probe datasetKey="a" />)
    flushPaintGate()
    act(() => vi.advanceTimersByTime(CHART_MOTION.lineMs + 60))
    expect(host.textContent).toBe('final')
    render(<Probe datasetKey="b" />)
    expect(host.textContent).toBe('morphing')
    act(() => vi.advanceTimersByTime(CHART_MOTION.morphMs + 60))
    expect(host.textContent).toBe('final')
  })

  it('never reveals with reduced motion', () => {
    motion.enabled = false
    render(
      <RevealOnMountProvider value>
        <Probe datasetKey="a" />
      </RevealOnMountProvider>,
    )
    expect(host.textContent).toBe('final')
    render(
      <RevealOnMountProvider value>
        <Probe datasetKey="b" />
      </RevealOnMountProvider>,
    )
    expect(host.textContent).toBe('final')
  })

  it('reveals content that LoadingCrossfade mounts after its skeleton', () => {
    function Section({ loading }: { loading: boolean }) {
      return (
        <LoadingCrossfade loading={loading} skeleton={<i>skeleton</i>}>
          <Probe datasetKey="a" />
        </LoadingCrossfade>
      )
    }
    render(<Section loading={false} />)
    flushPaintGate()
    expect(host.textContent).toBe('revealing')

    act(() => root.unmount())
    root = createRoot(host)
    render(<Section loading />)
    render(<Section loading={false} />)
    flushPaintGate()
    expect(host.textContent).toContain('revealing')
  })
})

describe('chartDatasetKey', () => {
  it('tracks the x-domain and series, not the values', () => {
    const a = chartDatasetKey([{ day: '2026-12-01', n: 1 }, { day: '2026-12-02', n: 2 }], 'day', ['n'])
    const refreshed = chartDatasetKey([{ day: '2026-12-01', n: 5 }, { day: '2026-12-02', n: 9 }], 'day', ['n'])
    const otherPeriod = chartDatasetKey([{ day: '2026-11-01', n: 1 }, { day: '2026-11-02', n: 2 }], 'day', ['n'])
    expect(refreshed).toBe(a)
    expect(otherPeriod).not.toBe(a)
    expect(chartDatasetKey([], 'day', ['n', 'm'])).not.toBe(chartDatasetKey([], 'day', ['n']))
  })
})

describe('Sparkline', () => {
  it('wipes in on mount (cached or not) and draws the in-progress bucket dotted', () => {
    function Strip() {
      const [values] = useState([1, 3, 2, 4])
      return (
        <RevealOnMountProvider value>
          <Sparkline values={values} openEnd />
        </RevealOnMountProvider>
      )
    }
    render(<Strip />)
    flushPaintGate()
    expect(host.querySelector('.chart-reveal-rect')).not.toBeNull()
    const stroked = [...host.querySelectorAll('path')].filter((p) => p.getAttribute('stroke'))
    const dashes = stroked.map((p) => p.getAttribute('stroke-dasharray'))
    expect(dashes).toEqual([null, '0.1 5'])
    act(() => vi.advanceTimersByTime(CHART_MOTION.sparkMs + 60))
    expect(host.querySelector('.chart-reveal-rect')).toBeNull()
  })

  it('also wipes in when mounted without a prior skeleton (cache paint)', () => {
    render(<Sparkline values={[1, 2, 3]} />)
    flushPaintGate()
    expect(host.querySelector('.chart-reveal-rect')).not.toBeNull()
    // Area fill + monotone stroke.
    expect(host.querySelectorAll('path').length).toBeGreaterThanOrEqual(1)
  })

  it('draws a flat baseline when every bucket is 0', () => {
    render(<Sparkline values={[0, 0, 0]} />)
    flushPaintGate()
    const stroke = [...host.querySelectorAll('path')].find((p) => p.getAttribute('stroke'))
    const d = stroke?.getAttribute('d') ?? ''
    expect(d).toMatch(/^M/)
    // Monotone cubics: every Y in the path sits on the same baseline.
    const ys = [...d.matchAll(/[MLC][^MLCZ]*/gi)].flatMap((seg) => {
      const nums = [...seg[0].matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]))
      return nums.filter((_, i) => i % 2 === 1)
    })
    expect(ys.length).toBeGreaterThan(1)
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.05)
  })

  it('treats null as a gap, not a zero', () => {
    render(<Sparkline values={[80, null, 80]} />)
    flushPaintGate()
    const stroke = [...host.querySelectorAll('path')].find((p) => p.getAttribute('stroke') && !p.getAttribute('stroke-dasharray'))
    const d = stroke?.getAttribute('d') ?? ''
    expect(d.match(/M/g)?.length).toBeGreaterThan(1)
  })
})
