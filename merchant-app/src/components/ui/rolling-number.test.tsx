// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const motion = vi.hoisted(() => ({ enabled: true }))
vi.mock('../../../../packages/ui/src/motion/motion-env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../packages/ui/src/motion/motion-env')>()
  return { ...actual, useMotionEnabled: () => motion.enabled }
})

import { LoadingCrossfade, RollingNumber } from '@afterlead/ui'

let host: HTMLDivElement
let root: Root

function render(node: React.ReactNode) {
  act(() => {
    root.render(node)
  })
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

describe('RollingNumber', () => {
  it('renders plain text on first paint (cache or loading → value)', () => {
    render(<RollingNumber value="128" />)
    expect(host.textContent).toBe('128')
    expect(host.querySelector('.rolling-digit-in')).toBeNull()

    render(<RollingNumber value={null} />)
    render(<RollingNumber value="7" />)
    expect(host.querySelector('.rolling-digit-in')).toBeNull()
  })

  it('rolls only the digits that changed, right-aligned', () => {
    render(<RollingNumber value="128" />)
    render(<RollingNumber value="131" />)
    const entering = [...host.querySelectorAll('.rolling-digit-in')].map((n) => n.textContent)
    const leaving = [...host.querySelectorAll('.rolling-digit-out')].map((n) => n.textContent)
    expect(entering).toEqual(['3', '1'])
    expect(leaving).toEqual(['2', '8'])
    expect(host.querySelector('.sr-only')?.textContent).toBe('131')
  })

  it('animates a new leading digit without an exit and keeps units still', () => {
    render(<RollingNumber value="9 TND" />)
    render(<RollingNumber value="10 TND" />)
    const slots = [...host.querySelectorAll('.rolling-slot')]
    expect(slots.map((s) => s.querySelector('.rolling-digit-in')?.textContent)).toEqual(['1', '0'])
    expect(slots[0].querySelector('.rolling-digit-out')).toBeNull()
    expect(slots[1].querySelector('.rolling-digit-out')?.textContent).toBe('9')
  })

  it('settles back to plain text after the exit animation', () => {
    render(<RollingNumber value="4" />)
    render(<RollingNumber value="5" />)
    expect(host.querySelector('.rolling-slot')).not.toBeNull()
    act(() => {
      vi.advanceTimersByTime(260)
    })
    expect(host.querySelector('.rolling-slot')).toBeNull()
    expect(host.textContent).toBe('5')
  })

  it('never animates with reduced motion', () => {
    motion.enabled = false
    render(<RollingNumber value="4" />)
    render(<RollingNumber value="5" />)
    expect(host.querySelector('.rolling-slot')).toBeNull()
    expect(host.textContent).toBe('5')
  })
})

describe('LoadingCrossfade', () => {
  const view = (loading: boolean) => (
    <LoadingCrossfade loading={loading} skeleton={<div data-testid="skel" />}>
      <div data-testid="content" />
    </LoadingCrossfade>
  )

  it('shows cached content directly, without a fade', () => {
    render(view(false))
    expect(host.querySelector('[data-testid="content"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="skel"]')).toBeNull()
    expect(host.querySelector('.content-reveal')).toBeNull()
  })

  it('keeps the same skeleton node and fades it out over the incoming content', () => {
    render(view(true))
    const skel = host.querySelector('[data-testid="skel"]')
    expect(host.querySelector('[data-testid="content"]')).toBeNull()

    render(view(false))
    expect(host.querySelector('[data-testid="skel"]')).toBe(skel)
    expect(skel?.parentElement?.className).toContain('skeleton-crossfade-out')
    expect(skel?.parentElement?.className).toContain('absolute')
    expect(host.querySelector('[data-testid="content"]')?.parentElement?.className).toBe('content-reveal')

    act(() => {
      vi.advanceTimersByTime(160)
    })
    expect(host.querySelector('[data-testid="skel"]')).toBeNull()
    expect(host.querySelector('[data-testid="content"]')).not.toBeNull()
  })

  it('swaps instantly with reduced motion', () => {
    motion.enabled = false
    render(view(true))
    render(view(false))
    expect(host.querySelector('[data-testid="skel"]')).toBeNull()
    expect(host.querySelector('.content-reveal')).toBeNull()
  })
})
