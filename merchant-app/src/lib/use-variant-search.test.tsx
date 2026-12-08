// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useVariantSearch } from './use-variant-search'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const searchVariants = vi.fn()
vi.mock('@/lib/inventory-api', () => ({
  searchVariants: (...args: unknown[]) => searchVariants(...args),
}))

function HookHost({ query }: { query: string }) {
  useVariantSearch({ token: 'tok', query, minLength: 1 })
  return null
}

describe('useVariantSearch', () => {
  let host: HTMLDivElement
  let root: Root
  let client: QueryClient

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    searchVariants.mockReset()
    vi.useFakeTimers()
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    host.remove()
    client.clear()
    vi.useRealTimers()
  })

  function wrap(children: ReactNode) {
    return createElement(QueryClientProvider, { client }, children)
  }

  function render(query: string) {
    act(() => {
      root.render(wrap(<HookHost query={query} />))
    })
  }

  it('aborts the previous request when the query changes (stale response cannot win)', async () => {
    const signals: AbortSignal[] = []
    searchVariants.mockImplementation(
      (_t: string, _q: string, _w: unknown, opts?: { signal?: AbortSignal }) => {
        if (opts?.signal) signals.push(opts.signal)
        return new Promise(() => {
          /* hang until aborted */
        })
      },
    )

    render('old')
    await act(async () => {
      vi.advanceTimersByTime(150)
    })
    await act(async () => {
      await Promise.resolve()
    })
    expect(signals.length).toBeGreaterThanOrEqual(1)
    const first = signals[0]!
    expect(first.aborted).toBe(false)

    render('new')
    await act(async () => {
      vi.advanceTimersByTime(150)
    })
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(first.aborted).toBe(true)
    expect(signals.length).toBeGreaterThanOrEqual(2)
    expect(signals[signals.length - 1]!.aborted).toBe(false)
  })
})
