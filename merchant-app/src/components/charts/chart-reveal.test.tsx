// @vitest-environment happy-dom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const motion = vi.hoisted(() => ({ enabled: true }))
vi.mock('../../../../packages/ui/src/motion/motion-env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../packages/ui/src/motion/motion-env')>()
  return { ...actual, useMotionEnabled: () => motion.enabled }
})

import { LoadingCrossfade, RevealOnMountProvider } from '@afterlead/ui'
import { Sparkline } from '@/components/charts/Sparkline'
import { chartDatasetKey, useChartReveal } from '@/components/charts/use-chart-reveal'

let host: HTMLDivElement
let root: Root

function render(node: React.ReactNode) {
  act(() => {
    root.render(node)
  })
}

function Probe({ datasetKey }: { datasetKey: string }) {
  const { run, revealing, morphing } = useChartReveal(datasetKey, 800)
  return (
    <span data-run={run}>{revealing ? 'revealing' : morphing ? 'morphing' : 'final'}</span>
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  motion.enabled = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('useChartReveal', () => {
  it('clips on mount even when painted from cache', () => {
    render(<Probe datasetKey="a" />)
    expect(host.textContent).toBe('revealing')
    act(() => vi.advanceTimersByTime(900))
    expect(host.textContent).toBe('final')
  })

  it('reveals once when the chart replaces a skeleton, then settles', () => {
    render(
      <RevealOnMountProvider value>
        <Probe datasetKey="a" />
      </RevealOnMountProvider>,
    )
    expect(host.textContent).toBe('revealing')
    act(() => vi.advanceTimersByTime(900))
    expect(host.textContent).toBe('final')
  })

  it('morphs when a new dataset arrives after the mount clip', () => {
    render(<Probe datasetKey="a" />)
    act(() => vi.advanceTimersByTime(900))
    expect(host.textContent).toBe('final')
    render(<Probe datasetKey="b" />)
    expect(host.textContent).toBe('morphing')
    act(() => vi.advanceTimersByTime(500))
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
    expect(host.textContent).toBe('revealing')

    act(() => root.unmount())
    root = createRoot(host)
    render(<Section loading />)
    render(<Section loading={false} />)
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
    expect(host.querySelector('.chart-reveal-rect')).not.toBeNull()
    const stroked = [...host.querySelectorAll('path')].filter((p) => p.getAttribute('stroke'))
    const dashes = stroked.map((p) => p.getAttribute('stroke-dasharray'))
    expect(dashes).toEqual([null, '0.1 5'])
    act(() => vi.advanceTimersByTime(600))
    expect(host.querySelector('.chart-reveal-rect')).toBeNull()
  })

  it('also wipes in when mounted without a prior skeleton (cache paint)', () => {
    render(<Sparkline values={[1, 2, 3]} />)
    expect(host.querySelector('.chart-reveal-rect')).not.toBeNull()
    // Area fill + monotone stroke.
    expect(host.querySelectorAll('path').length).toBeGreaterThanOrEqual(1)
  })
})
