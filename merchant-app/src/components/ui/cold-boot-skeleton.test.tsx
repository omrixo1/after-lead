// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  AsyncBoundary,
  LoadingCrossfade,
  RevealOnMountProvider,
  endColdBoot,
  installColdBootEnd,
  isColdBoot,
} from '@afterlead/ui'

let host: HTMLDivElement
let root: Root

function render(node: React.ReactNode) {
  act(() => {
    root.render(node)
  })
}

const skeleton = <div data-testid="skel" />

function skeletonDelay(): string | null {
  const wrapper = host.querySelector('[data-testid="skel"]')?.parentElement as HTMLElement | null | undefined
  return wrapper?.style.getPropertyValue('--skeleton-delay') || null
}

beforeEach(() => {
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  endColdBoot()
  vi.useRealTimers()
})

describe('cold boot flag', () => {
  it('lasts until the first pointer / key press', () => {
    document.documentElement.setAttribute('data-boot', '')
    expect(isColdBoot()).toBe(true)
    const cleanup = installColdBootEnd()
    window.dispatchEvent(new Event('pointerdown'))
    expect(isColdBoot()).toBe(false)
    expect(document.documentElement.hasAttribute('data-boot')).toBe(false)
    cleanup()
  })
})

describe('AsyncBoundary', () => {
  it('cold boot: skeleton on the very first render (no 250 ms delay)', () => {
    document.documentElement.setAttribute('data-boot', '')
    render(
      <AsyncBoundary loading skeleton={skeleton}>
        <div />
      </AsyncBoundary>,
    )
    expect(host.querySelector('[data-testid="skel"]')).not.toBeNull()
  })

  it('in-app: still waits 250 ms before the skeleton', () => {
    render(
      <AsyncBoundary loading skeleton={skeleton}>
        <div />
      </AsyncBoundary>,
    )
    expect(host.querySelector('[data-testid="skel"]')).toBeNull()
    act(() => {
      vi.advanceTimersByTime(250)
    })
    expect(host.querySelector('[data-testid="skel"]')).not.toBeNull()
  })

  it('right after a parent skeleton: skeleton at once', () => {
    render(
      <RevealOnMountProvider value>
        <AsyncBoundary loading skeleton={skeleton}>
          <div />
        </AsyncBoundary>
      </RevealOnMountProvider>,
    )
    expect(host.querySelector('[data-testid="skel"]')).not.toBeNull()
  })
})

describe('LoadingCrossfade', () => {
  it('in-app first load keeps the CSS hold', () => {
    render(
      <LoadingCrossfade loading skeleton={skeleton}>
        <div />
      </LoadingCrossfade>,
    )
    expect(skeletonDelay()).toBeNull()
  })

  it('cold boot: first load paints the skeleton from its first frame', () => {
    document.documentElement.setAttribute('data-boot', '')
    render(
      <LoadingCrossfade loading skeleton={skeleton}>
        <div />
      </LoadingCrossfade>,
    )
    expect(skeletonDelay()).toBe('0ms')
  })

  it('section mounted after a parent skeleton: no second hold (never an empty card)', () => {
    render(
      <RevealOnMountProvider value>
        <LoadingCrossfade loading skeleton={skeleton}>
          <div />
        </LoadingCrossfade>
      </RevealOnMountProvider>,
    )
    expect(skeletonDelay()).toBe('0ms')
  })

  it('a later in-app reload of the same section gets the hold back', () => {
    const view = (loading: boolean) => (
      <RevealOnMountProvider value>
        <LoadingCrossfade loading={loading} skeleton={skeleton}>
          <div data-testid="content" />
        </LoadingCrossfade>
      </RevealOnMountProvider>
    )
    render(view(true))
    render(view(false))
    act(() => {
      vi.advanceTimersByTime(200)
    })
    render(view(true))
    expect(skeletonDelay()).toBeNull()
  })
})
