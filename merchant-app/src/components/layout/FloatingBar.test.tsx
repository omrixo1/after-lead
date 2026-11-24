// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { FloatingBar } from '@/components/layout/FloatingBar'

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    disconnect() {}
    unobserve() {}
  }
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('FloatingBar', () => {
  it('portals the bar to <body>, fixed to the viewport (not inside the scrolling card)', () => {
    act(() => {
      root.render(
        <div id="card" className="relative overflow-auto">
          <FloatingBar>
            <div role="toolbar">bulk</div>
          </FloatingBar>
        </div>,
      )
    })
    const bar = document.body.querySelector('[role="toolbar"]')!
    expect(bar.textContent).toBe('bulk')
    expect(host.querySelector('#card')!.contains(bar)).toBe(false)
    expect(bar.parentElement!.className).toContain('fixed')
  })
})
