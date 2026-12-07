// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { REVEAL_BATCH_WINDOW_MS, useBatchedReveal } from '@afterlead/ui'

let host: HTMLDivElement
let root: Root

function Section({ id, loading }: { id: string; loading: boolean }) {
  const shown = useBatchedReveal(loading)
  return <span data-testid={id}>{shown ? 'skeleton' : 'content'}</span>
}

function Page({ a, b }: { a: boolean; b: boolean }) {
  return (
    <>
      <Section id="a" loading={a} />
      <Section id="b" loading={b} />
    </>
  )
}

function render(node: React.ReactNode) {
  act(() => {
    root.render(node)
  })
}

const text = (id: string) => host.querySelector(`[data-testid="${id}"]`)?.textContent

beforeEach(() => {
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('useBatchedReveal', () => {
  it('reveals at once when nothing else is loading', () => {
    render(<Page a b={false} />)
    render(<Page a={false} b={false} />)
    expect(text('a')).toBe('content')
  })

  it('holds a section while another is loading, then reveals both together', () => {
    render(<Page a b />)
    render(<Page a={false} b />)
    expect(text('a')).toBe('skeleton')
    act(() => {
      vi.advanceTimersByTime(60)
    })
    render(<Page a={false} b={false} />)
    expect(text('a')).toBe('content')
    expect(text('b')).toBe('content')
  })

  it('never holds longer than the batch window', () => {
    render(<Page a b />)
    render(<Page a={false} b />)
    act(() => {
      vi.advanceTimersByTime(REVEAL_BATCH_WINDOW_MS)
    })
    expect(text('a')).toBe('content')
    expect(text('b')).toBe('skeleton')
  })

  it('shows the skeleton again at once when a section reloads', () => {
    render(<Page a={false} b={false} />)
    render(<Page a b={false} />)
    expect(text('a')).toBe('skeleton')
  })
})
